/**
 * Listagens usadas pelos filtros do carômetro (turnos, cursos, turmas, disciplinas):
 * GET "/" aceita <r>:manage ou carometro:view; demais rotas continuam só <r>:manage.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const mockDb = {
  select: vi.fn(() => makeQuery()),
  insert: vi.fn(() => makeQuery()),
  update: vi.fn(() => makeQuery()),
  delete: vi.fn(() => makeQuery()),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  turnosTable:           { id: "id", nome: "nome" },
  cursosTable:           { id: "id", nome: "nome", deletadoEm: "deletadoEm" },
  turmasTable:           { id: "id", sigla: "sigla", cursoId: "cursoId", escolaId: "escolaId", deletadoEm: "deletadoEm" },
  turmaTurnosTable:      { turmaId: "turmaId", turnoId: "turnoId" },
  disciplinasTable:      { id: "id", nome: "nome" },
  disciplinaOfertasTable: { disciplinaId: "disciplinaId", cursoId: "cursoId", turnoId: "turnoId" },
  usuariosRolesTable:    { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable:  { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable:       { id: "id", recurso: "recurso", acao: "acao" },
  isNull:  vi.fn(() => "isNull"),
  eq:      vi.fn(() => "eq"),
  and:     vi.fn(() => "and"),
  inArray: vi.fn(() => "inArray"),
  desc:    vi.fn((c) => c),
  asc:     vi.fn((c) => c),
}));

vi.mock("@workspace/db/schema", () => ({
  insertTurnoSchema:      { parse: () => { throw new Error("inválido"); } },
  insertCursoSchema:      { parse: () => { throw new Error("inválido"); } },
  insertTurmaSchema:      { parse: () => { throw new Error("inválido"); } },
  insertDisciplinaSchema: { parse: () => { throw new Error("inválido"); } },
}));

vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const SO_CAROMETRO = [{ recurso: "carometro", acao: "view" }];
const SEM_ACESSO   = [{ recurso: "outro", acao: "x" }];

async function buildApp(recurso: string) {
  const loaders: Record<string, () => Promise<{ default: express.Router }>> = {
    turnos:      () => import("../routes/turnos.js"),
    cursos:      () => import("../routes/cursos.js"),
    turmas:      () => import("../routes/turmas.js"),
    disciplinas: () => import("../routes/disciplinas.js"),
  };
  const { default: router } = await loaders[recurso]();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(`/api/${recurso}`, router);
  return app;
}

async function authCookie() {
  const { signToken } = await import("../lib/auth.js");
  // escolaId vem do JWT (requireAuth sobrescreve req.escolaId); evita o ramo buscarPermissoes de turmas
  return `token=${signToken("user-1", ["admin"], "escola-1")}`;
}

const RECURSOS = [["turnos"], ["cursos"], ["turmas"], ["disciplinas"]];

describe.each(RECURSOS)("GET /api/%s (filtros do carômetro)", (recurso) => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery());
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp(recurso);
  });

  it("200 listando só com carometro:view", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(SO_CAROMETRO)); // permissões
    const res = await request(app).get(`/api/${recurso}`).set("Cookie", await authCookie());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it(`200 listando só com ${recurso}:manage`, async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([{ recurso, acao: "manage" }]));
    const res = await request(app).get(`/api/${recurso}`).set("Cookie", await authCookie());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("403 sem carometro:view nem manage", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(SEM_ACESSO));
    const res = await request(app).get(`/api/${recurso}`).set("Cookie", await authCookie());
    expect(res.status).toBe(403);
  });

  it("403 em POST só com carometro:view", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(SO_CAROMETRO));
    const res = await request(app).post(`/api/${recurso}`).set("Cookie", await authCookie()).send({});
    expect(res.status).toBe(403);
  });
});

describe("rotas de escrita/detalhe seguem só com manage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery());
  });

  it("403 em DELETE /api/cursos/x só com carometro:view", async () => {
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    const app = await buildApp("cursos");
    mockDb.select.mockReturnValueOnce(makeQuery(SO_CAROMETRO));
    const res = await request(app).delete("/api/cursos/x").set("Cookie", await authCookie());
    expect(res.status).toBe(403);
  });

  it("403 em GET /api/cursos/x só com carometro:view", async () => {
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    const app = await buildApp("cursos");
    mockDb.select.mockReturnValueOnce(makeQuery(SO_CAROMETRO));
    const res = await request(app).get("/api/cursos/x").set("Cookie", await authCookie());
    expect(res.status).toBe(403);
  });
});
