import { Router, Request, Response } from "express";
import { createHash, createDecipheriv } from "crypto";
import {
  db,
  estudantesTable,
  turmasTable,
  turmaTurnosTable,
  cursosTable,
  turnosTable,
  eq,
  isNull,
  isNotNull,
  and,
  or,
  ilike,
  inArray,
  usuariosTable,
  usuariosRolesTable,
  rolesTable,
  usuarioDisciplinasTable,
  disciplinaOfertasTable,
  disciplinasTable,
  coordenadorCursosTable,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { emailParaResposta } from "../lib/email-ficticio.js";
import { resolverEscopo, type EscopoCarometro } from "../lib/escopo-carometro.js";
import { criarRepositorioEscopo } from "../lib/escopo-carometro-repositorio.js";

const router = Router();
router.use(requireAuth);

// ─── Tipo retornado pelos endpoints de grupo (alinhado com o frontend) ────────

type UsuarioCardAPI = {
  id: string;
  nome: string | null;
  email: string;
  /** Usuário sem e-mail real (fictício): `email` vem vazio. */
  emailPendente: boolean;
  fotoUrl: string | null;
  codigoAcesso: string;
  roles: { id: string; nome: string }[];
  ofertas: {
    ofertaId: string;
    disciplinaId: string;
    disciplinaNome: string;
    cursoId: string;
    cursoNome: string;
    turnoId: string;
    turnoNome: string;
  }[];
  cursosCoordenados: { id: string; nome: string }[];
};

// ─── Função auxiliar ──────────────────────────────────────────────────────────

function decryptEmail(encrypted: string, secret: string): string {
  try {
    const key = createHash("sha256").update(secret).digest();
    const [ivHex, encHex] = encrypted.split(":");
    if (!ivHex || !encHex) return "";
    const decipher = createDecipheriv("aes-256-cbc", key, Buffer.from(ivHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(encHex, "hex")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

async function getUsuariosPorRoles(nomes: string[], escolaId?: string | null): Promise<UsuarioCardAPI[]> {
  const secret = process.env["SESSION_SECRET"] ?? (() => { throw new Error("[startup] SESSION_SECRET não definida.") })();

  // 1. Buscar usuários com as roles informadas, isolados pela escola do solicitante
  const whereClause = escolaId
    ? and(inArray(rolesTable.nome, nomes), eq(usuariosTable.escolaId, escolaId))
    : inArray(rolesTable.nome, nomes);

  const usuariosRows = await db
    .select({
      id:               usuariosTable.id,
      nome:             usuariosTable.nome,
      emailEncrypted:   usuariosTable.emailEncrypted,
      codigoAcesso:     usuariosTable.codigoAcesso,
      fotoId:           usuariosTable.fotoId,
      fotoStorageKey:   usuariosTable.fotoStorageKey,
      roleId:           rolesTable.id,
      roleName:         rolesTable.nome,
    })
    .from(usuariosTable)
    .innerJoin(usuariosRolesTable, eq(usuariosRolesTable.usuarioId, usuariosTable.id))
    .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
    .where(whereClause);

  // Consolidar por usuário
  const usuarioMap = new Map<string, {
    id: string; nome: string | null; email: string; emailPendente: boolean; codigoAcesso: string;
    fotoId: string | null; fotoStorageKey: string | null;
    roles: Map<string, string>; // id → nome
  }>();

  for (const row of usuariosRows) {
    if (!usuarioMap.has(row.id)) {
      usuarioMap.set(row.id, {
        id: row.id, nome: row.nome,
        ...emailParaResposta(decryptEmail(row.emailEncrypted, secret)),
        codigoAcesso: row.codigoAcesso,
        fotoId: row.fotoId ?? null,
        fotoStorageKey: row.fotoStorageKey ?? null,
        roles: new Map(),
      });
    }
    usuarioMap.get(row.id)!.roles.set(row.roleId, row.roleName);
  }

  const usuarioIds = [...usuarioMap.keys()];
  if (usuarioIds.length === 0) return [];

  // 2. Buscar ofertas (disciplina/curso/turno) de cada usuário
  const ofertaRows = await db
    .select({
      usuarioId:      usuarioDisciplinasTable.usuarioId,
      ofertaId:       disciplinaOfertasTable.id,
      disciplinaId:   disciplinasTable.id,
      disciplinaNome: disciplinasTable.nome,
      cursoId:        cursosTable.id,
      cursoNome:      cursosTable.nome,
      turnoId:        turnosTable.id,
      turnoNome:      turnosTable.nome,
    })
    .from(usuarioDisciplinasTable)
    .innerJoin(disciplinaOfertasTable, eq(disciplinaOfertasTable.id, usuarioDisciplinasTable.disciplinaOfertaId))
    .innerJoin(disciplinasTable, eq(disciplinasTable.id, disciplinaOfertasTable.disciplinaId))
    .innerJoin(cursosTable, eq(cursosTable.id, disciplinaOfertasTable.cursoId))
    .innerJoin(turnosTable, eq(turnosTable.id, disciplinaOfertasTable.turnoId))
    .where(inArray(usuarioDisciplinasTable.usuarioId, usuarioIds));

  // Indexar ofertas por usuário
  const ofertaMap = new Map<string, UsuarioCardAPI["ofertas"]>();
  for (const o of ofertaRows) {
    if (!ofertaMap.has(o.usuarioId)) ofertaMap.set(o.usuarioId, []);
    ofertaMap.get(o.usuarioId)!.push({
      ofertaId: o.ofertaId,
      disciplinaId: o.disciplinaId,
      disciplinaNome: o.disciplinaNome,
      cursoId: o.cursoId,
      cursoNome: o.cursoNome,
      turnoId: o.turnoId,
      turnoNome: o.turnoNome,
    });
  }

  // 3. Buscar cursos coordenados
  const coordRows = await db
    .select({ usuarioId: coordenadorCursosTable.usuarioId, cursoId: cursosTable.id, cursoNome: cursosTable.nome })
    .from(coordenadorCursosTable)
    .innerJoin(cursosTable, eq(coordenadorCursosTable.cursoId, cursosTable.id))
    .where(inArray(coordenadorCursosTable.usuarioId, usuarioIds));

  const coordMap = new Map<string, { id: string; nome: string }[]>();
  for (const c of coordRows) {
    if (!coordMap.has(c.usuarioId)) coordMap.set(c.usuarioId, []);
    coordMap.get(c.usuarioId)!.push({ id: c.cursoId, nome: c.cursoNome });
  }

  // 4. Montar UsuarioCardAPI[]
  return [...usuarioMap.values()].map((u) => ({
    id: u.id,
    nome: u.nome,
    email: u.email,
    emailPendente: u.emailPendente,
    codigoAcesso: u.codigoAcesso,
    fotoUrl: u.fotoId
      ? `/api/fotos/${u.fotoId}`
      : (u.fotoStorageKey ? `/api/usuarios/${u.id}/foto` : null),
    roles: [...u.roles.entries()].map(([id, nome]) => ({ id, nome })),
    ofertas: ofertaMap.get(u.id) ?? [],
    cursosCoordenados: coordMap.get(u.id) ?? [],
  }));
}

// ─── Novos endpoints ──────────────────────────────────────────────────────────

// GET /api/carometro/equipe-gestora
router.get("/equipe-gestora", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["equipe_gestora"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar equipe gestora" });
  }
});

// GET /api/carometro/administracao
router.get("/administracao", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["secretaria", "administracao"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar administração" });
  }
});

// GET /api/carometro/equipe-pedagogica
router.get("/equipe-pedagogica", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["coordenador", "soe", "aee", "supervisao_pedagogica"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar equipe pedagógica" });
  }
});

// GET /api/carometro/corpo-docente
router.get("/corpo-docente", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["professor", "educador"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar corpo docente" });
  }
});

// GET /api/carometro/apoio-operacional
router.get("/apoio-operacional", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["inspetor", "limpeza", "portaria", "merendeira", "seguranca"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar apoio operacional" });
  }
});

// GET /api/carometro/usuarios — pai_responsavel e estudante
router.get("/usuarios", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    res.json(await getUsuariosPorRoles(["pai_responsavel", "estudante"], req.escolaId));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao carregar usuários" });
  }
});

// ─── GET / existente (estudantes) ─────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escopo do usuário (professor, coordenador, total ou bloqueado). Decidido aqui, no servidor. */
const escopoDoUsuario = (req: Request): Promise<EscopoCarometro> =>
  resolverEscopo(criarRepositorioEscopo(), req.usuarioId!, req.escolaId ?? "");

// GET /api/carometro/escopo — o que o usuário pode ver; o front usa para o filtro inicial (coordenador)
router.get("/escopo", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    const escopo = await escopoDoUsuario(req);
    if (escopo.tipo === "bloqueado") return res.status(403).json({ error: "Sem acesso ao carômetro." });
    res.json({ tipo: escopo.tipo, cursoIds: escopo.cursoIds });
  } catch (err) {
    console.error("[carometro] falha no escopo:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: "Erro ao carregar o escopo do carômetro" });
  }
});

// GET /api/carometro — retorna CarometroGroup[] agrupado por turma
// Filtros: ?turmaId=uuid&cursoId=uuid[,uuid…]&turnoId=uuid&busca=texto
// Escopo: professor vê só as turmas/turnos do vínculo; coordenador e equipe veem tudo (o front começa
// pelos cursos do coordenador); estudante e responsável não acessam.
router.get("/", requirePermissao("carometro:view"), async (req: Request, res: Response) => {
  try {
    const { turmaId, cursoId, turnoId, busca } = req.query;

    const escopo = await escopoDoUsuario(req);
    if (escopo.tipo === "bloqueado") return res.status(403).json({ error: "Sem acesso ao carômetro." });
    if (escopo.tipo === "professor" && escopo.turmaTurnos.length === 0) return res.json([]);

    const cursoIds = typeof cursoId === "string"
      ? cursoId.split(",").map((c) => c.trim()).filter(Boolean)
      : [];
    if (cursoIds.some((c) => !UUID.test(c))) return res.status(400).json({ error: "cursoId inválido." });

    const condicoes = [isNull(estudantesTable.deletadoEm)];
    // Isolamento multi-tenant: filtra pela escola do usuário logado.
    // Super-admin (req.escolaId === null) vê todos; demais veem apenas sua escola.
    if (req.escolaId) condicoes.push(eq(turmasTable.escolaId, req.escolaId));
    if (turmaId) condicoes.push(eq(estudantesTable.turmaId, turmaId as string));
    if (cursoIds.length === 1) condicoes.push(eq(turmasTable.cursoId, cursoIds[0]));
    else if (cursoIds.length > 1) condicoes.push(inArray(turmasTable.cursoId, cursoIds));
    if (turnoId) condicoes.push(eq(turmaTurnosTable.turnoId, turnoId as string));
    if (busca) condicoes.push(or(
      ilike(estudantesTable.nome, `%${busca}%`),
      ilike(estudantesTable.registro, `%${busca}%`),
    )!);
    // Professor: sempre junto (AND) dos filtros pedidos, nunca substituído por eles.
    if (escopo.tipo === "professor") {
      condicoes.push(or(...escopo.turmaTurnos.map((p) =>
        and(eq(estudantesTable.turmaId, p.turmaId), eq(turmaTurnosTable.turnoId, p.turnoId)),
      ))!);
    }

    const rows = await db
      .select({
        id:              estudantesTable.id,
        nome:            estudantesTable.nome,
        registro:        estudantesTable.registro,
        dataNascimento:  estudantesTable.dataNascimento,
        turmaId:         estudantesTable.turmaId,
        turmaSigla:      turmasTable.sigla,
        turmaDescricao:  turmasTable.descricao,
        cursoId:         cursosTable.id,
        cursoNome:       cursosTable.nome,
        turnoId:         turnosTable.id,
        turnoNome:       turnosTable.nome,
        fotoId:         estudantesTable.fotoId,
        fotoStorageKey: estudantesTable.fotoStorageKey,
      })
      .from(estudantesTable)
      .leftJoin(turmasTable,      eq(estudantesTable.turmaId,  turmasTable.id))
      .leftJoin(cursosTable,      eq(turmasTable.cursoId,      cursosTable.id))
      .leftJoin(turmaTurnosTable, eq(turmaTurnosTable.turmaId, estudantesTable.turmaId))
      .leftJoin(turnosTable,      eq(turmaTurnosTable.turnoId, turnosTable.id))
      .where(and(...condicoes))
      .orderBy(turnosTable.nome, cursosTable.nome, turmasTable.sigla, estudantesTable.nome);

    // Descriptografar fotos e agrupar por turma
    // (JOIN com turmaTurnosTable pode gerar linhas duplicadas por estudante se turma tiver N turnos)
    const turmaMap = new Map<string, {
      turmaId: string; turmaSigla: string; turmaDescricao: string;
      cursoId: string; cursoNome: string;
      turnoId: string; turnoNome: string;
      estudantes: Map<string, { id: string; nome: string; registro: string; dataNascimento: string | null; fotoUrl: string | null }>;
    }>();

    for (const r of rows) {
      const tid = r.turmaId;
      if (!turmaMap.has(tid)) {
        turmaMap.set(tid, {
          turmaId:        tid,
          turmaSigla:     r.turmaSigla ?? "",
          turmaDescricao: r.turmaDescricao ?? "",
          cursoId:        r.cursoId ?? "",
          cursoNome:      r.cursoNome ?? "",
          turnoId:        r.turnoId ?? "",
          turnoNome:      r.turnoNome ?? "",
          estudantes:     new Map(),
        });
      }

      const grupo = turmaMap.get(tid)!;

      // Deduplica estudante por id (pode aparecer N vezes se turma tem N turnos)
      if (!grupo.estudantes.has(r.id)) {
        const fotoUrl = r.fotoId
          ? `/api/fotos/${r.fotoId}`
          : (r.fotoStorageKey ? `/api/estudantes/${r.id}/foto` : null);
        grupo.estudantes.set(r.id, { id: r.id, nome: r.nome, registro: r.registro, dataNascimento: r.dataNascimento, fotoUrl });
      }
    }

    const groups = [...turmaMap.values()]
      .sort((a, b) => a.turnoNome.localeCompare(b.turnoNome) || a.cursoNome.localeCompare(b.cursoNome) || a.turmaSigla.localeCompare(b.turmaSigla))
      .map((g) => ({ ...g, estudantes: [...g.estudantes.values()] }));
    res.json(groups);
  } catch (err) {
    // Nunca devolver err.message: erros do banco trazem os parâmetros (nome/registro buscados).
    console.error("[carometro] falha:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: "Erro ao carregar carômetro" });
  }
});

export default router;
