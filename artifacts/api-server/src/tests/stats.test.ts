/**
 * Tests for GET /api/stats — contagem por papel (porPapel) e campos antigos.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const mockDb = {
  select: vi.fn(() => makeQuery()),
};

const inArrayMock = vi.fn((_col: unknown, _vals: unknown) => "inArray");
const eqMock = vi.fn((_a: unknown, _b: unknown) => "eq");

vi.mock("@workspace/db", () => ({
  db: mockDb,
  estudantesTable: { id: "est.id", turmaId: "est.turmaId", fotoId: "est.fotoId", fotoStorageKey: "est.fotoStorageKey", deletadoEm: "est.deletadoEm" },
  turmasTable: { id: "turmas.id", escolaId: "turmas.escolaId" },
  cursosTable: { id: "cursos.id" },
  turnosTable: { id: "turnos.id" },
  usuariosTable: { id: "usuarios.id", escolaId: "usuarios.escolaId", deletadoEm: "usuarios.deletadoEm" },
  rolesTable: { id: "roles.id", nome: "roles.nome" },
  usuariosRolesTable: { usuarioId: "ur.usuarioId", roleId: "ur.roleId" },
  rolesPermissoesTable: { roleId: "rp.roleId", permissaoId: "rp.permissaoId" },
  permissoesTable: { id: "perm.id", recurso: "perm.recurso", acao: "perm.acao" },
  isNull: vi.fn(() => "isNull"),
  eq: eqMock,
  and: vi.fn((..._args: unknown[]) => "and"),
  inArray: inArrayMock,
  sql: Object.assign(vi.fn(() => "sql"), { raw: vi.fn(() => "sql") }),
}));

vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

async function buildApp() {
  const { default: statsRouter } = await import("../routes/stats.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/stats", statsRouter);
  return app;
}

async function authCookie(escolaId?: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("user-1", ["administrador"], escolaId)}`;
}

/** Enfileira as 5 consultas do handler, na ordem do Promise.all. */
function mockConsultas(papeis: Array<{ papel: string; total: number }>) {
  mockDb.select.mockReturnValueOnce(makeQuery([{ total: 10, comFoto: 4 }])); // estudantes
  mockDb.select.mockReturnValueOnce(makeQuery([{ total: 3 }]));              // turmas
  mockDb.select.mockReturnValueOnce(makeQuery([{ total: 2 }]));              // cursos
  mockDb.select.mockReturnValueOnce(makeQuery([{ total: 1 }]));              // turnos
  mockDb.select.mockReturnValueOnce(makeQuery(papeis));                      // papéis
}

describe("GET /api/stats", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("retorna 401 sem auth", async () => {
    const res = await request(app).get("/api/stats");
    expect(res.status).toBe(401);
  });

  it("mapeia papéis para porPapel e mantém os campos antigos", async () => {
    mockConsultas([
      { papel: "professor", total: 12 },
      { papel: "supervisao_pedagogica", total: 2 },
      { papel: "coordenador", total: 3 },
      { papel: "equipe_gestora", total: 4 },
      { papel: "secretaria", total: 5 },
      { papel: "administracao", total: 6 },
    ]);
    const res = await request(app).get("/api/stats").set("Cookie", await authCookie("escola-1"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      totalEstudantes: 10,
      totalTurmas: 3,
      totalCursos: 2,
      totalTurnos: 1,
      comFoto: 4,
      semFoto: 6,
      porPapel: { professores: 12, supervisores: 2, coordenadores: 3, equipeGestora: 4, secretaria: 5, administrativo: 6 },
    });
  });

  it("zera os papéis sem ninguém e ignora papéis fora do mapa", async () => {
    mockConsultas([
      { papel: "professor", total: 7 },
      { papel: "educador", total: 99 },
      { papel: "administrador", total: 5 },
    ]);
    const res = await request(app).get("/api/stats").set("Cookie", await authCookie("escola-1"));
    expect(res.status).toBe(200);
    expect(res.body.porPapel).toEqual({
      professores: 7, supervisores: 0, coordenadores: 0, equipeGestora: 0, secretaria: 0, administrativo: 0,
    });
  });

  it("filtra por papéis do mapa e pela escola do usuário", async () => {
    mockConsultas([]);
    await request(app).get("/api/stats").set("Cookie", await authCookie("escola-1"));
    expect(inArrayMock).toHaveBeenCalledWith(
      "roles.nome",
      ["professor", "supervisao_pedagogica", "coordenador", "equipe_gestora", "secretaria", "administracao"],
    );
    expect(eqMock).toHaveBeenCalledWith("usuarios.escolaId", "escola-1");
  });

  it("super-admin sem escola: todas as escolas (sem filtro de escola nos usuários)", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([{ recurso: "admin-escolas", acao: "manage" }])); // permissões
    mockConsultas([{ papel: "professor", total: 40 }]);
    const res = await request(app).get("/api/stats").set("Cookie", await authCookie());
    expect(res.status).toBe(200);
    expect(res.body.porPapel.professores).toBe(40);
    expect(eqMock).not.toHaveBeenCalledWith("usuarios.escolaId", expect.anything());
  });

  it("sem escola e sem permissão de super-admin: {}", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/stats").set("Cookie", await authCookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });
});
