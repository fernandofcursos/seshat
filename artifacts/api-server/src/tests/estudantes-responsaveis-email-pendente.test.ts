/**
 * GET /api/estudantes/:id — responsáveis (usuários) com e-mail fictício: `email: ""` + `emailPendente: true`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const tabela = (nome: string, colunas: string[] = []) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);

const mockDb = {
  select: vi.fn(() => makeQuery([])),
  insert: vi.fn(() => makeQuery([])),
  update: vi.fn(() => makeQuery([])),
  delete: vi.fn(() => makeQuery([])),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  estudantesTable: tabela("estudantes"), estudanteEmailsTable: tabela("estudante_emails"),
  usuariosTable: tabela("usuarios"), turmasTable: tabela("turmas"), cursosTable: tabela("cursos"),
  turnosTable: tabela("turnos"), matriculasTable: tabela("matriculas"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"), estudanteTurmasTable: tabela("estudante_turmas"),
  responsaveisTable: tabela("responsaveis"), responsavelEstudantesTable: tabela("responsavel_estudantes"),
  usuariosRolesTable: tabela("usuarios_roles"), rolesTable: tabela("roles"),
  permissoesTable: tabela("permissoes"), rolesPermissoesTable: tabela("roles_permissoes"), rolesPermissoesEscolaTable: tabela("roles_permissoes_escola"),
  eq: vi.fn(() => "eq"), isNull: vi.fn(() => "isNull"), and: vi.fn(() => "and"), inArray: vi.fn(() => "inArray"),
  ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"), ne: vi.fn(() => "ne"),
}));
vi.mock("@workspace/db/schema", () => ({ fotosTable: tabela("fotos") }));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/crypto.js", () => ({
  criptografarFoto: vi.fn(), descriptografarFoto: vi.fn(), verificarIntegridade: vi.fn(),
  criptografarEmail: vi.fn((v: string) => `enc:${v}`),
  descriptografarEmail: vi.fn((v: string) => String(v).replace(/^enc:/, "")),
}));

const FICTICIO = "pendente.0123456789abcdef@sem-email.invalid";

async function buildApp() {
  const { default: router } = await import("../routes/estudantes.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/estudantes", router);
  return app;
}

describe("GET /api/estudantes/:id — responsáveis com e-mail pendente", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery([]));
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
  });

  it("mascara o e-mail fictício do responsável e mantém o real", async () => {
    const app = await buildApp();
    mockDb.select
      .mockReturnValueOnce(makeQuery([{ recurso: "estudantes", acao: "view" }])).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ id: "e1", nome: "Est", registro: "R1", turmaId: "t1", criadoEm: new Date("2026-01-01T00:00:00Z"), usuarioId: null, emailEncrypted: null, deletadoEm: null }]))
      .mockReturnValueOnce(makeQuery([])) // estudante_emails
      .mockReturnValueOnce(makeQuery([
        { id: "p1", nome: "Pai", codigoAcesso: "C1", emailEncrypted: `enc:${FICTICIO}` },
        { id: "p2", nome: "Mãe", codigoAcesso: "C2", emailEncrypted: "enc:mae@real.com" },
      ]));
    const { signToken } = await import("../lib/auth.js");
    const res = await request(app).get("/api/estudantes/e1").set("Cookie", `token=${signToken("u", ["admin"], "escola-1")}`);
    expect(res.status).toBe(200);
    expect(res.body.responsaveis).toEqual([
      { id: "p1", nome: "Pai", codigoAcesso: "C1", email: "", emailPendente: true },
      { id: "p2", nome: "Mãe", codigoAcesso: "C2", email: "mae@real.com", emailPendente: false },
    ]);
    expect(JSON.stringify(res.body)).not.toContain("sem-email.invalid");
  });
});
