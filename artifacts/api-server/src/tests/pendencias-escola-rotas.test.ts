/**
 * Pendências do isolamento por escola (PR #134):
 *  - GET /turnos/:id e /turmas/:id sem escola no token: só super admin enxerga (como as listagens);
 *  - lookups de turma em /horarios filtram por escola;
 *  - DELETE de turno referenciado → 409;
 *  - /cursos isolado por escola.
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
const eqMock = vi.fn((a: unknown, b: unknown) => ({ eq: [a, b] }));

const tabela = (nome: string, colunas: string[]) =>
  Object.fromEntries(colunas.map((c) => [c, `${nome}.${c}`]));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  turnosTable: tabela("turnos", ["id", "nome", "escolaId"]),
  turmasTable: tabela("turmas", ["id", "sigla", "cursoId", "escolaId", "deletadoEm"]),
  turmaTurnosTable: tabela("turma_turnos", ["turmaId", "turnoId"]),
  cursosTable: tabela("cursos", ["id", "nome", "sigla", "escolaId", "deletadoEm"]),
  horariosAulasTable: tabela("horarios", ["id", "turmaId"]),
  disciplinaOfertasTable: tabela("ofertas", ["id", "cursoId", "turnoId"]),
  disciplinasTable: tabela("disciplinas", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("rpe", ["escolaId", "roleId", "permissaoId", "efeito"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  eq: (a: unknown, b: unknown) => eqMock(a, b),
  and: (...a: unknown[]) => ({ and: a }),
  or: vi.fn(() => "or"), ilike: vi.fn(() => "ilike"),
  isNull: vi.fn(() => "isNull"), inArray: vi.fn(() => "inArray"),
  desc: vi.fn((c) => c), asc: vi.fn((c) => c),
}));
vi.mock("@workspace/db/schema", () => ({
  insertTurnoSchema: { parse: (b: unknown) => ({ nome: (b as { nome: string }).nome }) },
  insertTurmaSchema: { parse: (b: unknown) => b },
  insertCursoSchema: {
    parse: (b: unknown) => {
      const x = b as Record<string, unknown>;
      if (!x?.nome) throw new Error("nome obrigatório");
      return { sigla: x.sigla, nome: x.nome };
    },
  },
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const UUID = "11111111-1111-4111-8111-111111111111";
const base = (...chaves: string[]) =>
  chaves.map((c) => { const [recurso, acao] = c.split(":"); return { roleId: "r1", recurso, acao }; });
const SUPER = (extra: string) => base("admin-escolas:manage", extra);

async function appDe(modulo: string, rota: string) {
  const { default: router } = await import(modulo);
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(rota, router);
  return app;
}
async function cookie(escolaId?: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("u1", ["admin"], escolaId)}`;
}
/** permissões do requirePermissao: com escola 2 selects (base+ajustes), sem escola 1. */
function permissoes(rows: unknown[], comEscola: boolean) {
  mockDb.select.mockReturnValueOnce(makeQuery(rows));
  if (comEscola) mockDb.select.mockReturnValueOnce(makeQuery([]));
}
const filtrou = (col: string, v: string) => eqMock.mock.calls.some(([a, b]) => a === col && b === v);

beforeEach(async () => {
  vi.clearAllMocks();
  for (const m of ["select", "insert", "update", "delete"] as const) mockDb[m].mockReset().mockImplementation(() => makeQuery());
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
});

describe("GET /:id sem escola no token", () => {
  it("turnos/:id: sem admin-escolas:manage → 404 sem consultar turnos", async () => {
    const app = await appDe("../routes/turnos.js", "/api/turnos");
    permissoes(base("turnos:manage"), false);
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: "t1", nome: "M", escolaId: "e2" }]));
    const res = await request(app).get("/api/turnos/t1").set("Cookie", await cookie());
    expect(res.status).toBe(404);
  });

  it("turnos/:id: super admin sem escola enxerga qualquer turno", async () => {
    const app = await appDe("../routes/turnos.js", "/api/turnos");
    permissoes(SUPER("turnos:manage"), false);
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: "t1", nome: "M", escolaId: "e2" }]));
    const res = await request(app).get("/api/turnos/t1").set("Cookie", await cookie());
    expect(res.status).toBe(200);
  });

  it("turmas/:id: sem admin-escolas:manage → 404", async () => {
    const app = await appDe("../routes/turmas.js", "/api/turmas");
    permissoes(base("turmas:manage"), false);
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: "t1", escolaId: "e2", deletadoEm: null }]));
    const res = await request(app).get("/api/turmas/t1").set("Cookie", await cookie());
    expect(res.status).toBe(404);
  });

  it("turmas/:id: super admin sem escola enxerga", async () => {
    const app = await appDe("../routes/turmas.js", "/api/turmas");
    permissoes(SUPER("turmas:manage"), false);
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: "t1", escolaId: "e2", deletadoEm: null }]));
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/turmas/t1").set("Cookie", await cookie());
    expect(res.status).toBe(200);
  });
});

describe("horarios: lookups de turma filtram por escola", () => {
  it("turma-info filtra por turmas.escolaId", async () => {
    const app = await appDe("../routes/horarios.js", "/api/horarios");
    permissoes(base("horarios:manage"), true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get(`/api/horarios/turma-info?turmaId=${UUID}`).set("Cookie", await cookie("e1"));
    expect(res.status).toBe(404);
    expect(filtrou("turmas.escolaId", "e1")).toBe(true);
  });

  it("disciplinas-oferta filtra por turmas.escolaId", async () => {
    const app = await appDe("../routes/horarios.js", "/api/horarios");
    permissoes(base("horarios:manage"), true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get(`/api/horarios/disciplinas-oferta?turmaId=${UUID}`).set("Cookie", await cookie("e1"));
    expect(res.status).toBe(404);
    expect(filtrou("turmas.escolaId", "e1")).toBe(true);
  });

  it("importar-urania filtra por turmas.escolaId", async () => {
    const app = await appDe("../routes/horarios.js", "/api/horarios");
    permissoes(base("horarios:manage"), true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).post("/api/horarios/importar-urania").set("Cookie", await cookie("e1"))
      .send({ turmaId: UUID, ano: 2026, semestre: 1, limparAntes: false, horarios: [{ diaSemana: 1, horaInicio: "07:00", horaFim: "07:50" }] });
    expect(res.status).toBe(404);
    expect(filtrou("turmas.escolaId", "e1")).toBe(true);
  });

  it("sem escola e sem super admin → 404 nos lookups", async () => {
    const app = await appDe("../routes/horarios.js", "/api/horarios");
    permissoes(base("horarios:manage"), false);
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: UUID, sigla: "T", cursoNome: "C" }]));
    const res = await request(app).get(`/api/horarios/turma-info?turmaId=${UUID}`).set("Cookie", await cookie());
    expect(res.status).toBe(404);
  });
});

describe("DELETE de turno referenciado", () => {
  it("FK 23503 → 409 com mensagem clara (sem vazar a mensagem crua)", async () => {
    const app = await appDe("../routes/turnos.js", "/api/turnos");
    permissoes(base("turnos:manage"), true);
    const q = makeQuery();
    q.then = (_ok: unknown, ko: (e: unknown) => void) =>
      Promise.reject(Object.assign(new Error('update or delete on table "turnos" violates foreign key constraint "turmas_x_fk"'), { code: "23503" })).then(undefined, ko);
    mockDb.delete.mockReturnValueOnce(q);
    const res = await request(app).delete("/api/turnos/t1").set("Cookie", await cookie("e1"));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/em uso|vinculad/i);
    expect(res.body.error).not.toMatch(/foreign key|violates/i);
  });

  it("FK com o código só na cause (drizzle) → 409", async () => {
    const app = await appDe("../routes/turnos.js", "/api/turnos");
    permissoes(base("turnos:manage"), true);
    const q = makeQuery();
    q.then = (_ok: unknown, ko: (e: unknown) => void) =>
      Promise.reject(Object.assign(new Error("Failed query"), { cause: { code: "23503" } })).then(undefined, ko);
    mockDb.delete.mockReturnValueOnce(q);
    const res = await request(app).delete("/api/turnos/t1").set("Cookie", await cookie("e1"));
    expect(res.status).toBe(409);
  });

  it("outros erros continuam 500", async () => {
    const app = await appDe("../routes/turnos.js", "/api/turnos");
    permissoes(base("turnos:manage"), true);
    const q = makeQuery();
    q.then = (_ok: unknown, ko: (e: unknown) => void) => Promise.reject(new Error("boom")).then(undefined, ko);
    mockDb.delete.mockReturnValueOnce(q);
    const res = await request(app).delete("/api/turnos/t1").set("Cookie", await cookie("e1"));
    expect(res.status).toBe(500);
  });
});

describe("/cursos isolado por escola", () => {
  it("lista filtra por cursos.escolaId", async () => {
    const app = await appDe("../routes/cursos.js", "/api/cursos");
    permissoes(base("cursos:manage"), true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/cursos").set("Cookie", await cookie("e1"));
    expect(res.status).toBe(200);
    expect(filtrou("cursos.escolaId", "e1")).toBe(true);
  });

  it("GET/PUT/DELETE filtram por escola", async () => {
    const app = await appDe("../routes/cursos.js", "/api/cursos");
    permissoes(base("cursos:manage"), true);
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    expect((await request(app).get("/api/cursos/c1").set("Cookie", await cookie("e1"))).status).toBe(404);
    expect(filtrou("cursos.escolaId", "e1")).toBe(true);

    eqMock.mockClear();
    mockDb.update.mockReturnValueOnce(makeQuery([]));
    expect((await request(app).put("/api/cursos/c1").set("Cookie", await cookie("e1")).send({ sigla: "X", nome: "X" })).status).toBe(404);
    expect(filtrou("cursos.escolaId", "e1")).toBe(true);

    eqMock.mockClear();
    mockDb.update.mockReturnValueOnce(makeQuery([]));
    expect((await request(app).delete("/api/cursos/c1").set("Cookie", await cookie("e1"))).status).toBe(404);
    expect(filtrou("cursos.escolaId", "e1")).toBe(true);
  });

  it("POST grava a escola do token", async () => {
    const app = await appDe("../routes/cursos.js", "/api/cursos");
    permissoes(base("cursos:manage"), true);
    const q = makeQuery([{ id: "c1" }]);
    const values = vi.fn(() => q);
    q.values = values;
    mockDb.insert.mockReturnValueOnce(q);
    const res = await request(app).post("/api/cursos").set("Cookie", await cookie("e1")).send({ sigla: "INF", nome: "Informática" });
    expect(res.status).toBe(201);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ escolaId: "e1", sigla: "INF" }));
  });
});
