import { Router, Request, Response } from "express";
import { ZodError } from "zod";
import { db, turmasTable, turmaTurnosTable, cursosTable, turnosTable, eq, isNull, inArray, and } from "@workspace/db";
import { insertTurmaSchema } from "@workspace/db/schema";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, requireQualquerPermissao, buscarPermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";
import { turnosForaDaEscola } from "../lib/turnos-escola.js";
import { semEscolaSemPrivilegio } from "../lib/escopo-escola.js";

const MSG_TURNO_INVALIDO = "Um dos turnos selecionados não existe. Atualize a página e tente novamente.";

function turmaErrorMessage(err: unknown): { status: number; error: string } {
  if (err instanceof ZodError) {
    const first = err.errors[0];
    if (first?.path[0] === "turnoIds") return { status: 400, error: "Selecione ao menos um turno para a turma." };
    if (first?.path[0] === "modulo")   return { status: 400, error: "Selecione o módulo da turma (I a VI)." };
    if (first?.path[0] === "cursoId")  return { status: 400, error: "Selecione um curso válido." };
    if (first?.path[0] === "sigla")    return { status: 400, error: "Sigla inválida (máx. 30 caracteres)." };
    if (first?.path[0] === "descricao") return { status: 400, error: "Informe a descrição da turma." };
    return { status: 400, error: first?.message ?? "Dados inválidos." };
  }
  const msg = err instanceof Error ? err.message : "";
  const causeMsg = String((err as { cause?: unknown })?.cause ?? "");
  if (msg.includes("23505") || msg.includes("uq_turmas_sigla_curso") || causeMsg.includes("uq_turmas_sigla_curso")) {
    return { status: 409, error: "Já existe uma turma com esta sigla neste curso." };
  }
  if (msg.includes("23514") || causeMsg.includes("23514") || msg.includes("ck_turma_modulo") || causeMsg.includes("ck_turma_modulo")) {
    return { status: 400, error: "Módulo inválido. Valores aceitos: I, II, III, IV, V, VI." };
  }
  if (msg.includes("23503") || causeMsg.includes("23503")) {
    if (msg.includes("turno") || causeMsg.includes("turno")) return { status: 400, error: "Um dos turnos selecionados não existe. Atualize a página e tente novamente." };
    if (msg.includes("curso") || causeMsg.includes("curso")) return { status: 400, error: "O curso selecionado não existe. Atualize a página e tente novamente." };
    return { status: 400, error: "Referência inválida: verifique curso e turnos selecionados." };
  }
  return { status: 500, error: "Erro interno ao salvar a turma. Tente novamente." };
}

const router = Router();
router.use(requireAuth);

// GET /api/turmas — listar turmas ativas com curso e lista de turnos
router.get("/", requireQualquerPermissao("turmas:manage", "carometro:view"), async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) {
      const perms = await buscarPermissoes(req.usuarioId!, req.escolaId);
      if (!perms.includes("admin-escolas:manage")) return res.json([]);
    }
    const turmas = await db
      .select({
        id:           turmasTable.id,
        sigla:        turmasTable.sigla,
        descricao:    turmasTable.descricao,
        modulo:       turmasTable.modulo,
        ativo:        turmasTable.ativo,
        ano:          turmasTable.ano,
        semestre:     turmasTable.semestre,
        cursoId:      turmasTable.cursoId,
        cursoNome:    cursosTable.nome,
        criadoEm:    turmasTable.criadoEm,
        atualizadoEm: turmasTable.atualizadoEm,
      })
      .from(turmasTable)
      .leftJoin(cursosTable, eq(turmasTable.cursoId, cursosTable.id))
      .where(and(isNull(turmasTable.deletadoEm), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined))
      .orderBy(turmasTable.sigla);

    // Buscar turnos de cada turma
    const turmaIds = turmas.map((t) => t.id);
    const turnoLinks = turmaIds.length
      ? await db
          .select({
            turmaId:  turmaTurnosTable.turmaId,
            turnoId:  turmaTurnosTable.turnoId,
            turnoNome: turnosTable.nome,
          })
          .from(turmaTurnosTable)
          .leftJoin(turnosTable, eq(turmaTurnosTable.turnoId, turnosTable.id))
          .where(inArray(turmaTurnosTable.turmaId, turmaIds))
      : [];

    const turnosByTurma = turnoLinks.reduce((acc, r) => {
      if (!acc[r.turmaId]) acc[r.turmaId] = [];
      acc[r.turmaId].push({ id: r.turnoId, nome: r.turnoNome });
      return acc;
    }, {} as Record<string, { id: string; nome: string | null }[]>);

    res.json(turmas.map((t) => ({ ...t, turnos: turnosByTurma[t.id] ?? [] })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar turmas" });
  }
});

// GET /api/turmas/:id
router.get("/:id", requirePermissao("turmas:manage"), async (req: Request, res: Response) => {
  try {
    if (await semEscolaSemPrivilegio(req)) return res.status(404).json({ error: "Turma não encontrada" });
    const [turma] = await db.select().from(turmasTable).where(and(eq(turmasTable.id, String(req.params.id)), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined));
    if (!turma || turma.deletadoEm) return res.status(404).json({ error: "Turma não encontrada" });

    const turnos = await db
      .select({ id: turnosTable.id, nome: turnosTable.nome })
      .from(turmaTurnosTable)
      .leftJoin(turnosTable, eq(turmaTurnosTable.turnoId, turnosTable.id))
      .where(eq(turmaTurnosTable.turmaId, turma.id));

    res.json({ ...turma, turnos });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar turma" });
  }
});

// POST /api/turmas — criar turma com múltiplos turnos
router.post("/", requirePermissao("turmas:manage"), async (req: Request, res: Response) => {
  try {
    const { turnoIds, ...turmaData } = insertTurmaSchema.parse(req.body);
    if (await turnosForaDaEscola(turnoIds, req.escolaId)) return res.status(400).json({ error: MSG_TURNO_INVALIDO });
    const [turma] = await db.insert(turmasTable).values({ ...turmaData, escolaId: req.escolaId ?? null }).returning();

    await db.insert(turmaTurnosTable).values(
      turnoIds.map((turnoId) => ({ turmaId: turma.id, turnoId }))
    ).onConflictDoNothing();

    await registrarAuditoria({
      tabela: "turmas", operacao: "INSERT", registroId: turma.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/turmas", metodoHttp: "POST", statusHttp: 201,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.status(201).json({ ...turma, turnoIds });
  } catch (err) {
    const { status, error } = turmaErrorMessage(err);
    res.status(status).json({ error });
  }
});

// PUT /api/turmas/:id — atualizar turma e seus turnos
router.put("/:id", requirePermissao("turmas:manage"), async (req: Request, res: Response) => {
  try {
    const { turnoIds, ...turmaData } = insertTurmaSchema.parse(req.body);
    const id = String(req.params.id);
    if (await turnosForaDaEscola(turnoIds, req.escolaId)) return res.status(400).json({ error: MSG_TURNO_INVALIDO });

    const [turma] = await db
      .update(turmasTable)
      .set({ ...turmaData, atualizadoEm: new Date() })
      .where(and(eq(turmasTable.id, id), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined))
      .returning();
    if (!turma) return res.status(404).json({ error: "Turma não encontrada" });

    // Substituir turnos: delete todos e reinsere
    await db.delete(turmaTurnosTable).where(eq(turmaTurnosTable.turmaId, id));
    await db.insert(turmaTurnosTable).values(
      turnoIds.map((turnoId) => ({ turmaId: id, turnoId }))
    ).onConflictDoNothing();

    await registrarAuditoria({
      tabela: "turmas", operacao: "UPDATE", registroId: turma.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/turmas/:id", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ...turma, turnoIds });
  } catch (err) {
    const { status, error } = turmaErrorMessage(err);
    res.status(status).json({ error });
  }
});

// DELETE /api/turmas/:id — soft delete (turma_turnos excluídos em cascade)
router.delete("/:id", requirePermissao("turmas:manage"), async (req: Request, res: Response) => {
  try {
    const [turma] = await db
      .update(turmasTable)
      .set({ deletadoEm: new Date(), ativo: false })
      .where(and(eq(turmasTable.id, String(req.params.id)), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined))
      .returning();
    if (!turma) return res.status(404).json({ error: "Turma não encontrada" });
    await registrarAuditoria({
      tabela: "turmas", operacao: "DELETE", registroId: turma.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "DELETE /api/turmas/:id", metodoHttp: "DELETE", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao excluir turma" });
  }
});

export default router;
