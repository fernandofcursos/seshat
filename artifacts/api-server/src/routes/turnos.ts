import { Router, Request, Response } from "express";
import { db, turnosTable, eq, and } from "@workspace/db";
import { insertTurnoSchema } from "@workspace/db/schema";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, requireQualquerPermissao, buscarPermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";
import { semEscolaSemPrivilegio } from "../lib/escopo-escola.js";

const SEM_ESCOLA = "Contexto de escola não definido.";

// Violação de unicidade (escola_id, nome) — 23505 / uq_turnos_escola_nome
function violouNomeUnico(err: unknown): boolean {
  const e = err as { code?: string; message?: string; cause?: unknown } | null;
  const texto = `${e?.message ?? ""} ${String(e?.cause ?? "")} ${(e?.cause as { code?: string } | undefined)?.code ?? ""}`;
  return e?.code === "23505" || texto.includes("23505") || texto.includes("uq_turnos_escola_nome");
}

// Violação de FK (23503): turno ainda referenciado por turmas, ofertas, matrículas etc.
function violouFk(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23503" || e?.cause?.code === "23503";
}

const router = Router();
router.use(requireAuth);

// GET /api/turnos — listar todos os turnos ordenados por nome
router.get("/", requireQualquerPermissao("turnos:manage", "carometro:view"), async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) {
      const perms = await buscarPermissoes(req.usuarioId!, req.escolaId);
      if (!perms.includes("admin-escolas:manage")) return res.json([]);
    }
    const turnos = await db
      .select()
      .from(turnosTable)
      .where(req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined)
      .orderBy(turnosTable.nome);
    res.json(turnos);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar turnos" });
  }
});

// GET /api/turnos/:id — buscar turno por ID
router.get("/:id", requirePermissao("turnos:manage"), async (req: Request, res: Response) => {
  try {
    if (await semEscolaSemPrivilegio(req)) return res.status(404).json({ error: "Turno não encontrado" });
    const [turno] = await db.select().from(turnosTable).where(and(eq(turnosTable.id, String(req.params.id)), req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined));
    if (!turno) return res.status(404).json({ error: "Turno não encontrado" });
    res.json(turno);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar turno" });
  }
});

// POST /api/turnos — criar turno
router.post("/", requirePermissao("turnos:manage"), async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) return res.status(400).json({ error: SEM_ESCOLA });
    const data = insertTurnoSchema.parse(req.body);
    const [turno] = await db.insert(turnosTable).values({ ...data, escolaId: req.escolaId }).returning();
    await registrarAuditoria({
      tabela: "turnos", operacao: "INSERT", registroId: turno.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/turnos", metodoHttp: "POST", statusHttp: 201,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.status(201).json(turno);
  } catch (err) {
    if (violouNomeUnico(err)) return res.status(409).json({ error: "Já existe um turno com este nome nesta escola." });
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// PUT /api/turnos/:id — atualizar turno
router.put("/:id", requirePermissao("turnos:manage"), async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) return res.status(400).json({ error: SEM_ESCOLA });
    const data = insertTurnoSchema.parse(req.body);
    const [turno] = await db.update(turnosTable).set(data)
      .where(and(eq(turnosTable.id, String(req.params.id)), eq(turnosTable.escolaId, req.escolaId))).returning();
    if (!turno) return res.status(404).json({ error: "Turno não encontrado" });
    await registrarAuditoria({
      tabela: "turnos", operacao: "UPDATE", registroId: turno.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/turnos/:id", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json(turno);
  } catch (err) {
    if (violouNomeUnico(err)) return res.status(409).json({ error: "Já existe um turno com este nome nesta escola." });
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// DELETE /api/turnos/:id — excluir turno (hard delete — sem soft delete nesta entidade)
router.delete("/:id", requirePermissao("turnos:manage"), async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) return res.status(400).json({ error: SEM_ESCOLA });
    const [turno] = await db.delete(turnosTable)
      .where(and(eq(turnosTable.id, String(req.params.id)), eq(turnosTable.escolaId, req.escolaId))).returning();
    if (!turno) return res.status(404).json({ error: "Turno não encontrado" });
    await registrarAuditoria({
      tabela: "turnos", operacao: "DELETE", registroId: turno.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "DELETE /api/turnos/:id", metodoHttp: "DELETE", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ok: true });
  } catch (err) {
    if (violouFk(err)) {
      return res.status(409).json({ error: "Não é possível excluir: o turno está em uso (turmas, ofertas de disciplina ou matrículas vinculadas)." });
    }
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao excluir turno" });
  }
});

export default router;
