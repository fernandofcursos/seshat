import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  db, estudantesTable, turmasTable, cursosTable, eq, isNull, and,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";
import { createHash, createCipheriv, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { requireTenant } from "../middleware/tenant.js";
import { contratoV1Schema } from "../lib/importar-base-alunos/contrato.js";
import { importarBaseAlunos } from "../lib/importar-base-alunos/importar.js";
import { criarRepositorioDrizzle } from "../lib/importar-base-alunos/repositorio-drizzle.js";
import { descreverErroBanco } from "../lib/erro-banco.js";
import { coberturaAlunos, coberturaProfessores } from "../lib/cobertura-importacao.js";
import { contratoProfessoresV1Schema } from "../lib/importar-professores-seshat/contrato.js";
import { importarProfessoresSeshat } from "../lib/importar-professores-seshat/importar.js";
import { criarRepositorioProfessoresDrizzle } from "../lib/importar-professores-seshat/repositorio-drizzle.js";

const router = Router();
router.use(requireAuth);

// Shape dos dados vindos do frontend: { rows: [{ data: { nome, ..., } }] }
const rowSchema = z.object({ data: z.record(z.unknown()) });

function norm(val: unknown): string {
  return String(val ?? "").trim();
}

function normBool(val: unknown): boolean {
  const s = norm(val).toLowerCase();
  return s === "true" || s === "1" || s === "sim" || s === "yes";
}

function normInt(val: unknown): number | null {
  const n = parseInt(norm(val), 10);
  return isNaN(n) ? null : n;
}

// Helpers de criptografia para e-mail (igual ao seed-admin / auth)
function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    return createHash("sha256").update(raw).digest();
  }
  const secret = process.env.SESSION_SECRET ?? (() => { throw new Error("[startup] SESSION_SECRET não definida.") })();
  return createHash("sha256").update(secret).digest();
}

function encryptEmail(plaintext: string): string {
  const key = getKey();
  const iv  = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return iv.toString("hex") + ":" + enc.toString("hex");
}

function hashEmail(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex");
}

function generateCodigoAcesso(): string {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let r = "";
  for (let i = 0; i < 8; i++) r += charset[Math.floor(Math.random() * charset.length)];
  return r;
}

// POST /api/import/cursos — importar cursos via rows[]
router.post("/cursos", requirePermissao("import:execute"), async (req: Request, res: Response) => {
  try {
    const { rows } = z.object({ rows: z.array(rowSchema) }).parse(req.body);
    // Cada linha é independente: processa em paralelo e junta os resultados na ordem das linhas.
    const resultados = await Promise.all(rows.map(async (row): Promise<{ ok: true } | { erro: string }> => {
      const sigla   = norm(row.data["sigla"] ?? row.data["Sigla"])?.toUpperCase().slice(0, 4);
      const nome    = norm(row.data["nome"] ?? row.data["Curso"] ?? row.data["curso"]);
      const descricao = norm(row.data["descricao"] ?? row.data["Descricao"] ?? row.data["Descrição"]) || undefined;
      const ativo   = row.data["ativo"] !== undefined ? normBool(row.data["ativo"]) : true;
      // turnoNome é informativo — não persiste em cursos (cursos não têm turnoId)
      if (!sigla) return { erro: `"${nome || "?"}": sigla é obrigatória` };
      if (!nome)  return { erro: `Sigla "${sigla}": nome do curso é obrigatório` };
      try {
        // Unicidade é por escola (escola_id, sigla) e (escola_id, nome): conflito = já existe NESTA escola.
        const inseridos = await db.insert(cursosTable)
          .values({ sigla, nome, descricao, ativo, escolaId: req.escolaId ?? undefined })
          .onConflictDoNothing()
          .returning({ id: cursosTable.id });
        return inseridos.length > 0
          ? { ok: true }
          : { erro: `"${sigla}/${nome}": já existe um curso com essa sigla ou nome nesta escola` };
      } catch (err) {
        return { erro: `"${sigla}/${nome}": ${err instanceof Error ? err.message : "erro"}` };
      }
    }));
    const imported = resultados.filter((r) => "ok" in r).length;
    const errors = resultados.flatMap((r) => ("erro" in r ? [r.erro] : []));

    await registrarAuditoria({
      tabela: "cursos", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/cursos", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ imported, errors });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/import/turmas — importar turmas via rows[]
router.post("/turmas", requirePermissao("import:execute"), async (req: Request, res: Response) => {
  try {
    const { rows } = z.object({ rows: z.array(rowSchema) }).parse(req.body);
    let imported = 0;
    const errors: string[] = [];

    // Carregar cursos e turnos para lookup por nome
    const cursos = await db.select({ id: cursosTable.id, nome: cursosTable.nome }).from(cursosTable).where(and(isNull(cursosTable.deletadoEm), req.escolaId ? eq(cursosTable.escolaId, req.escolaId) : undefined));
    const cursoMap = new Map(cursos.map((c) => [c.nome.toLowerCase(), c.id]));

    const { turmasTable: t2, turmaTurnosTable, turnosTable } = await import("@workspace/db");
    const turnos = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable).where(req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined);
    const turnoMap = new Map(turnos.map((t) => [t.nome.toLowerCase(), t.id]));

    for (const row of rows) {
      const sigla  = norm(row.data["sigla"] ?? row.data["Sigla"] ?? row.data["Turma"]);
      const desc   = norm(row.data["descricao"] ?? row.data["Descrição"] ?? row.data["Descricao"] ?? sigla);
      const curso  = norm(row.data["cursoNome"] ?? row.data["curso"] ?? row.data["Curso"]);
      // turnoNomes aceita múltiplos separados por | ou ,
      const turnoNomesRaw = norm(row.data["turnoNomes"] ?? row.data["turnoNome"] ?? row.data["turno"] ?? row.data["Turno"]);
      const turnoNomes = turnoNomesRaw.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
      const ano      = normInt(row.data["ano"] ?? row.data["Ano"]);
      const semestre = normInt(row.data["semestre"] ?? row.data["Semestre"]);

      if (!sigla) { errors.push("Sigla é obrigatória"); continue; }
      if (turnoNomes.length === 0) { errors.push(`"${sigla}": ao menos um turno é obrigatório`); continue; }

      const cursoId = cursoMap.get(curso.toLowerCase());
      if (!cursoId) { errors.push(`Sigla "${sigla}": curso "${curso}" não encontrado`); continue; }

      const turnoIds: string[] = [];
      for (const nome of turnoNomes) {
        const tid = turnoMap.get(nome.toLowerCase());
        if (!tid) { errors.push(`Sigla "${sigla}": turno "${nome}" não encontrado`); }
        else turnoIds.push(tid);
      }
      if (turnoIds.length === 0) continue;

      try {
        const [turma] = await db.insert(t2).values({ sigla, descricao: desc, cursoId, ano, semestre, escolaId: req.escolaId ?? undefined }).onConflictDoNothing().returning();
        if (turma) {
          await db.insert(turmaTurnosTable).values(turnoIds.map((turnoId) => ({ turmaId: turma.id, turnoId }))).onConflictDoNothing();
        }
        imported++;
      } catch (err) {
        errors.push(`"${sigla}": ${err instanceof Error ? err.message : "erro"}`);
      }
    }

    await registrarAuditoria({
      tabela: "turmas", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/turmas", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ imported, errors });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/import/disciplinas — importar disciplinas e suas ofertas via rows[]
router.post("/disciplinas", requirePermissao("import:execute"), async (req: Request, res: Response) => {
  try {
    const { rows } = z.object({ rows: z.array(rowSchema) }).parse(req.body);
    let imported = 0;
    const errors: string[] = [];

    const { disciplinasTable, disciplinaOfertasTable, turnosTable } = await import("@workspace/db");

    const cursos = await db.select({ id: cursosTable.id, nome: cursosTable.nome }).from(cursosTable).where(and(isNull(cursosTable.deletadoEm), req.escolaId ? eq(cursosTable.escolaId, req.escolaId) : undefined));
    const cursoMap = new Map(cursos.map((c) => [c.nome.toLowerCase(), c.id]));

    const turnos = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable).where(req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined);
    const turnoMap = new Map(turnos.map((t) => [t.nome.toLowerCase(), t.id]));

    for (const row of rows) {
      const nome             = norm(row.data["nome"] ?? row.data["Nome"]);
      const sigla            = norm(row.data["sigla"] ?? row.data["Sigla"]) || nome.substring(0, 20);
      const codigoModulacao  = norm(row.data["codigoModulacao"] ?? row.data["codigo"] ?? row.data["Codigo"]) || nome.substring(0, 50);
      const cursoNome        = norm(row.data["cursoNome"] ?? row.data["curso"] ?? row.data["Curso"]);
      const turnoNome        = norm(row.data["turnoNome"] ?? row.data["turno"] ?? row.data["Turno"]);
      const ativo            = row.data["ativo"] !== undefined ? normBool(row.data["ativo"]) : true;

      if (!nome) { errors.push("Nome da disciplina é obrigatório"); continue; }

      const cursoId = cursoMap.get(cursoNome.toLowerCase());
      const turnoId = turnoMap.get(turnoNome.toLowerCase());

      if (!cursoId) { errors.push(`"${nome}": curso "${cursoNome}" não encontrado`); continue; }
      if (!turnoId) { errors.push(`"${nome}": turno "${turnoNome}" não encontrado`); continue; }

      try {
        // 1. Upsert disciplina por nome
        await db.insert(disciplinasTable).values({ nome, sigla, codigoModulacao }).onConflictDoNothing();
        const [disciplina] = await db
          .select({ id: disciplinasTable.id })
          .from(disciplinasTable)
          .where(eq(disciplinasTable.nome, nome));

        if (!disciplina) { errors.push(`"${nome}": falha ao encontrar disciplina após insert`); continue; }

        // 2. Upsert em disciplina_ofertas por (disciplinaId, cursoId, turnoId)
        await db.insert(disciplinaOfertasTable)
          .values({ disciplinaId: disciplina.id, cursoId, turnoId, ativo, escolaId: req.escolaId ?? undefined })
          .onConflictDoNothing();

        imported++;
      } catch (err) {
        errors.push(`"${nome}": ${err instanceof Error ? err.message : "erro"}`);
      }
    }

    await registrarAuditoria({
      tabela: "disciplinas", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/disciplinas", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ imported, errors });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/import/professores — importar professores e vínculos via rows[]
router.post("/professores", requirePermissao("import:execute"), async (req: Request, res: Response) => {
  try {
    const { rows } = z.object({ rows: z.array(rowSchema) }).parse(req.body);
    let imported = 0;
    const errors: string[] = [];

    const {
      disciplinasTable, disciplinaOfertasTable, turnosTable,
      usuariosTable, rolesTable, usuariosRolesTable, usuarioDisciplinasTable,
    } = await import("@workspace/db");

    const cursos = await db.select({ id: cursosTable.id, nome: cursosTable.nome }).from(cursosTable).where(and(isNull(cursosTable.deletadoEm), req.escolaId ? eq(cursosTable.escolaId, req.escolaId) : undefined));
    const cursoMap = new Map(cursos.map((c) => [c.nome.toLowerCase(), c.id]));

    const turnos = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable).where(req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined);
    const turnoMap = new Map(turnos.map((t) => [t.nome.toLowerCase(), t.id]));

    // Lookup role professor uma vez
    const [professorRole] = await db
      .select({ id: rolesTable.id })
      .from(rolesTable)
      .where(eq(rolesTable.nome, "professor"));

    if (!professorRole) {
      return res.status(500).json({ error: "Role 'professor' não encontrada — execute seed-admin primeiro" });
    }

    for (const row of rows) {
      const nome           = norm(row.data["nome"] ?? row.data["Nome"]);
      const email          = norm(row.data["email"] ?? row.data["Email"]).toLowerCase();
      const disciplinaNome = norm(row.data["disciplinaNome"] ?? row.data["disciplina"] ?? row.data["Disciplina"]);
      const cursoNome      = norm(row.data["cursoNome"] ?? row.data["curso"] ?? row.data["Curso"]);
      const turnoNome      = norm(row.data["turnoNome"] ?? row.data["turno"] ?? row.data["Turno"]);

      if (!nome || !email) { errors.push("Nome e email são obrigatórios"); continue; }

      const cursoId = cursoMap.get(cursoNome.toLowerCase());
      const turnoId = turnoMap.get(turnoNome.toLowerCase());

      if (!cursoId) { errors.push(`"${email}": curso "${cursoNome}" não encontrado`); continue; }
      if (!turnoId) { errors.push(`"${email}": turno "${turnoNome}" não encontrado`); continue; }

      try {
        // 1. Lookup disciplinaOfertaId
        const [disciplina] = await db
          .select({ id: disciplinasTable.id })
          .from(disciplinasTable)
          .where(eq(disciplinasTable.nome, disciplinaNome));

        if (!disciplina) { errors.push(`"${email}": disciplina "${disciplinaNome}" não encontrada`); continue; }

        const [oferta] = await db
          .select({ id: disciplinaOfertasTable.id })
          .from(disciplinaOfertasTable)
          .where(and(
            eq(disciplinaOfertasTable.disciplinaId, disciplina.id),
            eq(disciplinaOfertasTable.cursoId, cursoId),
            eq(disciplinaOfertasTable.turnoId, turnoId),
          ));

        if (!oferta) { errors.push(`"${email}": oferta de "${disciplinaNome}" para curso+turno não encontrada`); continue; }

        // 2. Verificar se usuário existe pelo emailHash
        const eHash = hashEmail(email);
        const [usuarioExistente] = await db
          .select({ id: usuariosTable.id })
          .from(usuariosTable)
          .where(eq(usuariosTable.emailHash, eHash));

        let usuarioId: string;

        if (usuarioExistente) {
          usuarioId = usuarioExistente.id;
          // Garantir role professor
          await db.insert(usuariosRolesTable)
            .values({ usuarioId, roleId: professorRole.id })
            .onConflictDoNothing();
        } else {
          // Criar usuário professor
          const codigoAcesso = generateCodigoAcesso();
          const senhaTemp    = generateCodigoAcesso(); // senha temporária
          const senhaHash    = await bcrypt.hash(senhaTemp, 10);

          const [novoUsuario] = await db.insert(usuariosTable).values({
            nome,
            emailEncrypted: encryptEmail(email),
            emailHash: eHash,
            codigoAcesso,
            senhaHash,
            primeiroAcesso: true,
          }).returning({ id: usuariosTable.id });

          usuarioId = novoUsuario.id;

          await db.insert(usuariosRolesTable)
            .values({ usuarioId, roleId: professorRole.id })
            .onConflictDoNothing();
        }

        // 3. Upsert em usuario_disciplinas
        await db.insert(usuarioDisciplinasTable)
          .values({ usuarioId, disciplinaOfertaId: oferta.id })
          .onConflictDoNothing();

        imported++;
      } catch (err) {
        errors.push(`"${email}": ${err instanceof Error ? err.message : "erro"}`);
      }
    }

    await registrarAuditoria({
      tabela: "usuarios", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/professores", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ imported, errors });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/import/estudantes — importar estudantes via rows[]
router.post("/estudantes", requirePermissao("import:execute"), async (req: Request, res: Response) => {
  try {
    const { rows } = z.object({ rows: z.array(rowSchema) }).parse(req.body);
    let imported = 0;
    const errors: string[] = [];

    // Carregar turmas para lookup por sigla
    const turmas = await db
      .select({ id: turmasTable.id, sigla: turmasTable.sigla })
      .from(turmasTable)
      .where(and(isNull(turmasTable.deletadoEm), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined));
    const turmaMap = new Map(turmas.map((t) => [t.sigla.toLowerCase(), t.id]));

    const { estudantesTable: est } = await import("@workspace/db");

    for (const row of rows) {
      const nome     = norm(row.data["nome"] ?? row.data["Nome"]);
      const registro = norm(row.data["registro"] ?? row.data["Registro"] ?? row.data["Matrícula"] ?? row.data["Matricula"]);
      const turma    = norm(row.data["turma"] ?? row.data["turmaSigla"] ?? row.data["Turma"]);
      const observacao = norm(row.data["observacao"] ?? row.data["Observação"] ?? row.data["Observacao"]) || null;

      if (!nome || !registro) { errors.push(`Linha inválida: nome e registro são obrigatórios`); continue; }

      const turmaId = turmaMap.get(turma.toLowerCase());
      if (!turmaId) { errors.push(`Registro "${registro}": turma "${turma}" não encontrada`); continue; }

      try {
        const [existente] = await db
          .select({ id: est.id })
          .from(est)
          .where(and(eq(est.registro, registro), req.escolaId ? eq(est.escolaId, req.escolaId) : undefined));

        if (existente) {
          await db.update(est)
            .set({ nome, turmaId, observacao, atualizadoEm: new Date() })
            .where(eq(est.id, existente.id));
        } else {
          await db.insert(est).values({ nome, registro, turmaId, observacao, escolaId: req.escolaId ?? null });
        }
        imported++;
      } catch (err) {
        errors.push(`Registro "${registro}": ${err instanceof Error ? err.message : "erro"}`);
      }
    }

    await registrarAuditoria({
      tabela: "estudantes", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/estudantes", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ imported, errors });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/import/alunos-seshat — JSON v1 da automação importar_base_dados_alunos_seshat.
// Upsert por chave no tenant ativo; nunca apaga; null não sobrescreve; listas aditivas.
router.post("/alunos-seshat", requirePermissao("import:execute"), requireTenant, async (req: Request, res: Response) => {
  const parsed = contratoV1Schema.safeParse(req.body);
  if (!parsed.success) {
    const p = parsed.error.issues[0];
    return res.status(400).json({ error: `JSON fora do contrato v1: ${p?.path.join(".") || "corpo"} — ${p?.message ?? "inválido"}` });
  }
  try {
    const resultado = await importarBaseAlunos(criarRepositorioDrizzle(req.escolaId!), parsed.data);

    // Auditoria só com contagens — nunca CPF, telefones ou chaves
    const base = {
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/alunos-seshat", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    };
    await registrarAuditoria({ ...base, tabela: "estudantes", operacao: "INSERT", dadosDepois: { ...resultado.estudantes, erros: resultado.erros.length } });
    await registrarAuditoria({ ...base, tabela: "responsaveis", operacao: "INSERT", dadosDepois: { ...resultado.responsaveis } });
    await registrarAuditoria({ ...base, tabela: "turmas", operacao: "INSERT", dadosDepois: { ...resultado.turmas, cursosCriados: resultado.cursos.criados, turnosCriados: resultado.turnos.criados } });

    res.json({ ...resultado, cobertura: coberturaAlunos(resultado, parsed.data) });
  } catch (err) {
    // Nunca devolver err.message: erros do banco trazem os parâmetros (dados pessoais).
    // descreverErroBanco devolve só o código do Postgres e nomes de regra/coluna.
    console.error("[import/alunos-seshat] falha:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: descreverErroBanco(err, "Erro ao importar a base de alunos") });
  }
});

// POST /api/import/professores-seshat — JSON v1 da automação importar_professores_seshat.
// Servidores e disciplinas por upsert (nunca apaga; null não sobrescreve); grade do semestre
// substituída só para servidores com grade_completa = true.
router.post("/professores-seshat", requirePermissao("import:execute"), requireTenant, async (req: Request, res: Response) => {
  const parsed = contratoProfessoresV1Schema.safeParse(req.body);
  if (!parsed.success) {
    const p = parsed.error.issues[0];
    return res.status(400).json({ error: `JSON fora do contrato v1: ${p?.path.join(".") || "corpo"} — ${p?.message ?? "inválido"}` });
  }
  try {
    const resultado = await importarProfessoresSeshat(criarRepositorioProfessoresDrizzle(req.escolaId!), parsed.data);

    // Auditoria só com contagens — nunca e-mails ou chaves
    const base = {
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/import/professores-seshat", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    };
    await registrarAuditoria({ ...base, tabela: "servidores", operacao: "INSERT", dadosDepois: { ...resultado.servidores, usuarios: resultado.usuarios, erros: resultado.erros.length } });
    await registrarAuditoria({ ...base, tabela: "disciplinas", operacao: "INSERT", dadosDepois: { ...resultado.disciplinas, ofertasCriadas: resultado.ofertas.criadas } });
    await registrarAuditoria({ ...base, tabela: "horarios_aulas", operacao: "INSERT", dadosDepois: { ...resultado.grade, ano: parsed.data.ano, semestre: parsed.data.semestre } });

    res.json({ ...resultado, cobertura: coberturaProfessores(resultado, parsed.data) });
  } catch (err) {
    // Nunca devolver err.message: erros do banco trazem os parâmetros (dados pessoais).
    // descreverErroBanco devolve só o código do Postgres e nomes de regra/coluna.
    console.error("[import/professores-seshat] falha:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: descreverErroBanco(err, "Erro ao importar professores e grade") });
  }
});

export default router;
