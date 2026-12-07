import { Router, Request, Response } from "express";
import { db, usuariosTable, rolesTable, usuariosRolesTable, estudantesTable, estudanteEmailsTable, responsaveisEstudantesTable, eq, isNull, isNotNull, and, ne, inArray, ilike, or, sql, count, asc } from "@workspace/db";
import { usuarioDisciplinasTable, disciplinaOfertasTable, disciplinasTable, cursosTable, turnosTable, coordenadorCursosTable, fotosTable } from "@workspace/db/schema";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, permitirManageOuProprio, buscarPermissoes, permissoesEfetivas, buscarRoles, invalidarCachePermissoes } from "../lib/permissions.js";
import { ehEstudanteMenor } from "../lib/maioridade.js";
import { gravarFotoEstudante } from "../lib/foto-estudante.js";
import { registrarAuditoria } from "../lib/audit.js";
import { enviarEmailBoasVindas } from "../lib/mailer.js";
import { padraoBuscaNome } from "../lib/usuarios-busca.js";
import { ehEmailFicticio, emailParaResposta } from "../lib/email-ficticio.js";
import { ligarResponsavelAoUsuario } from "../lib/importar-base-alunos/importar.js";
import { criarRepositorioDrizzle } from "../lib/importar-base-alunos/repositorio-drizzle.js";
import { criptografarFoto, descriptografarFoto, verificarIntegridade, criptografarEmail, descriptografarEmail as descriptografarEmailLib } from "../lib/crypto.js";

const router = Router();

// Quem edita o próprio e-mail sem `usuarios:manage` pode sondar, pelo 409, se um e-mail já existe;
// limita por usuário (não por IP) e só conta troca de e-mail em acesso próprio.
const emailProprioRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => String(req.usuarioId ?? "anonimo"),
  skip: (req, res) => !(res.locals.acessoProprio && req.body && typeof req.body === "object" && "email" in req.body),
  message: { error: "Muitas tentativas de alterar o e-mail. Tente novamente em 1 hora." },
});
router.use(requireAuth);


function calcularIdade(dataNascimento: string): number {
  const hoje = new Date();
  const nasc = new Date(dataNascimento);
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

async function validarRegrasRoles(roleIds: string[], dataNascimento?: string | null): Promise<string | null> {
  if (roleIds.length === 0) return null;

  const roleEstudante = await db
    .select({ id: rolesTable.id })
    .from(rolesTable)
    .where(eq(rolesTable.nome, "estudante"))
    .limit(1);

  if (roleEstudante.length === 0) return null;

  const temEstudante = roleIds.includes(roleEstudante[0].id);
  if (!temEstudante) return null;

  if (!dataNascimento) {
    return "Data de nascimento obrigatória para atribuir o perfil 'estudante'.";
  }

  const idade = calcularIdade(dataNascimento);
  if (idade < 18 && roleIds.length > 1) {
    return "Usuários menores de 18 anos com perfil 'estudante' não podem ter outros perfis combinados.";
  }

  return null;
}

const MSG_EMAIL_FICTICIO = "Informe um e-mail real";
const MSG_FOTO_MENOR = "Estudantes menores de 18 anos não podem alterar a foto.";

/**
 * Estudante ligado ao usuário (ativo), usado na regra de foto do menor. Com `escolaId`, só o da escola:
 * um registro de outra escola conta como "sem estudante ligado".
 */
async function buscarEstudanteLigado(usuarioId: string, escolaId: string | null | undefined) {
  const [est] = await db
    .select({ id: estudantesTable.id, dataNascimento: estudantesTable.dataNascimento })
    .from(estudantesTable)
    .where(and(
      eq(estudantesTable.usuarioId, usuarioId), isNull(estudantesTable.deletadoEm),
      escolaId ? eq(estudantesTable.escolaId, escolaId) : undefined,
    ));
  return est ?? null;
}

class GravacaoFotoAbortada extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const createUsuarioSchema = z.object({
  email: z.string().email(),
  nome: z.string().min(1).optional(),
  dataNascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  roleIds: z.array(z.string().uuid()).optional().default([]),
  disciplinaOfertaIds: z.array(z.string().uuid()).optional().default([]),
  cursoIds: z.array(z.string().uuid()).optional().default([]),
  responsavelIds: z.array(z.string().uuid()).optional().default([]),
});

// GET /api/usuarios/responsaveis?q= — lista usuários com role pai_responsavel (para vincular ao estudante)
router.get("/responsaveis", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q ?? "").trim();

    // Busca IDs dos usuários que têm role pai_responsavel
    const [rolePai] = await db
      .select({ id: rolesTable.id })
      .from(rolesTable)
      .where(eq(rolesTable.nome, "pai_responsavel"));

    if (!rolePai) return res.json([]);

    const paiIds = await db
      .select({ usuarioId: usuariosRolesTable.usuarioId })
      .from(usuariosRolesTable)
      .where(eq(usuariosRolesTable.roleId, rolePai.id));

    if (paiIds.length === 0) return res.json([]);

    const ids = paiIds.map((r) => r.usuarioId);

    const permissoesChamadorResp = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdminResp = permissoesChamadorResp.includes("admin-escolas:manage");
    const escolaFilterResp = isSuperAdminResp
      ? undefined
      : req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : null;
    if (escolaFilterResp === null) return res.status(403).json({ error: "Usuário sem escola vinculada." });

    const rows = await db
      .select({ id: usuariosTable.id, nome: usuariosTable.nome, codigoAcesso: usuariosTable.codigoAcesso, emailEncrypted: usuariosTable.emailEncrypted })
      .from(usuariosTable)
      .where(and(inArray(usuariosTable.id, ids), isNull(usuariosTable.deletadoEm), escolaFilterResp));

    const resultado = rows
      .map((u) => ({ id: u.id, nome: u.nome, codigoAcesso: u.codigoAcesso, ...emailParaResposta(descriptografarEmailLib(String(u.emailEncrypted))) }))
      .filter((u) => !q || u.nome?.toLowerCase().includes(q.toLowerCase()) || u.codigoAcesso.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? ""));

    res.json(resultado);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar responsáveis" });
  }
});

const inteiroQuery = (nome: string, max?: number) => {
  const msg = max
    ? `O parâmetro '${nome}' deve ser um número inteiro entre 1 e ${max}.`
    : `O parâmetro '${nome}' deve ser um número inteiro maior ou igual a 1.`;
  const base = z.coerce.number({ invalid_type_error: msg }).int({ message: msg }).min(1, { message: msg });
  return max ? base.max(max, { message: msg }) : base;
};

const listarUsuariosQuerySchema = z.object({
  busca: z
    .string({ invalid_type_error: "O parâmetro 'busca' deve ser um texto." })
    .max(100, { message: "O parâmetro 'busca' deve ter no máximo 100 caracteres." })
    .optional(),
  pagina: inteiroQuery("pagina").default(1),
  porPagina: inteiroQuery("porPagina", 100).default(20),
  emailPendente: z
    .enum(["true", "false"], {
      errorMap: () => ({ message: "O parâmetro 'emailPendente' deve ser 'true' ou 'false'." }),
    })
    .optional(),
});

// GET /api/usuarios?busca=&pagina=&porPagina=&emailPendente= — lista paginada de usuários ativos com seus vínculos
router.get("/", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const permissoesChamador = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdmin = permissoesChamador.includes("admin-escolas:manage");

    if (!isSuperAdmin && !req.escolaId) {
      return res.status(403).json({ error: "Usuário sem escola vinculada. Contate o administrador." });
    }

    const parsed = listarUsuariosQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." });
    }
    const { busca, pagina, porPagina, emailPendente } = parsed.data;

    // Busca em qualquer parte do nome, sem diferenciar maiúsculas/minúsculas nem acentos.
    // O padrão vai como parâmetro da consulta (nunca interpolado no SQL).
    const padrao = padraoBuscaNome(busca);
    const filtroBusca = padrao
      ? sql`unaccent(lower(${usuariosTable.nome})) LIKE unaccent(lower(${padrao}))`
      : undefined;

    const whereEscopo = and(
      isNull(usuariosTable.deletadoEm),
      isSuperAdmin ? isNotNull(usuariosTable.escolaId) : eq(usuariosTable.escolaId, req.escolaId!),
      filtroBusca,
    );

    // Só e-mail pendente: o e-mail é criptografado no banco, então os pendentes do escopo
    // são identificados decriptando-os aqui; a paginação segue sobre esses ids.
    let whereClause = whereEscopo;
    if (emailPendente === "true") {
      const escopo = await db
        .select({ id: usuariosTable.id, emailEncrypted: usuariosTable.emailEncrypted })
        .from(usuariosTable)
        .where(whereEscopo);
      const idsPendentes = escopo
        .filter((u) => {
          try { return ehEmailFicticio(descriptografarEmailLib(u.emailEncrypted)); } catch { return false; }
        })
        .map((u) => u.id);
      if (idsPendentes.length === 0) {
        return res.json({ itens: [], total: 0, pagina, porPagina });
      }
      whereClause = and(whereEscopo, inArray(usuariosTable.id, idsPendentes));
    }

    const [[{ total } = { total: 0 }], usuarios] = await Promise.all([
      db.select({ total: count() }).from(usuariosTable).where(whereClause),
      db
        .select()
        .from(usuariosTable)
        .where(whereClause)
        .orderBy(sql`${usuariosTable.nome} ASC NULLS LAST`, asc(usuariosTable.id))
        .limit(porPagina)
        .offset((pagina - 1) * porPagina),
    ]);

    if (usuarios.length === 0) {
      return res.json({ itens: [], total: Number(total), pagina, porPagina });
    }

    // Enriquecimento em lote: no máximo 4 consultas para a página inteira.
    const ids = usuarios.map((u) => u.id);
    const idsSemFoto = usuarios.filter((u) => !u.fotoId).map((u) => u.id);

    const [rolesRows, disciplinasRows, cursosRows, fotosEstudanteRows] = await Promise.all([
      db
        .select({ usuarioId: usuariosRolesTable.usuarioId, id: rolesTable.id, nome: rolesTable.nome })
        .from(usuariosRolesTable)
        .innerJoin(rolesTable, eq(usuariosRolesTable.roleId, rolesTable.id))
        .where(inArray(usuariosRolesTable.usuarioId, ids)),
      db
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
        .innerJoin(disciplinaOfertasTable, eq(usuarioDisciplinasTable.disciplinaOfertaId, disciplinaOfertasTable.id))
        .innerJoin(disciplinasTable, eq(disciplinaOfertasTable.disciplinaId, disciplinasTable.id))
        .innerJoin(cursosTable, eq(disciplinaOfertasTable.cursoId, cursosTable.id))
        .innerJoin(turnosTable, eq(disciplinaOfertasTable.turnoId, turnosTable.id))
        .where(inArray(usuarioDisciplinasTable.usuarioId, ids)),
      db
        .select({ usuarioId: coordenadorCursosTable.usuarioId, id: cursosTable.id, nome: cursosTable.nome })
        .from(coordenadorCursosTable)
        .innerJoin(cursosTable, eq(coordenadorCursosTable.cursoId, cursosTable.id))
        .where(inArray(coordenadorCursosTable.usuarioId, ids)),
      // Fallback: foto do estudante vinculado, só para quem não tem foto própria
      idsSemFoto.length === 0
        ? Promise.resolve([] as { usuarioId: string | null; fotoId: string | null }[])
        : db
            .select({ usuarioId: estudantesTable.usuarioId, fotoId: estudantesTable.fotoId })
            .from(estudantesTable)
            .where(and(inArray(estudantesTable.usuarioId, idsSemFoto), isNull(estudantesTable.deletadoEm))),
    ]);

    const agrupar = <T extends { usuarioId: string | null }>(linhas: T[]) => {
      const mapa = new Map<string, Omit<T, "usuarioId">[]>();
      for (const { usuarioId, ...resto } of linhas) {
        if (!usuarioId) continue;
        const lista = mapa.get(usuarioId);
        if (lista) lista.push(resto);
        else mapa.set(usuarioId, [resto]);
      }
      return mapa;
    };
    const rolesPorUsuario = agrupar(rolesRows);
    const disciplinasPorUsuario = agrupar(disciplinasRows);
    const cursosPorUsuario = agrupar(cursosRows);
    const fotoEstudantePorUsuario = new Map<string, string>();
    for (const { usuarioId, fotoId } of fotosEstudanteRows) {
      if (usuarioId && fotoId && !fotoEstudantePorUsuario.has(usuarioId)) fotoEstudantePorUsuario.set(usuarioId, fotoId);
    }

    const itens = usuarios.map((u) => {
      const estudanteFotoId = u.fotoId ? null : (fotoEstudantePorUsuario.get(u.id) ?? null);
      const fotoUrl = u.fotoId
        ? `/api/fotos/${u.fotoId}`
        : (estudanteFotoId
            ? `/api/fotos/${estudanteFotoId}`
            : ((u.fotoStorageKey && u.fotoDados) ? `/api/usuarios/${u.id}/foto` : null));

      return {
        id:                u.id,
        nome:              u.nome,
        dataNascimento:    u.dataNascimento ?? null,
        ...emailParaResposta(descriptografarEmailLib(u.emailEncrypted)),
        codigoAcesso:      u.codigoAcesso,
        primeiroAcesso:    u.primeiroAcesso,
        fotoUrl,
        bloqueadoAte:      u.bloqueadoAte,
        ultimoLoginEm:     u.ultimoLoginEm,
        criadoEm:          u.criadoEm,
        roles:             rolesPorUsuario.get(u.id) ?? [],
        disciplinas:       disciplinasPorUsuario.get(u.id) ?? [],
        cursosCoordenados: cursosPorUsuario.get(u.id) ?? [],
      };
    });

    res.json({ itens, total: Number(total), pagina, porPagina });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar usuários" });
  }
});

// GET /api/usuarios/:id
router.get("/:id", permitirManageOuProprio("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const permissoesId = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdminId = permissoesId.includes("admin-escolas:manage");
    const tenantFilterId = isSuperAdminId ? undefined : req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : null;
    if (tenantFilterId === null) return res.status(403).json({ error: "Usuário sem escola vinculada." });
    const [u] = await db.select().from(usuariosTable).where(and(eq(usuariosTable.id, String(req.params.id)), tenantFilterId));
    if (!u || u.deletadoEm) return res.status(404).json({ error: "Usuário não encontrado" });

    const roles = await db
      .select({ id: rolesTable.id, nome: rolesTable.nome })
      .from(usuariosRolesTable)
      .innerJoin(rolesTable, eq(usuariosRolesTable.roleId, rolesTable.id))
      .where(eq(usuariosRolesTable.usuarioId, u.id));

    // Permissões do ALVO na escola do alvo (não na de quem consulta): o super admin pode estar sem
    // escola ou em outra. Quem consulta o próprio cadastro vê as da escola do token. Alvo sem escola
    // de origem cai na escola do token.
    const escolaDasPermissoes = u.id === req.usuarioId ? req.escolaId : (u.escolaId ?? req.escolaId);
    const permissoes = (await permissoesEfetivas(u.id, escolaDasPermissoes)).map((chave) => {
      const [recurso, acao] = chave.split(":");
      return { recurso, acao };
    });

    // Estudante ligado (da escola): fallback da foto e regra "estudante menor não troca a própria foto"
    const [est] = await db
      .select({ fotoId: estudantesTable.fotoId, dataNascimento: estudantesTable.dataNascimento })
      .from(estudantesTable)
      .where(and(
        eq(estudantesTable.usuarioId, u.id), isNull(estudantesTable.deletadoEm),
        req.escolaId ? eq(estudantesTable.escolaId, req.escolaId) : undefined,
      ));
    const estudanteFotoIdSingle = u.fotoId ? null : (est?.fotoId ?? null);
    const podeAlterarFoto = !ehEstudanteMenor({
      roles: roles.map((r) => r.nome.trim()), estudante: est,
    });

    const fotoUrlSingle = u.fotoId
      ? `/api/fotos/${u.fotoId}`
      : (estudanteFotoIdSingle
          ? `/api/fotos/${estudanteFotoIdSingle}`
          : ((u.fotoStorageKey && u.fotoDados) ? `/api/usuarios/${u.id}/foto` : null));

    res.json({
      id: u.id, nome: u.nome,
      dataNascimento: u.dataNascimento ?? null,
      ...emailParaResposta(descriptografarEmailLib(u.emailEncrypted)),
      fotoUrl: fotoUrlSingle,
      codigoAcesso: u.codigoAcesso, primeiroAcesso: u.primeiroAcesso,
      bloqueadoAte: u.bloqueadoAte, ultimoLoginEm: u.ultimoLoginEm, criadoEm: u.criadoEm,
      roles,
      permissions: permissoes.map((p) => `${p.recurso}:${p.acao}`),
      podeAlterarFoto,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar usuário" });
  }
});

// POST /api/usuarios — criar usuário com senha temporária
router.post("/", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const { email, nome, dataNascimento, roleIds, disciplinaOfertaIds, cursoIds, responsavelIds } = createUsuarioSchema.parse(req.body);
    if (ehEmailFicticio(email)) return res.status(400).json({ error: MSG_EMAIL_FICTICIO });

    const erroRegra = await validarRegrasRoles(roleIds, dataNascimento);
    if (erroRegra) return res.status(422).json({ error: erroRegra });

    // Gerar credenciais temporárias
    const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const codigoAcesso = Array.from({ length: 8 }, () => charset[Math.floor(Math.random() * charset.length)]).join("");
    const senhaGerada = randomBytes(8).toString("base64url").slice(0, 10);
    const senhaHash = await bcrypt.hash(senhaGerada, 12);

    const [u] = await db.insert(usuariosTable).values({
      nome: nome || null,
      dataNascimento: dataNascimento ?? null,
      emailEncrypted: criptografarEmail(email),
      emailHash: createHash("sha256").update(email.toLowerCase()).digest("hex"),
      codigoAcesso,
      senhaHash,
      primeiroAcesso: true,
      ...(req.escolaId ? { escolaId: req.escolaId } : {}),
    }).returning();

    // Responsável-contato (importado do Banco Geral) com o mesmo e-mail vira este usuário
    if (req.escolaId) {
      try {
        await ligarResponsavelAoUsuario(criarRepositorioDrizzle(req.escolaId), u.emailHash, u.id);
      } catch (err) {
        console.warn("[usuarios] falha ao ligar responsável-contato ao usuário:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
      }
    }

    // Vincular roles
    if (roleIds.length > 0) {
      await db.insert(usuariosRolesTable).values(
        roleIds.map((roleId) => ({ usuarioId: u.id, roleId, concedidoPor: req.usuarioId, escolaId: u.escolaId }))
      );
    }

    // Vincular disciplina-ofertas
    if (disciplinaOfertaIds.length > 0) {
      await db.insert(usuarioDisciplinasTable).values(
        disciplinaOfertaIds.map((disciplinaOfertaId) => ({ usuarioId: u.id, disciplinaOfertaId, escolaId: u.escolaId }))
      ).onConflictDoNothing();
    }

    // Vincular cursos coordenados
    if (cursoIds.length > 0) {
      await db.insert(coordenadorCursosTable).values(
        cursoIds.map((cursoId) => ({ usuarioId: u.id, cursoId, escolaId: u.escolaId }))
      ).onConflictDoNothing();
    }

    // Vincular responsáveis ao estudante (somente quando role estudante está presente)
    if (responsavelIds.length > 0 && roleIds.length > 0) {
      const [roleEstudante] = await db.select({ id: rolesTable.id }).from(rolesTable).where(eq(rolesTable.nome, "estudante"));
      const temEstudanteRole = roleEstudante && roleIds.includes(roleEstudante.id);
      if (temEstudanteRole) {
        // Localizar o registro em estudantes criado pelo sistema (via usuarioId)
        const [estudante] = await db.select({ id: estudantesTable.id }).from(estudantesTable)
          .where(and(eq(estudantesTable.usuarioId, u.id), isNull(estudantesTable.deletadoEm)));
        if (estudante) {
          await db.insert(responsaveisEstudantesTable).values(
            responsavelIds.map((responsavelId) => ({
              usuarioId: responsavelId,
              estudanteId: estudante.id,
              criadoPorId: req.usuarioId,
            }))
          ).onConflictDoNothing();
        }
      }
    }

    await registrarAuditoria({
      tabela: "usuarios", operacao: "INSERT", registroId: u.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/usuarios", metodoHttp: "POST", statusHttp: 201,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.status(201).json({
      usuario: {
        id: u.id,
        nome: u.nome,
        email,
        emailPendente: false,
        codigoAcesso,
        primeiroAcesso: true,
        roles: [],
        disciplinas: [],
      },
      senhaGerada,
    });

    // Enviar e-mail com credenciais — não bloqueia nem falha a criação
    enviarEmailBoasVindas(email, codigoAcesso, senhaGerada, nome).catch((err) => {
      console.error("[usuarios] falha ao enviar e-mail de boas-vindas:", err);
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("23505") || msg.includes("email_hash") || msg.includes("unique")) {
      return res.status(400).json({ error: "O e-mail informado já está cadastrado para outro usuário." });
    }
    res.status(400).json({ error: msg || "Dados inválidos" });
  }
});

// GET /api/usuarios/:id/foto — servir foto (nova tabela ou fallback inline)
router.get("/:id/foto", async (req: Request, res: Response) => {
  try {
    const [u] = await db
      .select({
        fotoId: usuariosTable.fotoId,
        fotoDados: usuariosTable.fotoDados,
        fotoIv: usuariosTable.fotoIv,
        fotoMimeType: usuariosTable.fotoMimeType,
        fotoHashIntegridade: usuariosTable.fotoHashIntegridade,
      })
      .from(usuariosTable)
      .where(eq(usuariosTable.id, String(req.params.id)));

    if (!u) return res.status(404).end();

    if (u.fotoId) return res.redirect(302, `/api/fotos/${u.fotoId}`);

    if (!u.fotoDados || !u.fotoIv) return res.status(404).end();

    const dadosBrutos = descriptografarFoto(u.fotoDados, u.fotoIv);

    if (u.fotoHashIntegridade && !verificarIntegridade(dadosBrutos, u.fotoHashIntegridade)) {
      return res.status(500).json({ error: "Erro de integridade da foto" });
    }

    res.set("Content-Type", u.fotoMimeType ?? "image/jpeg");
    res.set("Cache-Control", "private, max-age=3600");
    res.send(dadosBrutos);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao servir foto" });
  }
});

// PUT /api/usuarios/:id/foto — upload ou atualização de foto de perfil
// Quem tem `usuarios:manage` troca a foto de qualquer usuário; os demais só a própria, exceto estudante menor de 18.
router.put("/:id/foto", permitirManageOuProprio("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const usuarioId = String(req.params.id);

    // Acesso próprio: bloqueia estudante menor antes de qualquer gravação
    let estudanteLigadoId: string | null = null;
    if (res.locals.acessoProprio) {
      const [proprio] = await db
        .select({ id: usuariosTable.id })
        .from(usuariosTable)
        .where(and(eq(usuariosTable.id, usuarioId), isNull(usuariosTable.deletadoEm), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined));
      if (!proprio) return res.status(404).json({ error: "Usuário não encontrado" });
      const roles = await buscarRoles(usuarioId);
      const estudante = await buscarEstudanteLigado(usuarioId, req.escolaId);
      // Idade só pela data do estudante ligado: a do usuário é editável por ele mesmo
      if (ehEstudanteMenor({ roles, estudante })) {
        return res.status(403).json({ error: MSG_FOTO_MENOR });
      }
      estudanteLigadoId = estudante?.id ?? null;
    }

    const { fotoBase64 } = z.object({ fotoBase64: z.string().min(1) }).parse(req.body);
    if (fotoBase64.length > 5_000_000) return res.status(413).json({ error: "Foto muito grande. Máximo: ~3.7MB" });

    const foto = criptografarFoto(fotoBase64);

    // Foto do usuário e, no caso do estudante maior, a do estudante ligado: tudo ou nada
    const gravado = await db.transaction(async (tx) => {
      const [fotoRow] = await tx.insert(fotosTable).values({
        entidadeTipo: "usuario", entidadeId: usuarioId,
        mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes,
        iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados,
      }).onConflictDoUpdate({
        target: [fotosTable.entidadeTipo, fotosTable.entidadeId],
        set: { mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes, iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados, atualizadoEm: new Date() },
      }).returning({ id: fotosTable.id });

      const [u] = await tx
        .update(usuariosTable)
        .set({ fotoId: fotoRow.id, atualizadoEm: new Date() })
        .where(and(eq(usuariosTable.id, usuarioId), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined))
        .returning({ id: usuariosTable.id });
      if (!u) throw new GravacaoFotoAbortada(404, "Usuário não encontrado");

      // Estudante maior trocando a própria foto: a do estudante ligado acompanha (carômetro, carteira)
      let estudanteId: string | null = null;
      if (estudanteLigadoId) {
        const est = await gravarFotoEstudante(estudanteLigadoId, foto, req.escolaId, tx);
        if (!est) throw new GravacaoFotoAbortada(409, "Estudante vinculado não encontrado. Tente novamente.");
        estudanteId = est.estudante.id;
      }
      return { usuarioId: u.id, fotoId: fotoRow.id, estudanteId };
    });

    const duracaoMs = req.startTime ? Date.now() - req.startTime : undefined;
    await registrarAuditoria({
      tabela: "usuarios", operacao: "UPDATE", registroId: gravado.usuarioId,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: `PUT /api/usuarios/${usuarioId}/foto`, metodoHttp: "PUT", statusHttp: 200, duracaoMs,
    });
    if (gravado.estudanteId) {
      await registrarAuditoria({
        tabela: "estudantes", operacao: "UPDATE", registroId: gravado.estudanteId,
        usuarioId: req.usuarioId, ipOrigem: req.ip,
        endpoint: `PUT /api/usuarios/${usuarioId}/foto`, metodoHttp: "PUT", statusHttp: 200, duracaoMs,
      });
    }

    res.json({ ok: true, fotoUrl: `/api/fotos/${gravado.fotoId}` });
  } catch (err) {
    if (err instanceof GravacaoFotoAbortada) return res.status(err.status).json({ error: err.message });
    res.status(400).json({ error: err instanceof Error ? err.message : "Erro ao salvar foto" });
  }
});

// PUT /api/usuarios/:id — atualizar dados do usuário
router.put("/:id", permitirManageOuProprio("usuarios:manage"), emailProprioRateLimit, async (req: Request, res: Response) => {
  try {
    // Quem não administra usuários só altera o próprio e-mail e a própria data de nascimento (Meu Perfil).
    if (res.locals.acessoProprio) {
      const permitidos = ["email", "dataNascimento"];
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((k) => !permitidos.includes(k))) {
        return res.status(403).json({ error: "Você só pode alterar seu e-mail e sua data de nascimento." });
      }
    }
    if (process.env.NODE_ENV !== "production") {
      console.log("[PUT /api/usuarios/:id] body:", JSON.stringify(req.body));
    }
    const { nome, email, dataNascimento, primeiroAcesso } = z.object({
      nome:           z.string().min(2).optional(),
      email:          z.string().email("E-mail inválido").optional().or(z.literal("").transform(() => undefined)),
      dataNascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      primeiroAcesso: z.boolean().optional(),
    }).parse(req.body);
    if (ehEmailFicticio(email)) return res.status(400).json({ error: MSG_EMAIL_FICTICIO });

    const usuarioId = String(req.params.id);
    const setFields: Record<string, unknown> = { atualizadoEm: new Date() };
    if (nome !== undefined) setFields.nome = nome;
    if (dataNascimento !== undefined) setFields.dataNascimento = dataNascimento;
    if (primeiroAcesso !== undefined) setFields.primeiroAcesso = primeiroAcesso;

    if (email !== undefined) {
      const emailNormalizado = email.toLowerCase().trim();
      const novoHash = createHash("sha256").update(emailNormalizado).digest("hex");
      // Verificar unicidade: nenhum outro usuário pode ter o mesmo email
      const [conflito] = await db
        .select({ id: usuariosTable.id })
        .from(usuariosTable)
        .where(and(eq(usuariosTable.emailHash, novoHash), ne(usuariosTable.id, usuarioId)));
      if (conflito) return res.status(409).json({ error: "Este e-mail já está cadastrado para outro usuário." });
      setFields.emailEncrypted = criptografarEmail(emailNormalizado);
      setFields.emailHash      = novoHash;
    }

    const permissoesPut = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdminPut = permissoesPut.includes("admin-escolas:manage");
    const tenantFilterPut = isSuperAdminPut ? undefined : req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : null;
    if (tenantFilterPut === null) return res.status(403).json({ error: "Usuário sem escola vinculada." });

    const [u] = await db
      .update(usuariosTable)
      .set(setFields)
      .where(and(eq(usuariosTable.id, usuarioId), tenantFilterPut))
      .returning();
    if (!u) return res.status(404).json({ error: "Usuário não encontrado" });

    // Sincronizar estudante_emails.tipo='proprio' para manter consistência com carômetro
    if (email !== undefined) {
      const emailNormalizado = email.toLowerCase().trim();
      const [estudante] = await db
        .select({ id: estudantesTable.id })
        .from(estudantesTable)
        .where(eq(estudantesTable.usuarioId, usuarioId));
      if (estudante) {
        await db.delete(estudanteEmailsTable)
          .where(and(eq(estudanteEmailsTable.estudanteId, estudante.id), eq(estudanteEmailsTable.tipo, "proprio")));
        await db.insert(estudanteEmailsTable)
          .values({ estudanteId: estudante.id, email: emailNormalizado, tipo: "proprio" });
      }
    }

    await registrarAuditoria({
      tabela: "usuarios", operacao: "UPDATE", registroId: u.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/usuarios/:id", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    const podeAlterarFoto = !ehEstudanteMenor({
      roles: await buscarRoles(u.id), estudante: await buscarEstudanteLigado(u.id, req.escolaId),
    });
    const emailDecryptado = descriptografarEmailLib(u.emailEncrypted);
    res.json({ id: u.id, nome: u.nome, ...emailParaResposta(emailDecryptado), dataNascimento: u.dataNascimento, primeiroAcesso: u.primeiroAcesso, podeAlterarFoto });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Dados inválidos";
    if (msg.includes("23505") || msg.includes("email_hash")) return res.status(409).json({ error: "Este e-mail já está cadastrado para outro usuário." });
    res.status(400).json({ error: msg });
  }
});

// PUT /api/usuarios/:id/roles — substituir roles do usuário
router.put("/:id/roles", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const { roleIds } = z.object({ roleIds: z.array(z.string().uuid()) }).parse(req.body);

    // Buscar dataNascimento do usuário para validar regra do estudante menor de 18
    const [usuario] = await db
      .select({ dataNascimento: usuariosTable.dataNascimento, escolaId: usuariosTable.escolaId })
      .from(usuariosTable)
      .where(and(eq(usuariosTable.id, String(req.params.id)), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined));

    if (!usuario && req.escolaId) return res.status(404).json({ error: "Usuário não encontrado" });

    const erroRegra = await validarRegrasRoles(roleIds, usuario?.dataNascimento);
    if (erroRegra) return res.status(422).json({ error: erroRegra });

    await db.delete(usuariosRolesTable).where(eq(usuariosRolesTable.usuarioId, String(req.params.id)));
    if (roleIds.length > 0) {
      await db.insert(usuariosRolesTable).values(
        roleIds.map((roleId) => ({ usuarioId: String(req.params.id), roleId, concedidoPor: req.usuarioId, escolaId: usuario?.escolaId ?? req.escolaId ?? null }))
      );
    }
    // Roles e permissões valem já, sem esperar o cache de 60 s (ex.: role estudante → regra da foto)
    invalidarCachePermissoes(String(req.params.id));

    await registrarAuditoria({
      tabela: "usuarios_roles", operacao: "UPDATE", registroId: String(req.params.id),
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/usuarios/:id/roles", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ ok: true, total: roleIds.length });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// PUT /api/usuarios/:id/cursos — substituir cursos coordenados pelo usuário
router.put("/:id/cursos", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const { cursoIds } = z
      .object({ cursoIds: z.array(z.string().uuid()) })
      .parse(req.body);

    const usuarioId = String(req.params.id);

    // Usuário alvo (no tenant, quando há um) e a escola dele, que vai nos vínculos
    const [alvo] = await db.select({ id: usuariosTable.id, escolaId: usuariosTable.escolaId }).from(usuariosTable)
      .where(and(eq(usuariosTable.id, usuarioId), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined)).limit(1);
    if (!alvo) return res.status(404).json({ error: "Usuário não encontrado" });

    await db.delete(coordenadorCursosTable).where(eq(coordenadorCursosTable.usuarioId, usuarioId));

    if (cursoIds.length > 0) {
      await db.insert(coordenadorCursosTable).values(
        cursoIds.map((cursoId) => ({ usuarioId, cursoId, escolaId: alvo.escolaId }))
      );
    }

    await registrarAuditoria({
      tabela: "coordenador_cursos", operacao: "UPDATE", registroId: usuarioId,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/usuarios/:id/cursos", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ ok: true, total: cursoIds.length });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// PUT /api/usuarios/:id/disciplinas — substituir disciplinas (ofertas) do usuário
router.put("/:id/disciplinas", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const { disciplinaOfertaIds } = z
      .object({ disciplinaOfertaIds: z.array(z.string().uuid()) })
      .parse(req.body);

    const usuarioId = String(req.params.id);

    // Usuário alvo (no tenant, quando há um) e a escola dele, que vai nos vínculos
    const [alvo] = await db.select({ id: usuariosTable.id, escolaId: usuariosTable.escolaId }).from(usuariosTable)
      .where(and(eq(usuariosTable.id, usuarioId), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined)).limit(1);
    if (!alvo) return res.status(404).json({ error: "Usuário não encontrado" });

    await db.delete(usuarioDisciplinasTable).where(eq(usuarioDisciplinasTable.usuarioId, usuarioId));

    if (disciplinaOfertaIds.length > 0) {
      await db.insert(usuarioDisciplinasTable).values(
        disciplinaOfertaIds.map((disciplinaOfertaId) => ({ usuarioId, disciplinaOfertaId, escolaId: alvo.escolaId }))
      );
    }

    await registrarAuditoria({
      tabela: "usuario_disciplinas", operacao: "UPDATE", registroId: usuarioId,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/usuarios/:id/disciplinas", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ ok: true, total: disciplinaOfertaIds.length });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// POST /api/usuarios/:id/resetar-senha — gera nova senha temporária
router.post("/:id/resetar-senha", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const senhaGerada = randomBytes(8).toString("base64url").slice(0, 10);
    const senhaHash = await bcrypt.hash(senhaGerada, 12);

    const [u] = await db
      .update(usuariosTable)
      .set({ senhaHash, primeiroAcesso: true, atualizadoEm: new Date() })
      .where(and(eq(usuariosTable.id, String(req.params.id)), isNull(usuariosTable.deletadoEm), req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined))
      .returning();

    if (!u) return res.status(404).json({ error: "Usuário não encontrado" });

    const email = descriptografarEmailLib(u.emailEncrypted);

    await registrarAuditoria({
      tabela: "usuarios", operacao: "UPDATE", registroId: u.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: `POST /api/usuarios/${String(req.params.id)}/resetar-senha`, metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    // Usuário sem e-mail real: a senha é entregue pessoalmente; nada é enviado.
    const semEmail = ehEmailFicticio(email);
    res.json({ ok: true, senhaGerada, semEmail });
    if (semEmail) return;

    enviarEmailBoasVindas(email, u.codigoAcesso ?? "", senhaGerada, u.nome).catch((err) => {
      console.error("[usuarios] falha ao enviar e-mail de reset de senha:", err);
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao resetar senha" });
  }
});

// DELETE /api/usuarios/:id — soft delete
router.delete("/:id", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    // Não permitir auto-exclusão
    if (String(req.params.id) === req.usuarioId) {
      return res.status(400).json({ error: "Não é possível excluir o próprio usuário" });
    }
    const permissoesDel = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdminDel = permissoesDel.includes("admin-escolas:manage");
    const tenantFilterDel = isSuperAdminDel ? undefined : req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : null;
    if (tenantFilterDel === null) return res.status(403).json({ error: "Usuário sem escola vinculada." });
    const [u] = await db
      .update(usuariosTable)
      .set({ deletadoEm: new Date() })
      .where(and(eq(usuariosTable.id, String(req.params.id)), tenantFilterDel))
      .returning();
    if (!u) return res.status(404).json({ error: "Usuário não encontrado" });
    await registrarAuditoria({
      tabela: "usuarios", operacao: "DELETE", registroId: u.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "DELETE /api/usuarios/:id", metodoHttp: "DELETE", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao excluir usuário" });
  }
});

export default router;
