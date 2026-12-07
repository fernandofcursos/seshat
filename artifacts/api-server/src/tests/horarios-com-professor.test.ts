/**
 * Horários gravados com professor (servidor_id, importação de professores e grade) pertencem
 * àquela importação: limpar a turma, a importação Urania e seu fallback de 23505 só mexem
 * nos horários sem professor.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const filtros: { op: string; cond: unknown }[] = [];
function consulta(op: string, result: unknown[] = [], erro?: unknown) {
  const q = makeQuery(result) as Record<string, unknown>;
  q.where = (cond: unknown) => { filtros.push({ op, cond }); return q; };
  if (erro) q.then = (_ok: unknown, rej: (e: unknown) => void) => Promise.reject(erro).then(undefined, rej);
  return q;
}

const mockDb = {
  select: vi.fn(() => consulta("select")),
  insert: vi.fn(() => consulta("insert")),
  update: vi.fn(() => consulta("update")),
  delete: vi.fn(() => consulta("delete")),
};

const coluna = (nome: string) => nome;
vi.mock("@workspace/db", () => ({
  db: mockDb,
  horariosAulasTable: {
    id: coluna("id"), turmaId: coluna("turmaId"), diaSemana: coluna("diaSemana"), horaInicio: coluna("horaInicio"),
    ano: coluna("ano"), semestre: coluna("semestre"), servidorId: coluna("servidorId"),
  },
  disciplinaOfertasTable: {}, disciplinasTable: {}, turmasTable: {}, cursosTable: {}, turnosTable: {}, turmaTurnosTable: {},
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable: { id: "id", recurso: "recurso", acao: "acao" },
  eq: vi.fn((c: unknown) => `eq(${String(c)})`),
  isNull: vi.fn((c: unknown) => `isNull(${String(c)})`),
  and: vi.fn((...c: unknown[]) => c.flat()),
  or: vi.fn(() => "or"), ilike: vi.fn(() => "ilike"), inArray: vi.fn(() => "inArray"), sql: vi.fn(() => "sql"),
}));

const PERM = [{ recurso: "horarios", acao: "manage" }];
const TURMA = "11111111-1111-4111-8111-111111111111";

async function buildApp() {
  const { default: router } = await import("../routes/horarios.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/horarios", router);
  return app;
}

async function cookie() {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("user-1", ["admin"], "escola-1")}`;
}

const soSemProfessor = (op: string) =>
  filtros.filter((f) => f.op === op).every((f) => Array.isArray(f.cond) && (f.cond as unknown[]).includes("isNull(servidorId)"));

describe("horários com professor", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    filtros.length = 0;
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("DELETE da turma apaga só horários sem professor", async () => {
    mockDb.select.mockReturnValueOnce(consulta("select", PERM)).mockReturnValueOnce(consulta("select", []));
    mockDb.delete.mockReturnValueOnce(consulta("delete", []));
    const res = await request(app).delete(`/api/horarios?turmaId=${TURMA}&ano=2026&semestre=2`).set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(filtros.some((f) => f.op === "delete")).toBe(true);
    expect(soSemProfessor("delete")).toBe(true);
  });

  it("Urania com limparAntes apaga só horários sem professor", async () => {
    mockDb.select
      .mockReturnValueOnce(consulta("select", PERM)).mockReturnValueOnce(consulta("select", []))
      .mockReturnValueOnce(consulta("select", [{ cursoId: "curso-1" }]))
      .mockReturnValueOnce(consulta("select", []));
    const res = await request(app).post("/api/horarios/importar-urania").set("Cookie", await cookie()).send({
      turmaId: TURMA, ano: 2026, semestre: 2, limparAntes: true,
      horarios: [{ diaSemana: 1, horaInicio: "08:00", horaFim: "09:00" }],
    });
    expect(res.status).toBe(200);
    expect(filtros.some((f) => f.op === "delete")).toBe(true);
    expect(soSemProfessor("delete")).toBe(true);
  });

  it("fallback de slot existente na Urania atualiza só horários sem professor", async () => {
    mockDb.select
      .mockReturnValueOnce(consulta("select", PERM)).mockReturnValueOnce(consulta("select", []))
      .mockReturnValueOnce(consulta("select", [{ cursoId: "curso-1" }]))
      .mockReturnValueOnce(consulta("select", []));
    mockDb.insert.mockReturnValueOnce(consulta("insert", [], { cause: { code: "23505" } }));
    const res = await request(app).post("/api/horarios/importar-urania").set("Cookie", await cookie()).send({
      turmaId: TURMA, ano: 2026, semestre: 2,
      horarios: [{ diaSemana: 1, horaInicio: "08:00", horaFim: "09:00", sala: "Lab 1" }],
    });
    expect(res.status).toBe(200);
    expect(filtros.some((f) => f.op === "update")).toBe(true);
    expect(soSemProfessor("update")).toBe(true);
  });
});
