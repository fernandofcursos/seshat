/**
 * GET /api/usuarios — busca por nome e paginação.
 * A resposta é { itens, total, pagina, porPagina } e o enriquecimento (perfis, disciplinas,
 * cursos coordenados e foto do estudante) é feito em lote, só para os usuários da página.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const tabela = (nome: string, colunas: string[] = []) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);

/** Query que registra as chamadas de limit/offset/orderBy, além de resolver para `result`. */
function queryGravada(result: unknown[], registro: Record<string, unknown[]>) {
  const q = makeQuery(result) as Record<string, unknown>;
  for (const m of ["limit", "offset", "orderBy", "where"]) {
    q[m] = (...args: unknown[]) => { registro[m] = args; return q; };
  }
  return q;
}

const mockDb = {
  select: vi.fn(() => makeQuery([])),
  insert: vi.fn(() => makeQuery([])),
  update: vi.fn(() => makeQuery([])),
  delete: vi.fn(() => makeQuery([])),
};

const sqlMock = vi.fn((..._args: unknown[]) => "sql");
const inArrayMock = vi.fn((..._args: unknown[]) => "inArray");

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "nome", "escolaId", "deletadoEm", "dataNascimento", "fotoId"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("roles_permissoes_escola", ["escolaId", "roleId", "permissaoId", "efeito"]),
  estudantesTable: tabela("estudantes", ["usuarioId", "fotoId", "deletadoEm"]),
  estudanteEmailsTable: tabela("estudante_emails"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"),
  eq: vi.fn(() => "eq"), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: vi.fn(() => "and"), ne: vi.fn(() => "ne"),
  inArray: (...args: unknown[]) => inArrayMock(...args),
  ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"),
  sql: (...args: unknown[]) => sqlMock(...args),
  count: vi.fn(() => "count"), asc: vi.fn((c) => c),
}));
vi.mock("@workspace/db/schema", () => ({
  usuarioDisciplinasTable: tabela("usuario_disciplinas", ["usuarioId", "disciplinaOfertaId"]),
  disciplinaOfertasTable: tabela("disciplina_ofertas", ["id", "disciplinaId", "cursoId", "turnoId"]),
  disciplinasTable: tabela("disciplinas", ["id", "nome"]),
  cursosTable: tabela("cursos", ["id", "nome"]),
  turnosTable: tabela("turnos", ["id", "nome"]),
  coordenadorCursosTable: tabela("coordenador_cursos", ["usuarioId", "cursoId"]),
  fotosTable: tabela("fotos"),
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn(() => Promise.resolve()) }));
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ ligarResponsavelAoUsuario: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));
vi.mock("../lib/crypto.js", () => ({
  criptografarFoto: vi.fn(), descriptografarFoto: vi.fn(), verificarIntegridade: vi.fn(),
  criptografarEmail: vi.fn(), descriptografarEmail: vi.fn((v: string) => `email:${v}`),
}));

const PERM = [{ recurso: "usuarios", acao: "manage" }];
const CRIADO = new Date("2026-01-01T00:00:00Z");

const usuario = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id, nome, dataNascimento: null, emailEncrypted: `enc-${id}`, codigoAcesso: `cod-${id}`,
  primeiroAcesso: false, fotoId: null, fotoStorageKey: null, fotoDados: null,
  bloqueadoAte: null, ultimoLoginEm: null, criadoEm: CRIADO, ...extra,
});

async function buildApp() {
  const { default: router } = await import("../routes/usuarios.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/usuarios", router);
  return app;
}

async function cookie() {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("admin-1", ["admin"], "escola-1")}`;
}

describe("GET /api/usuarios — busca e paginação", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery([]));
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("sem permissão → 403", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/usuarios").set("Cookie", await cookie());
    expect(res.status).toBe(403);
  });

  for (const qs of ["pagina=0", "pagina=abc", "pagina=1.5", "porPagina=0", "porPagina=101", "porPagina=x", "pagina=-3"]) {
    it(`parâmetro inválido (${qs}) → 400 com mensagem em português`, async () => {
      mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
      const res = await request(app).get(`/api/usuarios?${qs}`).set("Cookie", await cookie());
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/inválid|deve/i);
      expect(res.body.error).not.toMatch(/Expected|Invalid|Number must/);
    });
  }

  it("busca com mais de 100 caracteres → 400 com mensagem em português", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get(`/api/usuarios?busca=${"a".repeat(101)}`).set("Cookie", await cookie());
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("O parâmetro 'busca' deve ter no máximo 100 caracteres.");
  });

  it("busca com 100 caracteres é aceita", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 0 }]))
      .mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get(`/api/usuarios?busca=${"a".repeat(100)}`).set("Cookie", await cookie());
    expect(res.status).toBe(200);
  });

  it("responde no formato paginado, com limit/offset corretos e enriquecimento em lote", async () => {
    const regPagina: Record<string, unknown[]> = {};
    const u1 = usuario("u1", "Ana", { fotoId: "f-ana" });
    const u2 = usuario("u2", "Bruno");
    const u3 = usuario("u3", "Carla", { fotoStorageKey: "k", fotoDados: "d" });
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))                       // permissões
      .mockReturnValueOnce(makeQuery([{ total: 1100 }]))          // count
      .mockReturnValueOnce(queryGravada([u1, u2, u3], regPagina)) // página
      .mockReturnValueOnce(makeQuery([                            // perfis
        { usuarioId: "u1", id: "r1", nome: "professor" },
        { usuarioId: "u1", id: "r2", nome: "coordenador" },
        { usuarioId: "u2", id: "r3", nome: "estudante" },
      ]))
      .mockReturnValueOnce(makeQuery([                            // disciplinas
        { usuarioId: "u1", ofertaId: "o1", disciplinaId: "d1", disciplinaNome: "Redes", cursoId: "c1", cursoNome: "Informática", turnoId: "t1", turnoNome: "Manhã" },
      ]))
      .mockReturnValueOnce(makeQuery([{ usuarioId: "u1", id: "c1", nome: "Informática" }])) // cursos coordenados
      .mockReturnValueOnce(makeQuery([{ usuarioId: "u2", fotoId: "f-est-bruno" }]));       // fotos de estudante

    const res = await request(app).get("/api/usuarios?pagina=3&porPagina=20").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 1100, pagina: 3, porPagina: 20 });
    expect(regPagina.limit).toEqual([20]);
    expect(regPagina.offset).toEqual([40]);
    expect(mockDb.select).toHaveBeenCalledTimes(8);

    const [a, b, c] = res.body.itens;
    expect(a).toEqual({
      id: "u1", nome: "Ana", dataNascimento: null, email: "email:enc-u1", emailPendente: false, codigoAcesso: "cod-u1",
      primeiroAcesso: false, fotoUrl: "/api/fotos/f-ana", bloqueadoAte: null, ultimoLoginEm: null,
      criadoEm: CRIADO.toISOString(),
      roles: [{ id: "r1", nome: "professor" }, { id: "r2", nome: "coordenador" }],
      disciplinas: [{ ofertaId: "o1", disciplinaId: "d1", disciplinaNome: "Redes", cursoId: "c1", cursoNome: "Informática", turnoId: "t1", turnoNome: "Manhã" }],
      cursosCoordenados: [{ id: "c1", nome: "Informática" }],
    });
    expect(b).toMatchObject({ id: "u2", fotoUrl: "/api/fotos/f-est-bruno", roles: [{ id: "r3", nome: "estudante" }], disciplinas: [], cursosCoordenados: [] });
    expect(c).toMatchObject({ id: "u3", fotoUrl: "/api/usuarios/u3/foto", roles: [] });

    // Cada consulta de enriquecimento filtra pelos ids da página (a de foto, só os sem foto própria).
    const listas = inArrayMock.mock.calls.map((call) => call[1]);
    expect(listas).toEqual([["u1", "u2", "u3"], ["u1", "u2", "u3"], ["u1", "u2", "u3"], ["u2", "u3"]]);
  });

  it("defaults: pagina=1, porPagina=20; página vazia não faz consultas de enriquecimento", async () => {
    const regPagina: Record<string, unknown[]> = {};
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 0 }]))
      .mockReturnValueOnce(queryGravada([], regPagina));
    const res = await request(app).get("/api/usuarios").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 20 });
    expect(regPagina.limit).toEqual([20]);
    expect(regPagina.offset).toEqual([0]);
    expect(mockDb.select).toHaveBeenCalledTimes(4);
  });

  it("repassa a busca (aparada e escapada) como parâmetro do SQL, sem interpolar", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 0 }]))
      .mockReturnValueOnce(makeQuery([]));
    const res = await request(app)
      .get(`/api/usuarios?busca=${encodeURIComponent("  José 50%_a\\b  ")}`)
      .set("Cookie", await cookie());
    expect(res.status).toBe(200);
    const chamadaBusca = sqlMock.mock.calls.find((call) =>
      (call[0] as string[]).join("?").includes("unaccent(lower("));
    expect(chamadaBusca).toBeDefined();
    const [strings, ...valores] = chamadaBusca as [string[], ...unknown[]];
    expect(strings.join("?")).toMatch(/unaccent\(lower\(\?\)\) LIKE unaccent\(lower\(\?\)\)/);
    expect(valores).toContain("%José 50\\%\\_a\\\\b%");
  });

  it("busca vazia (só espaços) não aplica filtro", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 0 }]))
      .mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/usuarios?busca=%20%20").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(sqlMock.mock.calls.some((call) => (call[0] as string[]).join("?").includes("unaccent"))).toBe(false);
  });
});

describe("padraoBuscaNome", () => {
  it("escapa %, _ e \\ e envolve com %", async () => {
    const { padraoBuscaNome } = await import("../lib/usuarios-busca.js");
    expect(padraoBuscaNome("ana")).toBe("%ana%");
    expect(padraoBuscaNome("  ana  ")).toBe("%ana%");
    expect(padraoBuscaNome("50%")).toBe("%50\\%%");
    expect(padraoBuscaNome("a_b")).toBe("%a\\_b%");
    expect(padraoBuscaNome("c:\\x")).toBe("%c:\\\\x%");
  });
  it("vazio ou só espaços → null", async () => {
    const { padraoBuscaNome } = await import("../lib/usuarios-busca.js");
    expect(padraoBuscaNome("")).toBeNull();
    expect(padraoBuscaNome("   ")).toBeNull();
    expect(padraoBuscaNome(undefined)).toBeNull();
  });
});
