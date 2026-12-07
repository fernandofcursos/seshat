/**
 * Isolamento por escola das rotas /api/turnos.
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
const eqMock = vi.fn((_a: unknown, _b: unknown) => "eq");

vi.mock("@workspace/db", () => ({
  db:          mockDb,
  turnosTable: { id: "id", nome: "nome", escolaId: "turnos.escolaId", criadoEm: "criadoEm", atualizadoEm: "atualizadoEm" },
  usuariosRolesTable:   { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "rpe.escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable:      { id: "id", recurso: "recurso", acao: "acao" },
  eq:      (a: unknown, b: unknown) => eqMock(a, b),
  and:     vi.fn((..._args) => "and"),
  isNull:  vi.fn(() => "isNull"),
  inArray: vi.fn(() => "inArray"),
  desc:    vi.fn((c) => c),
  asc:     vi.fn((c) => c),
}));

vi.mock("@workspace/db/schema", () => ({
  insertTurnoSchema: {
    parse: (body: unknown) => {
      const b = body as Record<string, unknown>;
      if (!b?.nome) throw new Error("nome obrigatório");
      return { nome: b.nome };
    },
  },
}));

vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const TURNO = { id: "turno-1", nome: "Matutino", escolaId: "escola-1", criadoEm: new Date(), atualizadoEm: new Date() };
const PERM_TURNOS = [{ roleId: "r1", recurso: "turnos", acao: "manage" }];
const PERM_SUPER = [{ roleId: "r1", recurso: "admin-escolas", acao: "manage" }, { roleId: "r1", recurso: "turnos", acao: "manage" }];
const ESCOLA_FILTRO = ["turnos.escolaId", "escola-1"];

async function buildApp() {
  const { default: turnosRouter } = await import("../routes/turnos.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/turnos", turnosRouter);
  return app;
}

async function cookie(escolaId?: string, userId = "u1") {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken(userId, ["admin"], escolaId)}`;
}

/** Permissões do requirePermissao: com escola são 2 selects (base + ajustes), sem escola 1. */
function permissoes(rows: unknown[], comEscola: boolean) {
  mockDb.select.mockReturnValueOnce(makeQuery(rows));
  if (comEscola) mockDb.select.mockReturnValueOnce(makeQuery([]));
}

function filtrouPorEscola() {
  return eqMock.mock.calls.some(([a, b]) => a === ESCOLA_FILTRO[0] && b === ESCOLA_FILTRO[1]);
}

describe("turnos isolados por escola", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset().mockImplementation(() => makeQuery());
    mockDb.insert.mockReset().mockImplementation(() => makeQuery());
    mockDb.update.mockReset().mockImplementation(() => makeQuery());
    mockDb.delete.mockReset().mockImplementation(() => makeQuery());
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("lista só turnos da escola do token", async () => {
    permissoes(PERM_TURNOS, true);
    mockDb.select.mockReturnValueOnce(makeQuery([TURNO]));
    const res = await request(app).get("/api/turnos").set("Cookie", await cookie("escola-1"));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(filtrouPorEscola()).toBe(true);
  });

  it("sem escola, quem não tem admin-escolas:manage recebe []", async () => {
    permissoes(PERM_TURNOS, false);
    const res = await request(app).get("/api/turnos").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("super admin sem escola lista todos, mas não cria", async () => {
    permissoes(PERM_SUPER, false);
    mockDb.select.mockReturnValueOnce(makeQuery([TURNO, { ...TURNO, id: "t2", escolaId: "escola-2" }]));
    const lista = await request(app).get("/api/turnos").set("Cookie", await cookie());
    expect(lista.status).toBe(200);
    expect(lista.body).toHaveLength(2);

    const post = await request(app).post("/api/turnos").set("Cookie", await cookie()).send({ nome: "Noturno" });
    expect(post.status).toBe(400);
    expect(post.body).toEqual({ error: "Contexto de escola não definido." });
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("GET/PUT/DELETE de turno de outra escola → 404", async () => {
    // GET: select vazio (filtrado pela escola)
    permissoes(PERM_TURNOS, true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const get = await request(app).get("/api/turnos/turno-x").set("Cookie", await cookie("escola-1"));
    expect(get.status).toBe(404);
    expect(filtrouPorEscola()).toBe(true);

    eqMock.mockClear();
    mockDb.update.mockReturnValueOnce(makeQuery([]));
    const put = await request(app).put("/api/turnos/turno-x").set("Cookie", await cookie("escola-1")).send({ nome: "X" });
    expect(put.status).toBe(404);
    expect(filtrouPorEscola()).toBe(true);

    eqMock.mockClear();
    mockDb.delete.mockReturnValueOnce(makeQuery([]));
    const del = await request(app).delete("/api/turnos/turno-x").set("Cookie", await cookie("escola-1"));
    expect(del.status).toBe(404);
    expect(filtrouPorEscola()).toBe(true);
  });

  it("PUT/DELETE sem escola → 400", async () => {
    permissoes(PERM_SUPER, false);
    const put = await request(app).put("/api/turnos/turno-1").set("Cookie", await cookie()).send({ nome: "X" });
    expect(put.status).toBe(400);
    expect(put.body).toEqual({ error: "Contexto de escola não definido." });
    const del = await request(app).delete("/api/turnos/turno-1").set("Cookie", await cookie());
    expect(del.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("POST grava escolaId do token", async () => {
    permissoes(PERM_TURNOS, true);
    const q = makeQuery([TURNO]);
    const valuesSpy = vi.fn(() => q);
    q.values = valuesSpy;
    mockDb.insert.mockReturnValueOnce(q);
    const res = await request(app).post("/api/turnos").set("Cookie", await cookie("escola-1")).send({ nome: "Matutino" });
    expect(res.status).toBe(201);
    expect(valuesSpy).toHaveBeenCalledWith({ nome: "Matutino", escolaId: "escola-1" });
  });

  it("POST sem escola → 400", async () => {
    permissoes(PERM_TURNOS, false);
    const res = await request(app).post("/api/turnos").set("Cookie", await cookie()).send({ nome: "Matutino" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Contexto de escola não definido." });
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("mesmo nome em duas escolas não conflita; duplicado na mesma escola → 409", async () => {
    for (const escola of ["escola-1", "escola-2"]) {
      const { limparCachePermissoes } = await import("../lib/permissions.js");
      limparCachePermissoes();
      permissoes(PERM_TURNOS, true);
      mockDb.insert.mockReturnValueOnce(makeQuery([{ ...TURNO, escolaId: escola }]));
      const res = await request(app).post("/api/turnos").set("Cookie", await cookie(escola)).send({ nome: "Matutino" });
      expect(res.status).toBe(201);
      expect(res.body.escolaId).toBe(escola);
    }

    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    permissoes(PERM_TURNOS, true);
    const dup = makeQuery();
    dup.then = (_ok: unknown, reject: (e: unknown) => void) =>
      Promise.reject(Object.assign(new Error('duplicate key value violates unique constraint "uq_turnos_escola_nome"'), { code: "23505" })).then(undefined, reject);
    mockDb.insert.mockReturnValueOnce(dup);
    const res = await request(app).post("/api/turnos").set("Cookie", await cookie("escola-1")).send({ nome: "Matutino" });
    expect(res.status).toBe(409);
  });
});
