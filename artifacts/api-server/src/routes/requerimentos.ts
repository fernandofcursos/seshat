import { Router } from "express";
import { createHash } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  db,
  requerimentosTable, requerimentoTiposTable, requerimentoAssuntosTable,
  requerimentoAssinaturasTable, requerimentoTipoAnalisadoresTable, estudantesTable, usuariosTable,
  responsaveisEstudantesTable, turmasTable, cursosTable, turnosTable,
  turmaTurnosTable, matriculasTable, usuariosRolesTable, rolesTable,
  cartoesSaidaTable, carteirasTable,
  eq, and, or, inArray, isNull, sql, count, desc, alias,
} from "@workspace/db";
import { gerarTokenCarteira } from "./carteiras.js";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, buscarRoles, buscarPermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";

const router = Router();
router.use(requireAuth);

// ── Utilidades ────────────────────────────────────────────────────────────────

function contarPalavras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}

// Roles que sempre podem analisar requerimentos, independente do seed da tabela.
const ROLES_ANALISADORAS_FIXAS = ["secretaria", "supervisao_pedagogica", "coordenador"];

async function buscarRolesAnalisadoras(assuntoId: string): Promise<string[]> {
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.tipoId, requerimentoTipoAnalisadoresTable.tipoId))
    .where(eq(requerimentoAssuntosTable.id, assuntoId));
  const fromDb = rows.map(r => r.roleNome);
  return [...new Set([...ROLES_ANALISADORAS_FIXAS, ...fromDb])];
}

function gerarTokenHash(requerimentoId: string, usuarioId: string, senha: string): string {
  const payload = `${requerimentoId}:${usuarioId}:${Date.now()}:${senha}`;
  return createHash("sha256").update(payload).digest("hex");
}

async function gerarNumero(): Promise<string> {
  const ano = new Date().getFullYear();
  const prefix = `REQ-${ano}-`;
  const [row] = await db
    .select({ n: count() })
    .from(requerimentosTable)
    .where(sql`numero LIKE ${prefix + "%"}`);
  const seq = ((row?.n as number) ?? 0) + 1;
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

// Busca matrículas ativas de um conjunto de usuárioIds, retornando lista por usuário.
// Retorna Map<usuarioId, Matricula[]> onde cada matricula tem id, cursoNome, turmaSigla, turnoNome.
interface MatriculaInfo { id: string; cursoNome: string | null; turmaSigla: string | null; turnoNome: string | null }
async function buscarMatriculasAtivas(usuarioIds: string[]) {
  if (!usuarioIds.length) return new Map<string, MatriculaInfo[]>();
  const rows = await db
    .select({
      id:         matriculasTable.id,
      usuarioId:  matriculasTable.usuarioId,
      cursoNome:  cursosTable.nome,
      turmaSigla: turmasTable.sigla,
      turnoNome:  turnosTable.nome,
    })
    .from(matriculasTable)
    .leftJoin(turmasTable, eq(turmasTable.id, matriculasTable.turmaId))
    .leftJoin(cursosTable, eq(cursosTable.id, turmasTable.cursoId))
    .leftJoin(turnosTable, eq(turnosTable.id, matriculasTable.turnoId))
    .where(and(
      inArray(matriculasTable.usuarioId, usuarioIds),
      eq(matriculasTable.ativo, true),
      isNull(matriculasTable.deletadoEm),
    ));

  const map = new Map<string, MatriculaInfo[]>();
  for (const r of rows) {
    const list = map.get(r.usuarioId) ?? [];
    list.push({ id: r.id, cursoNome: r.cursoNome ?? null, turmaSigla: r.turmaSigla ?? null, turnoNome: r.turnoNome ?? null });
    map.set(r.usuarioId, list);
  }
  return map;
}


function calcularIdade(dataNasc: string | null): number {
  if (!dataNasc) return 99; // sem data → assume maior de idade
  const nasc  = new Date(dataNasc);
  const hoje  = new Date();
  let idade   = hoje.getFullYear() - nasc.getFullYear();
  const m     = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

// ── GET /api/requerimentos/tipos ──────────────────────────────────────────────
// Retorna tipos com assuntos ativos. Disponível para qualquer usuário logado.
router.get("/tipos", async (_req, res) => {
  const tipos = await db
    .select()
    .from(requerimentoTiposTable)
    .where(eq(requerimentoTiposTable.ativo, true))
    .orderBy(requerimentoTiposTable.ordem);

  const assuntos = await db
    .select()
    .from(requerimentoAssuntosTable)
    .where(eq(requerimentoAssuntosTable.ativo, true))
    .orderBy(requerimentoAssuntosTable.ordem);

  res.json(
    tipos.map((t) => ({
      ...t,
      assuntos: assuntos.filter((a) => a.tipoId === t.id),
    }))
  );
});

// ── GET /api/requerimentos/elegibilidade ──────────────────────────────────────
// Verifica se o usuário pode usar o formulário e lista estudantes disponíveis.
router.get("/elegibilidade", async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);

  const isEstudante     = roles.includes("estudante");
  const isPaiResponsavel = roles.includes("pai_responsavel");

  if (!isEstudante && !isPaiResponsavel) {
    return res.status(403).json({ elegivel: false, motivo: "Perfil sem acesso ao formulário." });
  }

  if (isEstudante) {
    const [est] = await db
      .select({
        id:             estudantesTable.id,
        nome:           estudantesTable.nome,
        dataNascimento: estudantesTable.dataNascimento,
        usuarioId:      estudantesTable.usuarioId,
        turmaSigla:     turmasTable.sigla,
        cursoNome:      cursosTable.nome,
      })
      .from(estudantesTable)
      .leftJoin(turmasTable, eq(turmasTable.id, estudantesTable.turmaId))
      .leftJoin(cursosTable, eq(cursosTable.id, turmasTable.cursoId))
      .where(and(eq(estudantesTable.usuarioId, usuarioId), isNull(estudantesTable.deletadoEm)))
      .limit(1);

    if (!est) {
      return res.status(403).json({ elegivel: false, motivo: "Estudante não encontrado no sistema." });
    }
    if (calcularIdade(est.dataNascimento) < 18) {
      return res.status(403).json({
        elegivel: false,
        motivo:   "Formulário disponível somente para estudantes maiores de 18 anos.",
      });
    }
    const mat = await buscarMatriculasAtivas([est.usuarioId!]);
    const matriculas = mat.get(est.usuarioId!) ?? [];
    return res.json({
      elegivel: true, tipoRequerente: "estudante",
      estudantes: [{ id: est.id, nome: est.nome, dataNascimento: est.dataNascimento, usuarioId: est.usuarioId, matriculas }],
    });
  }

  // pai_responsavel — um objeto por estudantes.id
  const estRows = await db
    .select({
      id:             estudantesTable.id,
      nome:           estudantesTable.nome,
      dataNascimento: estudantesTable.dataNascimento,
      usuarioId:      estudantesTable.usuarioId,
    })
    .from(responsaveisEstudantesTable)
    .innerJoin(estudantesTable, and(
      eq(estudantesTable.id, responsaveisEstudantesTable.estudanteId),
      isNull(estudantesTable.deletadoEm),
    ))
    .where(eq(responsaveisEstudantesTable.usuarioId, usuarioId))
    .orderBy(estudantesTable.nome);

  if (!estRows.length) {
    return res.status(403).json({ elegivel: false, motivo: "Nenhum estudante vinculado." });
  }

  // Busca matrículas ativas para estudantes com conta no sistema
  const comConta = estRows.filter(e => e.usuarioId != null).map(e => e.usuarioId!);
  const mat = comConta.length ? await buscarMatriculasAtivas(comConta) : new Map<string, MatriculaInfo[]>();

  const vinculados = estRows.map(e => ({
    id:             e.id,
    nome:           e.nome,
    dataNascimento: e.dataNascimento,
    usuarioId:      e.usuarioId,
    matriculas:     e.usuarioId ? (mat.get(e.usuarioId) ?? []) : [],
  }));

  return res.json({ elegivel: true, tipoRequerente: "pai_responsavel", estudantes: vinculados });
});

// ── GET /api/requerimentos ────────────────────────────────────────────────────
// Estudante/Pai: lista os próprios requerimentos.
// Secretaria/Supervisor: lista todos (com filtro de status).
router.get("/", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  if (!req.escolaId) {
    const perms = await buscarPermissoes(usuarioId, req.escolaId);
    if (!perms.includes("admin-escolas:manage")) return res.json([]);
  }
  const roles = await buscarRoles(usuarioId);
  const { status } = req.query;

  const temRoleFixa = roles.some(r => ROLES_ANALISADORAS_FIXAS.includes(r));
  const tiposPermitidos = roles.length > 0
    ? temRoleFixa
      // Role fixa: acessa todos os tipos sem restrição
      ? await db.select({ tipoId: requerimentoTiposTable.id }).from(requerimentoTiposTable)
      : await db
          .select({ tipoId: requerimentoTipoAnalisadoresTable.tipoId })
          .from(requerimentoTipoAnalisadoresTable)
          .where(inArray(requerimentoTipoAnalisadoresTable.roleNome, roles))
    : [];
  const isAnalisador = tiposPermitidos.length > 0;

  // All roles that can analyze any requerimento type (for signature enrichment)
  const todasRolesAnalisadoras = isAnalisador
    ? (await db.select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome }).from(requerimentoTipoAnalisadoresTable)).map(r => r.roleNome)
    : [];

  const rows = await db
    .select({
      id:              requerimentosTable.id,
      numero:          requerimentosTable.numero,
      status:          requerimentosTable.status,
      tipoRequerente:  requerimentosTable.tipoRequerente,
      exposicaoMotivos:  requerimentosTable.exposicaoMotivos,
      dataSolicitacao:   requerimentosTable.dataSolicitacao,
      horaSolicitacao:   requerimentosTable.horaSolicitacao,
      parecer:           requerimentosTable.parecer,
      analisadoEm:       requerimentosTable.analisadoEm,
      criadoEm:          requerimentosTable.criadoEm,
      estudanteNome:     estudantesTable.nome,
      estudanteId:       estudantesTable.id,
      assuntoNome:       requerimentoAssuntosTable.nome,
      requerenteNome:    usuariosTable.nome,
    })
    .from(requerimentosTable)
    .innerJoin(estudantesTable,             eq(estudantesTable.id, requerimentosTable.estudanteId))
    .innerJoin(requerimentoAssuntosTable,   eq(requerimentoAssuntosTable.id, requerimentosTable.assuntoId))
    .innerJoin(usuariosTable,               eq(usuariosTable.id, requerimentosTable.requerenteId))
    .where(
      isAnalisador
        ? and(
            inArray(
              requerimentoAssuntosTable.tipoId,
              tiposPermitidos.map((t) => t.tipoId),
            ),
            status ? eq(requerimentosTable.status, String(status)) : undefined,
            // Aceita estudantes sem escola_id definida (dados incompletos) para não excluir pendentes válidos
            req.escolaId ? or(eq(estudantesTable.escolaId, req.escolaId), isNull(estudantesTable.escolaId)) : undefined,
          )
        : or(
            eq(requerimentosTable.requerenteId, usuarioId),
            sql`EXISTS (
              SELECT 1 FROM responsaveis_estudantes re
              WHERE re.usuario_id = ${usuarioId}
                AND re.estudante_id = ${requerimentosTable.estudanteId}
            )`,
          )
    )
    .orderBy(desc(requerimentosTable.criadoEm));

  // Enriquecer com assinaturas
  const ids = rows.map((r) => r.id);
  const assinaturaRows = ids.length
    ? await db
        .select({
          requerimentoId: requerimentoAssinaturasTable.requerimentoId,
          papel:          requerimentoAssinaturasTable.papel,
          metodo:         requerimentoAssinaturasTable.metodo,
          assinadoEm:     requerimentoAssinaturasTable.assinadoEm,
          usuarioId:      requerimentoAssinaturasTable.usuarioId,
          nome:           usuariosTable.nome,
        })
        .from(requerimentoAssinaturasTable)
        .innerJoin(usuariosTable, eq(usuariosTable.id, requerimentoAssinaturasTable.usuarioId))
        .where(inArray(requerimentoAssinaturasTable.requerimentoId, ids))
    : [];

  // Resolver roleNome para analisadores (mesmo padrão do GET /:id)
  const analisadorIds = [...new Set(
    assinaturaRows.filter((a) => a.papel === "analisador").map((a) => a.usuarioId)
  )];
  const roleMapLista = new Map<string, string>();
  if (analisadorIds.length && todasRolesAnalisadoras.length) {
    const roleRows = await db
      .select({ usuarioId: usuariosRolesTable.usuarioId, roleNome: rolesTable.nome })
      .from(usuariosRolesTable)
      .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
      .where(and(
        inArray(usuariosRolesTable.usuarioId, analisadorIds),
        inArray(rolesTable.nome, todasRolesAnalisadoras),
      ));
    for (const r of roleRows) roleMapLista.set(r.usuarioId, r.roleNome);
  }

  const assinaturasEnriquecidas = assinaturaRows.map((a) => ({
    ...a,
    roleNome: a.papel === "analisador" ? (roleMapLista.get(a.usuarioId) ?? null) : null,
  }));

  res.json(
    rows.map((r) => ({
      ...r,
      assinaturas: assinaturasEnriquecidas.filter((a) => a.requerimentoId === r.id),
    }))
  );
});

// ── POST /api/requerimentos ───────────────────────────────────────────────────
const criarSchema = z.object({
  estudanteId:       z.string().uuid(),
  assuntoId:         z.string().uuid(),
  matriculaId:       z.string().uuid().optional().nullable(), // enturmação escolhida
  exposicaoMotivos:  z.string().max(10000).optional().nullable(),
  dataSolicitacao:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  horaSolicitacao:   z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
});

router.post("/", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);

  const parsed = criarSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });
  const { estudanteId, assuntoId, matriculaId, exposicaoMotivos, dataSolicitacao, horaSolicitacao } = parsed.data;

  // Validação: contagem de palavras
  if (exposicaoMotivos && contarPalavras(exposicaoMotivos) > 1000) {
    return res.status(422).json({ error: "O campo 'Exposição de Motivos' deve ter no máximo 1000 palavras." });
  }

  const isEstudante      = roles.includes("estudante");
  const isPaiResponsavel = roles.includes("pai_responsavel");

  if (!isEstudante && !isPaiResponsavel) {
    return res.status(403).json({ error: "Perfil sem acesso ao formulário de requerimento." });
  }

  // Verificar elegibilidade e propriedade do estudante
  if (isEstudante) {
    const [est] = await db
      .select({ id: estudantesTable.id, dataNascimento: estudantesTable.dataNascimento })
      .from(estudantesTable)
      .where(and(eq(estudantesTable.usuarioId, usuarioId), eq(estudantesTable.id, estudanteId)))
      .limit(1);

    if (!est) return res.status(403).json({ error: "Estudante não encontrado ou não pertence ao usuário." });
    if (calcularIdade(est.dataNascimento) < 18) {
      return res.status(403).json({ error: "Formulário disponível somente para estudantes maiores de 18 anos." });
    }
  } else {
    const [vinculo] = await db
      .select({ id: responsaveisEstudantesTable.id })
      .from(responsaveisEstudantesTable)
      .where(and(
        eq(responsaveisEstudantesTable.usuarioId, usuarioId),
        eq(responsaveisEstudantesTable.estudanteId, estudanteId),
      ))
      .limit(1);
    if (!vinculo) return res.status(403).json({ error: "Estudante não vinculado ao responsável." });
  }

  // Verificar se assunto existe e está ativo
  const [assunto] = await db
    .select({
      id: requerimentoAssuntosTable.id,
      slug: requerimentoAssuntosTable.slug,
      requerMotivos: requerimentoAssuntosTable.requerMotivos,
      requerDataHora: requerimentoAssuntosTable.requerDataHora,
    })
    .from(requerimentoAssuntosTable)
    .where(and(eq(requerimentoAssuntosTable.id, assuntoId), eq(requerimentoAssuntosTable.ativo, true)))
    .limit(1);
  if (!assunto) return res.status(400).json({ error: "Assunto inválido." });

  if (assunto.requerMotivos && !exposicaoMotivos?.trim()) {
    return res.status(422).json({ error: "Este assunto requer a exposição de motivos." });
  }

  // Data/hora: obrigatória para assuntos que exigem
  // saida-semestral: apenas horário obrigatório (sem data — válido todo dia do semestre)
  // saida-eventual: data obrigatória + horário obrigatório
  if (assunto.requerDataHora) {
    if (assunto.slug === "saida-semestral") {
      if (!horaSolicitacao) {
        return res.status(422).json({ error: "O horário de saída é obrigatório para este requerimento." });
      }
    } else {
      if (!dataSolicitacao) {
        return res.status(422).json({ error: "Este assunto requer a data da solicitação." });
      }
      if (dataSolicitacao && !horaSolicitacao) {
        return res.status(422).json({ error: "Ao informar a data, o horário é obrigatório." });
      }
    }
  }

  const numero = await gerarNumero();
  const tipoRequerente = isEstudante ? "estudante" : "pai_responsavel";

  const [criado] = await db
    .insert(requerimentosTable)
    .values({
      numero, estudanteId, requerenteId: usuarioId,
      tipoRequerente, assuntoId,
      matriculaId:       matriculaId || null,
      exposicaoMotivos:  exposicaoMotivos?.trim() || null,
      dataSolicitacao:   dataSolicitacao  || null,
      horaSolicitacao:   horaSolicitacao  || null,
      status: "pendente",
    })
    .returning();

  await registrarAuditoria({
    usuarioId, operacao: "INSERT", tabela: "requerimentos", registroId: criado.id,
    dadosDepois: { numero, assuntoId, estudanteId },
    ipOrigem: req.ip,
  });

  res.status(201).json(criado);
});

// ── GET /api/requerimentos/:id ────────────────────────────────────────────────
router.get("/:id", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);

  // Alias para turmas/cursos/turnos da matricula escolhida (evita conflito de nomes)
  const turmasMat  = alias(turmasTable,  "turmas_mat");
  const cursosMat  = alias(cursosTable,  "cursos_mat");
  const turnosMat  = alias(turnosTable,  "turnos_mat");

  const [row] = await db
    .select({
      id:               requerimentosTable.id,
      numero:           requerimentosTable.numero,
      status:           requerimentosTable.status,
      tipoRequerente:   requerimentosTable.tipoRequerente,
      exposicaoMotivos: requerimentosTable.exposicaoMotivos,
      dataSolicitacao:  requerimentosTable.dataSolicitacao,
      horaSolicitacao:  requerimentosTable.horaSolicitacao,
      parecer:          requerimentosTable.parecer,
      analisadoEm:      requerimentosTable.analisadoEm,
      criadoEm:         requerimentosTable.criadoEm,
      matriculaId:      requerimentosTable.matriculaId,
      estudanteId:      estudantesTable.id,
      estudanteNome:    estudantesTable.nome,
      estudanteRegistro: estudantesTable.registro,
      dataNascimento:   estudantesTable.dataNascimento,
      requerenteId:     usuariosTable.id,
      requerenteNome:   usuariosTable.nome,
      assuntoId:        requerimentoAssuntosTable.id,
      assuntoNome:      requerimentoAssuntosTable.nome,
      assuntoSlug:      requerimentoAssuntosTable.slug,
      tipoNome:         requerimentoTiposTable.nome,
      // Curso/Turno: da matricula escolhida (matriculaId) quando disponível
      cursoNome:        cursosMat.nome,
      turmaSigla:       turmasMat.sigla,
      turnoNome:        turnosMat.nome,
    })
    .from(requerimentosTable)
    .innerJoin(estudantesTable,           eq(estudantesTable.id, requerimentosTable.estudanteId))
    .innerJoin(usuariosTable,             eq(usuariosTable.id, requerimentosTable.requerenteId))
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.id, requerimentosTable.assuntoId))
    .innerJoin(requerimentoTiposTable,    eq(requerimentoTiposTable.id, requerimentoAssuntosTable.tipoId))
    .leftJoin(matriculasTable,            eq(matriculasTable.id, requerimentosTable.matriculaId))
    .leftJoin(turmasMat,                  eq(turmasMat.id, matriculasTable.turmaId))
    .leftJoin(cursosMat,                  eq(cursosMat.id, turmasMat.cursoId))
    .leftJoin(turnosMat,                  eq(turnosMat.id, matriculasTable.turnoId))
    .where(and(
      eq(requerimentosTable.id, String(req.params.id)),
      req.escolaId ? or(eq(estudantesTable.escolaId, req.escolaId), isNull(estudantesTable.escolaId)) : undefined,
    ))
    .limit(1);

  if (!row) return res.status(404).json({ error: "Requerimento não encontrado." });

  const rolesAnalisadoras449 = await buscarRolesAnalisadoras(row.assuntoId);
  const isAnalisador = roles.some(r => rolesAnalisadoras449.includes(r));
  const isProprietario = row.requerenteId === usuarioId;
  const isResponsavel  = !isProprietario && !isAnalisador
    ? !!(await db.select({ id: responsaveisEstudantesTable.id })
        .from(responsaveisEstudantesTable)
        .where(and(
          eq(responsaveisEstudantesTable.usuarioId, usuarioId),
          eq(responsaveisEstudantesTable.estudanteId, row.estudanteId),
        ))
        .limit(1))[0]
    : true;

  if (!isAnalisador && !isProprietario && !isResponsavel) {
    return res.status(403).json({ error: "Acesso negado." });
  }

  const assinaturaRows = await db
    .select({
      id:         requerimentoAssinaturasTable.id,
      papel:      requerimentoAssinaturasTable.papel,
      metodo:     requerimentoAssinaturasTable.metodo,
      assinadoEm: requerimentoAssinaturasTable.assinadoEm,
      usuarioId:  requerimentoAssinaturasTable.usuarioId,
      nome:       usuariosTable.nome,
    })
    .from(requerimentoAssinaturasTable)
    .innerJoin(usuariosTable, eq(usuariosTable.id, requerimentoAssinaturasTable.usuarioId))
    .where(eq(requerimentoAssinaturasTable.requerimentoId, String(req.params.id)));

  // Para analisadores, busca qual role relevante (secretaria | supervisao_pedagogica) eles têm
  const analisadorIds = [...new Set(
    assinaturaRows.filter((a) => a.papel === "analisador").map((a) => a.usuarioId)
  )];
  const roleMap = new Map<string, string>();
  if (analisadorIds.length && rolesAnalisadoras449.length) {
    const roleRows = await db
      .select({ usuarioId: usuariosRolesTable.usuarioId, roleNome: rolesTable.nome })
      .from(usuariosRolesTable)
      .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
      .where(and(
        inArray(usuariosRolesTable.usuarioId, analisadorIds),
        inArray(rolesTable.nome, rolesAnalisadoras449),
      ));
    for (const r of roleRows) roleMap.set(r.usuarioId, r.roleNome);
  }

  const assinaturas = assinaturaRows.map((a) => ({
    ...a,
    roleNome: a.papel === "analisador" ? (roleMap.get(a.usuarioId) ?? null) : null,
  }));

  res.json({ ...row, assinaturas });
});

// ── POST /api/requerimentos/:id/assinar ───────────────────────────────────────
const assinarSchema = z.object({
  metodo: z.enum(["senha", "gov_br", "certificado_digital"]),
  senha:  z.string().optional(),
  token:  z.string().optional(),
});

router.post("/:id/assinar", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);

  const parsed = assinarSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });
  const { metodo, senha } = parsed.data;

  const [req_] = await db
    .select({ id: requerimentosTable.id, status: requerimentosTable.status,
              requerenteId: requerimentosTable.requerenteId,
              estudanteId: requerimentosTable.estudanteId })
    .from(requerimentosTable)
    .where(eq(requerimentosTable.id, String(req.params.id)))
    .limit(1);
  if (!req_) return res.status(404).json({ error: "Requerimento não encontrado." });

  // Verificar propriedade
  const isProprietario = req_.requerenteId === usuarioId;
  const isResponsavel = !isProprietario
    ? !!(await db.select({ id: responsaveisEstudantesTable.id })
        .from(responsaveisEstudantesTable)
        .where(and(
          eq(responsaveisEstudantesTable.usuarioId, usuarioId),
          eq(responsaveisEstudantesTable.estudanteId, req_.estudanteId),
        ))
        .limit(1))[0]
    : true;

  if (!isProprietario && !isResponsavel) {
    return res.status(403).json({ error: "Você não tem acesso a este requerimento." });
  }

  // Verificar senha se metodo=senha
  if (metodo === "senha") {
    if (!senha) return res.status(400).json({ error: "Senha é obrigatória para assinar." });
    const [usuario] = await db
      .select({ senhaHash: usuariosTable.senhaHash })
      .from(usuariosTable).where(eq(usuariosTable.id, usuarioId)).limit(1);
    if (!usuario?.senhaHash) return res.status(400).json({ error: "Usuário sem senha cadastrada." });
    const ok = await bcrypt.compare(senha, usuario.senhaHash);
    if (!ok) return res.status(401).json({ error: "Senha incorreta." });
  }

  const tokenHash = gerarTokenHash(req_.id, usuarioId, senha ?? "token");

  await db
    .insert(requerimentoAssinaturasTable)
    .values({
      requerimentoId: req_.id,
      usuarioId,
      papel: "requerente",
      metodo,
      tokenHash,
      ipOrigem: req.ip ?? null,
    })
    .onConflictDoNothing();

  res.json({ ok: true, tokenHash });
});

// ── PUT /api/requerimentos/:id/analisar ───────────────────────────────────────
const analisarSchema = z.object({
  status:  z.enum(["em_analise", "deferido", "indeferido"]),
  parecer: z.string().max(10000).optional().nullable(),
});

router.put("/:id/analisar", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);
  const parsed = analisarSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });
  const { status, parecer } = parsed.data;

  if (status === "indeferido" && !parecer?.trim()) {
    return res.status(422).json({ error: "Indeferimento requer a motivação." });
  }
  if (parecer && contarPalavras(parecer) > 1000) {
    return res.status(422).json({ error: "O parecer deve ter no máximo 1000 palavras." });
  }

  const [existente] = await db
    .select({
      id:               requerimentosTable.id,
      estudanteId:      requerimentosTable.estudanteId,
      requerenteId:     requerimentosTable.requerenteId,
      matriculaId:      requerimentosTable.matriculaId,
      dataSolicitacao:  requerimentosTable.dataSolicitacao,
      horaSolicitacao:  requerimentosTable.horaSolicitacao,
      exposicaoMotivos: requerimentosTable.exposicaoMotivos,
      assuntoId:        requerimentosTable.assuntoId,
      assuntoSlug:      requerimentoAssuntosTable.slug,
    })
    .from(requerimentosTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.id, requerimentosTable.assuntoId))
    .innerJoin(estudantesTable, eq(estudantesTable.id, requerimentosTable.estudanteId))
    .where(and(
      eq(requerimentosTable.id, String(req.params.id)),
      req.escolaId ? or(eq(estudantesTable.escolaId, req.escolaId), isNull(estudantesTable.escolaId)) : undefined,
    ))
    .limit(1);
  if (!existente) return res.status(404).json({ error: "Requerimento não encontrado." });

  const rolesAnalisadoras = await buscarRolesAnalisadoras(existente.assuntoId);
  const podeAnalisar = roles.some(r => rolesAnalisadoras.includes(r));
  if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });

  const [atualizado] = await db
    .update(requerimentosTable)
    .set({
      status,
      parecer: status === "indeferido" ? (parecer?.trim() || null) : null,
      analisadoPorId: usuarioId,
      analisadoEm:    new Date(),
      atualizadoEm:   new Date(),
    })
    .where(eq(requerimentosTable.id, String(req.params.id)))
    .returning();

  // ── Efeitos do Deferimento ─────────────────────────────────────────────────
  let cartaoMotivo: string | undefined;
  let cartaoCriado = false;
  if (status === "deferido") {
    try {
      const resultado = await processarDeferimento(existente, usuarioId);
      cartaoCriado = resultado.criado;
      if (!resultado.criado) {
        cartaoMotivo = resultado.motivo;
        console.warn(`[deferimento] Cartão não gerado: ${resultado.motivo}`);
      }
    } catch (errDef) {
      console.error("[deferimento] Erro ao gerar cartão:", errDef);
      cartaoMotivo = "Erro interno ao gerar cartão";
    }
  }

  await registrarAuditoria({
    usuarioId, operacao: "UPDATE", tabela: "requerimentos", registroId: String(req.params.id),
    dadosDepois: { status, parecer: parecer ?? null },
    ipOrigem: req.ip,
  });

  res.json({ ...atualizado, cartaoCriado, cartaoMotivo });
});

// ── Processamento de Deferimento — geração de cartões ─────────────────────────
// Retorna string descrevendo o resultado para o endpoint poder reportar diagnóstico.
async function processarDeferimento(req_: {
  id: string; estudanteId: string; requerenteId: string; matriculaId: string | null;
  dataSolicitacao: string | null; horaSolicitacao: string | null;
  exposicaoMotivos: string | null; assuntoSlug: string | null;
  horaSolicitacaoOverride?: string | null;
}, analisadoPorId: string): Promise<{ criado: boolean; motivo?: string }> {
  const slug = req_.assuntoSlug;
  if (!slug || !["saida-semestral", "saida-eventual"].includes(slug)) {
    const motivo = slug !== null
      ? `assuntoSlug="${slug}" não gera cartão automático`
      : `assuntoSlug é null — configure o slug do assunto em Tipos de Solicitação`;
    console.warn(`[deferimento] req ${req_.id}: ${motivo}`);
    return { criado: false, motivo };
  }

  // Buscar usuarioId e turmaId do estudante
  const [est] = await db
    .select({ usuarioId: estudantesTable.usuarioId, turmaId: estudantesTable.turmaId })
    .from(estudantesTable)
    .where(eq(estudantesTable.id, req_.estudanteId))
    .limit(1);
  if (!est?.usuarioId) {
    const motivo = `estudante ${req_.estudanteId} sem usuarioId vinculado`;
    console.warn(`[deferimento] req ${req_.id}: ${motivo} — cartão não gerado`);
    return { criado: false, motivo };
  }

  if (slug === "saida-semestral") {
    // 1º: matrícula explícita ou ativa em matriculas
    const matWhere = req_.matriculaId
      ? and(eq(matriculasTable.id, req_.matriculaId), isNull(matriculasTable.deletadoEm))
      : and(eq(matriculasTable.usuarioId, est.usuarioId), eq(matriculasTable.ativo, true), isNull(matriculasTable.deletadoEm));
    const [mat] = await db
      .select({ id: matriculasTable.id, ano: matriculasTable.ano, semestre: matriculasTable.semestre })
      .from(matriculasTable)
      .where(matWhere)
      .limit(1);

    // 2º fallback: ano/semestre via estudantes.turmaId → turmas (sistema sem módulo de matrícula)
    let anoSemestre: { id: string | null; ano: number; semestre: number } | null = mat ?? null;
    if (!anoSemestre && est.turmaId) {
      const [turma] = await db
        .select({ ano: turmasTable.ano, semestre: turmasTable.semestre })
        .from(turmasTable)
        .where(eq(turmasTable.id, est.turmaId))
        .limit(1);
      if (turma !== undefined) {
        // turmas.ano e turmas.semestre são nullable — usar ano/semestre atual como último recurso
        const anoAtual = new Date().getFullYear();
        const semAtual = (new Date().getMonth() < 6 ? 1 : 2) as 1 | 2;
        const ano = turma.ano ?? anoAtual;
        const semestre = (turma.semestre ?? semAtual) as 1 | 2;
        anoSemestre = { id: null, ano, semestre };
        console.info(`[deferimento] req ${req_.id}: usando turma ${est.turmaId} (ano=${ano} sem=${semestre}${!turma.ano || !turma.semestre ? " — inferido do calendário atual" : ""})`);
      }
    }

    if (!anoSemestre) {
      const motivo = `nenhuma matrícula ativa nem turma com ano/semestre para estudante ${req_.estudanteId}`;
      console.warn(`[deferimento] req ${req_.id}: ${motivo} — cartão não gerado`);
      return { criado: false, motivo };
    }

    const tipo = "cartao-semestral" as const;
    const jaExiste = await db
      .select({ id: carteirasTable.id })
      .from(carteirasTable)
      .where(and(
        eq(carteirasTable.usuarioId, est.usuarioId),
        eq(carteirasTable.tipo, tipo),
        eq(carteirasTable.ano, anoSemestre.ano),
        eq(carteirasTable.semestre, anoSemestre.semestre),
        eq(carteirasTable.status, "ativa"),
      ))
      .limit(1);
    if (jaExiste.length) return { criado: false, motivo: "cartão semestral já existe para este período (idempotente)" };

    const horaSaida = req_.horaSolicitacaoOverride ?? req_.horaSolicitacao ?? null;
    const token = gerarTokenCarteira(est.usuarioId, tipo, anoSemestre.ano, anoSemestre.semestre);
    await db.insert(carteirasTable).values({
      usuarioId:    est.usuarioId,
      matriculaId:  anoSemestre.id,
      tipo, ano: anoSemestre.ano, semestre: anoSemestre.semestre,
      horarioSaida: horaSaida,
      status: "ativa", token,
    });
    return { criado: true };

  } else { // saida-eventual
    const horaSaida   = req_.horaSolicitacaoOverride ?? req_.horaSolicitacao ?? null;
    const dataSaida   = req_.dataSolicitacao ?? null;
    if (!dataSaida || !horaSaida) {
      const motivo = `dataSolicitacao ou horaSolicitacao ausentes — requerimento criado antes de requerDataHora ser obrigatório; use o override horaSolicitacao + dataSolicitacao no body de reprocessar-deferimento`;
      console.warn(`[deferimento] req ${req_.id}: ${motivo}`);
      return { criado: false, motivo };
    }

    const token = gerarTokenCarteira(est.usuarioId, "cartao-saida-eventual",
      new Date().getFullYear(), new Date().getMonth() < 6 ? 1 : 2);

    await db.insert(cartoesSaidaTable).values({
      estudanteId:   req_.estudanteId,
      responsavelId: req_.requerenteId,
      dataSaida,
      horarioSaida:  horaSaida,
      motivo:        req_.exposicaoMotivos?.slice(0, 300) ?? null,
      status:        "aprovado",
      aprovadoPorId: analisadoPorId,
      aprovadoEm:    new Date(),
      token,
    });
    return { criado: true };
  }
}

// ── POST /api/requerimentos/:id/reprocessar-deferimento ──────────────────────
// Permite recriar o cartão para requerimentos já deferidos cujo cartão não foi gerado
router.post("/:id/reprocessar-deferimento", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);

  const [existente] = await db
    .select({
      id:               requerimentosTable.id,
      status:           requerimentosTable.status,
      estudanteId:      requerimentosTable.estudanteId,
      requerenteId:     requerimentosTable.requerenteId,
      matriculaId:      requerimentosTable.matriculaId,
      dataSolicitacao:  requerimentosTable.dataSolicitacao,
      horaSolicitacao:  requerimentosTable.horaSolicitacao,
      exposicaoMotivos: requerimentosTable.exposicaoMotivos,
      assuntoId:        requerimentosTable.assuntoId,
      assuntoSlug:      requerimentoAssuntosTable.slug,
    })
    .from(requerimentosTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.id, requerimentosTable.assuntoId))
    .innerJoin(estudantesTable, eq(estudantesTable.id, requerimentosTable.estudanteId))
    .where(and(
      eq(requerimentosTable.id, String(req.params.id)),
      req.escolaId ? or(eq(estudantesTable.escolaId, req.escolaId), isNull(estudantesTable.escolaId)) : undefined,
    ))
    .limit(1);

  if (!existente) return res.status(404).json({ error: "Requerimento não encontrado." });
  if (existente.status !== "deferido") return res.status(422).json({ error: "Reprocessamento disponível apenas para requerimentos deferidos." });

  const rolesAnalisadoras = await buscarRolesAnalisadoras(existente.assuntoId);
  const podeAnalisar = roles.some(r => rolesAnalisadoras.includes(r));
  if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });

  // Aceita overrides para requerimentos legados criados sem data/hora
  const { horaSolicitacao: horaSolicitacaoOverride, dataSolicitacao: dataSolicitacaoOverride } = req.body ?? {};

  try {
    const resultado = await processarDeferimento(
      { ...existente, horaSolicitacaoOverride, dataSolicitacao: dataSolicitacaoOverride ?? existente.dataSolicitacao },
      usuarioId,
    );
    if (resultado.criado) {
      res.json({ ok: true, criado: true, message: "Cartão emitido com sucesso." });
    } else {
      res.status(422).json({ ok: false, criado: false, motivo: resultado.motivo });
    }
  } catch (err) {
    console.error("[reprocessar-deferimento] Erro:", err);
    res.status(500).json({ error: "Erro ao reprocessar cartão." });
  }
});

// ── POST /api/requerimentos/:id/assinar-analise ───────────────────────────────
router.post("/:id/assinar-analise", requireAuth, async (req, res) => {
  const usuarioId = req.usuarioId!;
  const roles = await buscarRoles(usuarioId);
  const parsed = assinarSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });
  const { metodo, senha } = parsed.data;

  const [req_] = await db
    .select({ id: requerimentosTable.id, status: requerimentosTable.status, assuntoId: requerimentosTable.assuntoId })
    .from(requerimentosTable)
    .innerJoin(estudantesTable, eq(estudantesTable.id, requerimentosTable.estudanteId))
    .where(and(
      eq(requerimentosTable.id, String(req.params.id)),
      req.escolaId ? or(eq(estudantesTable.escolaId, req.escolaId), isNull(estudantesTable.escolaId)) : undefined,
    ))
    .limit(1);
  if (!req_) return res.status(404).json({ error: "Requerimento não encontrado." });

  const rolesAnalisadoras720 = await buscarRolesAnalisadoras(req_.assuntoId);
  const podeAnalisar = roles.some(r => rolesAnalisadoras720.includes(r));
  if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });

  if (!["deferido", "indeferido"].includes(req_.status)) {
    return res.status(422).json({ error: "Analise o requerimento (deferir ou indeferir) antes de assinar." });
  }

  if (metodo === "senha") {
    if (!senha) return res.status(400).json({ error: "Senha é obrigatória para assinar." });
    const [usuario] = await db
      .select({ senhaHash: usuariosTable.senhaHash })
      .from(usuariosTable).where(eq(usuariosTable.id, usuarioId)).limit(1);
    if (!usuario?.senhaHash) return res.status(400).json({ error: "Usuário sem senha cadastrada." });
    const ok = await bcrypt.compare(senha, usuario.senhaHash);
    if (!ok) return res.status(401).json({ error: "Senha incorreta." });
  }

  const tokenHash = gerarTokenHash(req_.id, usuarioId, senha ?? "token");

  await db
    .insert(requerimentoAssinaturasTable)
    .values({
      requerimentoId: req_.id,
      usuarioId,
      papel: "analisador",
      metodo,
      tokenHash,
      ipOrigem: req.ip ?? null,
    })
    .onConflictDoNothing();

  res.json({ ok: true, tokenHash });
});

// ── ADMIN: GET /api/requerimentos/admin/tipos ─────────────────────────────────
router.get("/admin/tipos", requirePermissao("roles:manage"), async (_req, res) => {
  const tipos = await db.select().from(requerimentoTiposTable).orderBy(requerimentoTiposTable.ordem);
  const assuntos = await db.select().from(requerimentoAssuntosTable).orderBy(requerimentoAssuntosTable.ordem);
  const analisadores = await db.select().from(requerimentoTipoAnalisadoresTable);
  res.json(tipos.map(t => ({
    ...t,
    assuntos: assuntos.filter(a => a.tipoId === t.id),
    analisadores: analisadores.filter(a => a.tipoId === t.id).map(a => a.roleNome),
  })));
});

router.post("/admin/tipos", requirePermissao("roles:manage"), async (req, res) => {
  const { nome, ordem } = req.body;
  if (!nome) return res.status(400).json({ error: "Nome obrigatório." });
  const [novo] = await db.insert(requerimentoTiposTable).values({ nome, ordem: ordem ?? 99, ativo: true }).returning();
  res.status(201).json(novo);
});

router.put("/admin/tipos/:id", requirePermissao("roles:manage"), async (req, res) => {
  const { nome, ordem, ativo } = req.body;
  const [atualizado] = await db.update(requerimentoTiposTable)
    .set({ nome, ordem, ativo })
    .where(eq(requerimentoTiposTable.id, String(req.params.id)))
    .returning();
  if (!atualizado) return res.status(404).json({ error: "Tipo não encontrado." });
  res.json(atualizado);
});

// ── ADMIN: GET /api/requerimentos/admin/tipos/:id/analisadores ────────────────
router.get("/admin/tipos/:id/analisadores", requirePermissao("roles:manage"), async (req, res) => {
  const tipoId = String(req.params.id);
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .where(eq(requerimentoTipoAnalisadoresTable.tipoId, tipoId));
  res.json({ roles: rows.map(r => r.roleNome) });
});

// ── ADMIN: PUT /api/requerimentos/admin/tipos/:id/analisadores ────────────────
router.put("/admin/tipos/:id/analisadores", requirePermissao("roles:manage"), async (req, res) => {
  const tipoId = String(req.params.id);
  const { roles: rawRoles } = req.body as { roles: unknown };

  if (!Array.isArray(rawRoles) || rawRoles.length === 0) {
    return res.status(400).json({ error: "Pelo menos uma role é obrigatória." });
  }
  for (const r of rawRoles) {
    if (typeof r !== "string" || r.trim() === "" || r.length > 50) {
      return res.status(400).json({ error: "Cada role deve ser uma string não vazia com no máximo 50 caracteres." });
    }
  }
  const novasRoles = [...new Set((rawRoles as string[]).map(r => r.trim()))];

  // Verificar que o tipo existe
  const [tipo] = await db.select({ id: requerimentoTiposTable.id })
    .from(requerimentoTiposTable)
    .where(eq(requerimentoTiposTable.id, tipoId))
    .limit(1);
  if (!tipo) return res.status(404).json({ error: "Tipo não encontrado." });

  // Substituição atômica: DELETE + INSERT em transação
  await db.transaction(async (tx) => {
    await tx.delete(requerimentoTipoAnalisadoresTable)
      .where(eq(requerimentoTipoAnalisadoresTable.tipoId, tipoId));
    await tx.insert(requerimentoTipoAnalisadoresTable)
      .values(novasRoles.map(roleNome => ({ tipoId, roleNome })));
  });

  res.json({ roles: novasRoles });
});

// Mapeia o campo de UI "emissaoAutomatica" para slug + requerDataHora
function resolverSlug(emissao?: string | null): { slug: string | null; requerDataHora: boolean } {
  if (emissao === "cartao-semestral") return { slug: "saida-semestral", requerDataHora: true };
  if (emissao === "cartao-diario")    return { slug: "saida-eventual",  requerDataHora: true };
  return { slug: null, requerDataHora: false };
}

router.post("/admin/assuntos", requirePermissao("roles:manage"), async (req, res) => {
  const { tipoId, nome, descricao, requerMotivos, ordem, emissaoAutomatica } = req.body;
  if (!tipoId || !nome) return res.status(400).json({ error: "tipoId e nome obrigatórios." });
  const { slug, requerDataHora } = resolverSlug(emissaoAutomatica);
  const [novo] = await db.insert(requerimentoAssuntosTable)
    .values({ tipoId, nome, descricao: descricao ?? null, requerMotivos: !!requerMotivos,
              slug, requerDataHora, ordem: ordem ?? 99, ativo: true })
    .returning();
  res.status(201).json(novo);
});

router.put("/admin/assuntos/:id", requirePermissao("roles:manage"), async (req, res) => {
  const { nome, descricao, requerMotivos, ordem, ativo, emissaoAutomatica } = req.body;
  const slugFields = emissaoAutomatica !== undefined ? resolverSlug(emissaoAutomatica) : {};
  const [atualizado] = await db.update(requerimentoAssuntosTable)
    .set({ nome, descricao, requerMotivos, ordem, ativo, ...slugFields })
    .where(eq(requerimentoAssuntosTable.id, String(req.params.id)))
    .returning();
  if (!atualizado) return res.status(404).json({ error: "Assunto não encontrado." });
  res.json(atualizado);
});

router.delete("/admin/assuntos/:id", requirePermissao("roles:manage"), async (req, res) => {
  await db.delete(requerimentoAssuntosTable).where(eq(requerimentoAssuntosTable.id, String(req.params.id)));
  res.json({ ok: true });
});

export default router;
