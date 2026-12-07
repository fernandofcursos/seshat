/**
 * Meu Perfil — foto do próprio perfil: todo usuário logado troca a PRÓPRIA foto (PUT /api/usuarios/:id/foto),
 * exceto estudantes menores de 18 anos. Quem tem `usuarios:manage` segue trocando a foto de qualquer pessoa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const tabela = (nome: string, colunas: string[] = []) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);

type Gravacao = { op: string; tabela: string; dados: Record<string, unknown> };
/** Gravações efetivadas ("no banco"). Dentro de `db.transaction` elas ficam pendentes até o fim do callback. */
const gravacoes: Gravacao[] = [];
let pendentes: Gravacao[] | null = null;
/** Query que registra o que foi passado em `.values()` e `.set()`; com um Error como resposta, rejeita. */
function queryGravando(op: "insert" | "update", t: { __nome?: string }, result: unknown[] | Error) {
  const q = makeQuery(result instanceof Error ? [] : result) as Record<string, unknown>;
  const registrar = (dados: Record<string, unknown>) => { (pendentes ?? gravacoes).push({ op, tabela: String(t?.__nome), dados }); return q; };
  q.values = registrar;
  q.set = registrar;
  if (result instanceof Error) q.then = (_ok: unknown, falha: (e: unknown) => void) => Promise.reject(result).then(undefined, falha);
  return q;
}
const respostasInsert: (unknown[] | Error)[] = [];
const respostasUpdate: (unknown[] | Error)[] = [];

const mockDb = {
  select: vi.fn(() => makeQuery([])),
  insert: vi.fn((t: { __nome?: string }) => queryGravando("insert", t, respostasInsert.shift() ?? [])),
  update: vi.fn((t: { __nome?: string }) => queryGravando("update", t, respostasUpdate.shift() ?? [])),
  delete: vi.fn(() => makeQuery([])),
  // Transação simulada: efetiva as gravações só se o callback terminar sem erro (senão, rollback)
  transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    pendentes = [];
    try {
      const r = await fn(mockDb);
      gravacoes.push(...pendentes);
      return r;
    } finally {
      pendentes = null;
    }
  }),
};
const eqMock = vi.fn((...args: unknown[]) => ({ eq: args }));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "nome", "escolaId", "deletadoEm", "dataNascimento", "fotoId", "emailEncrypted", "emailHash", "codigoAcesso"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("roles_permissoes_escola", ["escolaId", "roleId", "permissaoId", "efeito"]),
  estudantesTable: tabela("estudantes", ["id", "usuarioId", "fotoId", "deletadoEm", "dataNascimento", "escolaId"]),
  estudanteEmailsTable: tabela("estudante_emails"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"),
  eq: (...args: unknown[]) => eqMock(...args), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: vi.fn((...args: unknown[]) => ({ and: args })), ne: vi.fn(() => "ne"),
  inArray: vi.fn(() => "inArray"), ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"),
  sql: vi.fn(() => ({ sql: true })), count: vi.fn(() => "count"), asc: vi.fn((c) => c),
}));
vi.mock("@workspace/db/schema", () => ({
  usuarioDisciplinasTable: tabela("usuario_disciplinas", ["usuarioId", "disciplinaOfertaId"]),
  disciplinaOfertasTable: tabela("disciplina_ofertas", ["id", "disciplinaId", "cursoId", "turnoId"]),
  disciplinasTable: tabela("disciplinas", ["id", "nome"]),
  cursosTable: tabela("cursos", ["id", "nome"]),
  turnosTable: tabela("turnos", ["id", "nome"]),
  coordenadorCursosTable: tabela("coordenador_cursos", ["usuarioId", "cursoId"]),
  fotosTable: tabela("fotos", ["id", "entidadeTipo", "entidadeId"]),
}));
const auditoria = vi.fn();
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: (...a: unknown[]) => auditoria(...a) }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn(() => Promise.resolve()) }));
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ ligarResponsavelAoUsuario: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));

const FOTO_CRIPT = { dadosCriptografados: Buffer.from("x"), iv: "iv", hash: "h", mimeType: "image/jpeg", tamanhoBytes: 1 };
const criptografarFoto = vi.fn(() => FOTO_CRIPT);
vi.mock("../lib/crypto.js", () => ({
  criptografarFoto: (...a: unknown[]) => criptografarFoto(...(a as [])), descriptografarFoto: vi.fn(), verificarIntegridade: vi.fn(),
  criptografarEmail: vi.fn((v: string) => `enc:${v}`),
  descriptografarEmail: vi.fn((v: string) => String(v).replace(/^enc:/, "")),
}));

const PERM = [{ recurso: "usuarios", acao: "manage" }];
const MSG_MENOR = "Estudantes menores de 18 anos não podem alterar a foto.";
const FOTO = "data:image/jpeg;base64,/9j/AAAA";
const ADULTO = "1990-05-20";
const MENOR = `${new Date().getFullYear() - 10}-01-01`;

const usuario = (id: string, extra: Record<string, unknown> = {}) => ({
  id, nome: "Fulano", dataNascimento: null, emailEncrypted: `enc:${id}@real.com`, codigoAcesso: `cod-${id}`,
  primeiroAcesso: false, fotoId: null, fotoStorageKey: null, fotoDados: null,
  bloqueadoAte: null, ultimoLoginEm: null, criadoEm: new Date("2026-01-01T00:00:00Z"),
  escolaId: "escola-1", deletadoEm: null, ...extra,
});

async function buildApp() {
  const { default: router } = await import("../routes/usuarios.js");
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use(cookieParser());
  app.use("/api/usuarios", router);
  return app;
}

async function cookieDe(id: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken(id, ["professor"], "escola-1")}`;
}

let app: express.Express;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.resetModules();
  gravacoes.length = 0;
  pendentes = null;
  respostasInsert.length = 0;
  respostasUpdate.length = 0;
  mockDb.select.mockReset();
  mockDb.select.mockImplementation(() => makeQuery([]));
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
  app = await buildApp();
});

/**
 * Sequência de selects de quem troca a própria foto sem `usuarios:manage`:
 * permissões, cadastro do usuário, roles (buscarRoles), estudante ligado.
 */
function proprio(opts: { dataUsuario?: string | null; roles?: string[]; estudante?: { id: string; dataNascimento: string | null } | null }) {
  mockDb.select
    .mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])) // permissões (base + ajustes): sem manage
    .mockReturnValueOnce(makeQuery([{ id: "p1", dataNascimento: opts.dataUsuario ?? null }]))
    .mockReturnValueOnce(makeQuery((opts.roles ?? []).map((nome) => ({ nome }))))
    .mockReturnValueOnce(makeQuery(opts.estudante ? [opts.estudante] : []));
  // gravarFotoEstudante confere o estudante (na escola) antes de gravar
  if (opts.estudante) mockDb.select.mockReturnValueOnce(makeQuery([{ id: opts.estudante.id }]));
}

const enviar = async (id: string, como: string, fotoBase64 = FOTO) =>
  request(app).put(`/api/usuarios/${id}/foto`).set("Cookie", await cookieDe(como)).send({ fotoBase64 });

describe("PUT /api/usuarios/:id/foto — próprio usuário sem usuarios:manage", () => {
  it("usuário comum → 200, grava a foto do usuário e audita", async () => {
    proprio({ roles: ["professor"] });
    respostasInsert.push([{ id: "foto-u" }]);
    respostasUpdate.push([{ id: "p1" }]);
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, fotoUrl: "/api/fotos/foto-u" });
    expect(criptografarFoto).toHaveBeenCalledWith(FOTO);
    expect(gravacoes.map((g) => `${g.op}:${g.tabela}`)).toEqual(["insert:fotos", "update:usuarios"]);
    expect(gravacoes[0].dados).toMatchObject({ entidadeTipo: "usuario", entidadeId: "p1" });
    expect(gravacoes[1].dados).toMatchObject({ fotoId: "foto-u" });
    expect(auditoria).toHaveBeenCalledTimes(1);
  });

  it("estudante maior de idade → 200 e a foto do estudante ligado também é atualizada", async () => {
    proprio({ roles: ["estudante"], estudante: { id: "e1", dataNascimento: ADULTO } });
    respostasInsert.push([{ id: "foto-u" }], [{ id: "foto-e" }]);
    respostasUpdate.push([{ id: "p1" }], [{ id: "e1", usuarioId: "p1" }]);
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(200);
    expect(gravacoes.map((g) => `${g.op}:${g.tabela}`)).toEqual(["insert:fotos", "update:usuarios", "insert:fotos", "update:estudantes"]);
    expect(gravacoes[2].dados).toMatchObject({ entidadeTipo: "estudante", entidadeId: "e1" });
    expect(gravacoes[3].dados).toMatchObject({
      fotoId: "foto-e", fotoStorageKey: null, fotoIv: null, fotoMimeType: null,
      fotoTamanhoBytes: null, fotoHashIntegridade: null, fotoDados: null,
    });
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    // auditoria das duas entidades
    expect(auditoria).toHaveBeenCalledTimes(2);
    expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ tabela: "usuarios", registroId: "p1", endpoint: "PUT /api/usuarios/p1/foto" }));
    expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ tabela: "estudantes", registroId: "e1", endpoint: "PUT /api/usuarios/p1/foto" }));
  });

  it("busca do estudante ligado é filtrada pela escola", async () => {
    proprio({ roles: ["estudante"], estudante: { id: "e1", dataNascimento: ADULTO } });
    respostasInsert.push([{ id: "foto-u" }], [{ id: "foto-e" }]);
    respostasUpdate.push([{ id: "p1" }], [{ id: "e1", usuarioId: "p1" }]);
    await enviar("p1", "p1");
    expect(eqMock).toHaveBeenCalledWith("estudantes.usuarioId", "p1");
    expect(eqMock).toHaveBeenCalledWith("estudantes.escolaId", "escola-1");
  });

  it("estudante ligado só em outra escola (busca filtrada vem vazia) + role estudante → 403 sem gravar", async () => {
    proprio({ roles: ["estudante"], estudante: null });
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_MENOR });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("falha ao gravar a foto do estudante → erro e nada persistido (rollback), sem auditoria", async () => {
    proprio({ roles: ["estudante"], estudante: { id: "e1", dataNascimento: ADULTO } });
    respostasInsert.push([{ id: "foto-u" }], [{ id: "foto-e" }]);
    respostasUpdate.push([{ id: "p1" }], new Error("falha no banco"));
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(400);
    expect(gravacoes).toEqual([]);
    expect(auditoria).not.toHaveBeenCalled();
  });

  it("estudante ligado sumiu da escola entre a checagem e a gravação → 409 e nada persistido", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ id: "p1" }]))
      .mockReturnValueOnce(makeQuery([{ nome: "estudante" }]))
      .mockReturnValueOnce(makeQuery([{ id: "e1", dataNascimento: ADULTO }]))
      .mockReturnValueOnce(makeQuery([])); // conferência dentro da transação
    respostasInsert.push([{ id: "foto-u" }]);
    respostasUpdate.push([{ id: "p1" }]);
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(409);
    expect(gravacoes).toEqual([]);
    expect(auditoria).not.toHaveBeenCalled();
  });

  it("usuário não encontrado no update → 404 e a foto não fica gravada", async () => {
    proprio({ roles: ["professor"] });
    respostasInsert.push([{ id: "foto-u" }]);
    respostasUpdate.push([]);
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(404);
    expect(gravacoes).toEqual([]);
  });

  it("estudante menor → 403 com a mensagem e nenhuma gravação", async () => {
    proprio({ roles: ["estudante"], estudante: { id: "e1", dataNascimento: MENOR } });
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_MENOR });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(criptografarFoto).not.toHaveBeenCalled();
    expect(auditoria).not.toHaveBeenCalled();
  });

  it("estudante ligado sem data de nascimento (nem no usuário) → 403", async () => {
    proprio({ roles: [], estudante: { id: "e1", dataNascimento: null } });
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_MENOR });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("estudante ligado sem data mas usuário com data de adulto → 403 (a data do usuário não conta)", async () => {
    proprio({ roles: ["estudante"], dataUsuario: ADULTO, estudante: { id: "e1", dataNascimento: null } });
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_MENOR });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("estudante ligado cuja data é de adulto vale mesmo se a do usuário for de menor", async () => {
    proprio({ roles: ["estudante"], dataUsuario: MENOR, estudante: { id: "e1", dataNascimento: ADULTO } });
    respostasInsert.push([{ id: "foto-u" }], [{ id: "foto-e" }]);
    respostasUpdate.push([{ id: "p1" }], [{ id: "e1", usuarioId: "p1" }]);
    expect((await enviar("p1", "p1")).status).toBe(200);
  });

  it("role estudante sem registro de estudante → 403 mesmo com data de adulto no usuário", async () => {
    proprio({ roles: ["estudante"], dataUsuario: ADULTO, estudante: null });
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_MENOR });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("usuário que não é estudante em nenhum sentido não depende de data (sem data → 200)", async () => {
    proprio({ roles: ["professor"], dataUsuario: null, estudante: null });
    respostasInsert.push([{ id: "foto-u" }]);
    respostasUpdate.push([{ id: "p1" }]);
    expect((await enviar("p1", "p1")).status).toBe(200);
    expect(gravacoes.map((g) => `${g.op}:${g.tabela}`)).toEqual(["insert:fotos", "update:usuarios"]);
  });

  it("foto grande → 413 sem gravar", async () => {
    proprio({ roles: ["professor"] });
    const res = await enviar("p1", "p1", "a".repeat(5_000_001));
    expect(res.status).toBe(413);
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("cadastro próprio não encontrado na escola → 404 sem gravar", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([]));
    const res = await enviar("p1", "p1");
    expect(res.status).toBe(404);
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("id de outro usuário → 403 sem gravar", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await enviar("outro", "p1");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Permissão negada" });
    expect(mockDb.select).toHaveBeenCalledTimes(2);
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("sem login → 401", async () => {
    const res = await request(app).put("/api/usuarios/p1/foto").send({ fotoBase64: FOTO });
    expect(res.status).toBe(401);
    expect(mockDb.insert).not.toHaveBeenCalled();
  });
});

describe("PUT /api/usuarios/:id/foto — com usuarios:manage (comportamento inalterado)", () => {
  it("manager troca a foto de um estudante menor → 200, sem checar idade nem gravar no estudante", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    respostasInsert.push([{ id: "foto-u" }]);
    respostasUpdate.push([{ id: "menor-1" }]);
    const res = await enviar("menor-1", "admin-1");
    expect(res.status).toBe(200);
    expect(mockDb.select).toHaveBeenCalledTimes(2);
    expect(gravacoes.map((g) => `${g.op}:${g.tabela}`)).toEqual(["insert:fotos", "update:usuarios"]);
  });

  it("manager com foto grande → 413", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await enviar("u1", "admin-1", "a".repeat(5_000_001));
    expect(res.status).toBe(413);
    expect(mockDb.insert).not.toHaveBeenCalled();
  });
});

describe("GET /api/usuarios/:id — podeAlterarFoto", () => {
  /** Selects do GET: permissões, usuário, roles, permissões do alvo, estudante ligado. */
  const get = async (opts: { manage?: boolean; u: Record<string, unknown>; roles?: string[]; estudante?: Record<string, unknown> | null }, como = "p1") => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(opts.manage ? PERM : [])).mockReturnValueOnce(makeQuery([])) // base + ajustes do chamador
      .mockReturnValueOnce(makeQuery([opts.u]))
      .mockReturnValueOnce(makeQuery((opts.roles ?? []).map((nome, i) => ({ id: `r${i}`, nome }))))
      .mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])) // permissões do alvo (base + ajustes)
      .mockReturnValueOnce(makeQuery(opts.estudante ? [opts.estudante] : []));
    return request(app).get(`/api/usuarios/${String(opts.u.id)}`).set("Cookie", await cookieDe(como));
  };

  it("usuário comum → true", async () => {
    const res = await get({ u: usuario("p1"), roles: ["professor"] });
    expect(res.status).toBe(200);
    expect(res.body.podeAlterarFoto).toBe(true);
  });

  it("estudante menor (data do estudante ligado) → false", async () => {
    const res = await get({ u: usuario("p1", { dataNascimento: ADULTO }), roles: ["estudante"], estudante: { fotoId: null, dataNascimento: MENOR } });
    expect(res.body.podeAlterarFoto).toBe(false);
  });

  it("estudante maior → true", async () => {
    const res = await get({ u: usuario("p1"), roles: ["estudante"], estudante: { fotoId: null, dataNascimento: ADULTO } });
    expect(res.body.podeAlterarFoto).toBe(true);
  });

  it("role estudante sem estudante ligado → false, mesmo com data de adulto no usuário", async () => {
    const res = await get({ u: usuario("p1", { dataNascimento: ADULTO }), roles: ["estudante"] });
    expect(res.body.podeAlterarFoto).toBe(false);
  });

  it("estudante ligado sem data e usuário adulto → false", async () => {
    const res = await get({ u: usuario("p1", { dataNascimento: ADULTO }), roles: [], estudante: { fotoId: null, dataNascimento: null } });
    expect(res.body.podeAlterarFoto).toBe(false);
  });

  it("estudante com foto própria no usuário continua com fotoUrl do usuário e o cálculo certo", async () => {
    const res = await get({ u: usuario("p1", { fotoId: "fu" }), roles: ["estudante"], estudante: { fotoId: "fe", dataNascimento: MENOR } });
    expect(res.body.fotoUrl).toBe("/api/fotos/fu");
    expect(res.body.podeAlterarFoto).toBe(false);
  });

  it("manager vendo um estudante menor → false (o próprio não poderia trocar)", async () => {
    const res = await get({ manage: true, u: usuario("m1"), roles: ["estudante"], estudante: { fotoId: null, dataNascimento: MENOR } }, "admin-1");
    expect(res.status).toBe(200);
    expect(res.body.podeAlterarFoto).toBe(false);
  });
});

describe("PUT /api/usuarios/:id — resposta traz podeAlterarFoto", () => {
  it("próprio usuário comum → true", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])); // permissões (base + ajustes)
    respostasUpdate.push([usuario("p1", { dataNascimento: ADULTO })]);
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ dataNascimento: ADULTO });
    expect(res.status).toBe(200);
    expect(res.body.podeAlterarFoto).toBe(true);
  });

  it("estudante menor → false", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])) // permissões (base + ajustes)
      .mockReturnValueOnce(makeQuery([{ nome: "estudante" }])) // buscarRoles
      .mockReturnValueOnce(makeQuery([{ dataNascimento: MENOR }])); // estudante ligado
    respostasUpdate.push([usuario("p1", { dataNascimento: ADULTO })]);
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ dataNascimento: ADULTO });
    expect(res.status).toBe(200);
    expect(res.body.podeAlterarFoto).toBe(false);
  });
});

describe("PUT /api/usuarios/:id/roles — invalida o cache de roles do usuário", () => {
  const ROLE = "11111111-1111-4111-8111-111111111111";

  it("depois de trocar os roles, buscarRoles consulta o banco de novo (role estudante vale na hora)", async () => {
    const { buscarRoles } = await import("../lib/permissions.js");
    mockDb.select.mockReturnValueOnce(makeQuery([{ nome: "professor" }]));
    expect(await buscarRoles("alvo")).toEqual(["professor"]);
    expect(await buscarRoles("alvo")).toEqual(["professor"]); // em cache

    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([])) // permissões do gestor
      .mockReturnValueOnce(makeQuery([{ dataNascimento: MENOR, escolaId: "escola-1" }])) // usuário alvo
      .mockReturnValueOnce(makeQuery([{ id: ROLE }])); // role estudante (validarRegrasRoles)
    const res = await request(app).put("/api/usuarios/alvo/roles").set("Cookie", await cookieDe("admin-1")).send({ roleIds: [ROLE] });
    expect(res.status).toBe(200);

    mockDb.select.mockReturnValueOnce(makeQuery([{ nome: "estudante" }]));
    expect(await buscarRoles("alvo")).toEqual(["estudante"]);
  });

  it("sem a troca, o cache segue valendo", async () => {
    const { buscarRoles } = await import("../lib/permissions.js");
    mockDb.select.mockReturnValueOnce(makeQuery([{ nome: "professor" }]));
    await buscarRoles("alvo");
    mockDb.select.mockReturnValueOnce(makeQuery([{ nome: "estudante" }]));
    expect(await buscarRoles("alvo")).toEqual(["professor"]);
  });
});
