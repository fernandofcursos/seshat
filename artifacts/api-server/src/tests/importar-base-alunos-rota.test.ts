/**
 * POST /api/import/alunos-seshat — guards, validação do contrato, tenant e auditoria.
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
  estudantesTable: {}, turmasTable: {}, cursosTable: {}, turmaTurnosTable: {}, disciplinasTable: {},
  usuariosTable: {}, usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable: { id: "id", recurso: "recurso", acao: "acao" },
  rolesTable: {}, turnosTable: {},
  isNull: vi.fn(() => "isNull"), eq: vi.fn(() => "eq"), and: vi.fn(() => "and"),
  inArray: vi.fn(() => "inArray"), sql: vi.fn(() => "sql"), or: vi.fn(() => "or"),
}));

const registrarAuditoria = vi.fn();
vi.mock("../lib/audit.js", () => ({ registrarAuditoria }));

const RESULTADO = {
  estudantes: { criados: 2, atualizados: 1 }, responsaveis: { criados: 1, atualizados: 0 },
  turmas: { criadas: 1, existentes: 0 }, cursos: { criados: 1 }, turnos: { criados: 0 },
  erros: [], imported: 3,
};
const importarBaseAlunos = vi.fn(async () => RESULTADO);
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ importarBaseAlunos }));
const criarRepositorioDrizzle = vi.fn(() => ({}));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle }));
// A rota de professores vive no mesmo router: seus módulos de banco ficam fora deste teste.
vi.mock("../lib/importar-professores-seshat/importar.js", () => ({ importarProfessoresSeshat: vi.fn() }));
vi.mock("../lib/importar-professores-seshat/repositorio-drizzle.js", () => ({ criarRepositorioProfessoresDrizzle: vi.fn() }));

const CPF = "529.982.247-25";
const corpo = (versao = 1) => ({
  versao,
  turmas: [{ sigla: "T1", curso: "C", sigla_curso: "C", modulo: "1", turno: "Matutino" }],
  estudantes: [{
    chave: "FULANO|2008-01-01|MAE", nome: "Fulano", cpf: CPF, turmas: ["T1"],
    responsaveis: [{ chave: "cpf:52998224725", parentesco: "Mãe", cpf: CPF, legal: true }],
  }],
});

async function buildApp() {
  const { default: importRouter } = await import("../routes/import.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/import", importRouter);
  return app;
}

async function cookie(escolaId?: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("user-1", ["admin"], escolaId)}`;
}

const PERM = [{ recurso: "import", acao: "execute" }];

describe("POST /api/import/alunos-seshat", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("401 sem cookie", async () => {
    const res = await request(app).post("/api/import/alunos-seshat").send(corpo());
    expect(res.status).toBe(401);
  });

  it("403 sem import:execute", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([{ recurso: "cursos", acao: "manage" }]));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(403);
  });

  it("400 sem tenant", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie()).send(corpo());
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Contexto de escola não definido.");
    expect(importarBaseAlunos).not.toHaveBeenCalled();
  });

  it("400 com versão diferente de 1", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie("escola-1")).send(corpo(2));
    expect(res.status).toBe(400);
    expect(importarBaseAlunos).not.toHaveBeenCalled();
  });

  it("200 importa no tenant do token e audita sem dados sensíveis", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject(RESULTADO);
    expect(criarRepositorioDrizzle).toHaveBeenCalledWith("escola-1");
    expect(importarBaseAlunos).toHaveBeenCalledTimes(1);
    const tabelas = registrarAuditoria.mock.calls.map((c) => (c[0] as { tabela: string }).tabela).sort();
    expect(tabelas).toEqual(["estudantes", "responsaveis", "turmas"]);
    for (const [p] of registrarAuditoria.mock.calls) {
      expect((p as { endpoint: string }).endpoint).toBe("POST /api/import/alunos-seshat");
    }
    const auditado = JSON.stringify(registrarAuditoria.mock.calls);
    expect(auditado).not.toContain("52998224725");
    expect(auditado).not.toContain(CPF);
    expect(auditado).not.toContain("FULANO|");
  });
  it("200 devolve cobertura além do resultado", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(200);
    expect(res.body.cobertura.meta).toBe(98);
    expect(res.body.cobertura.indicadores).toEqual([{ rotulo: "Alunos", gravados: 3, total: 1, percentual: 300, atingiu: true }]);
    expect(res.body.cobertura.motivos).toEqual([]);
  });
  it("500 mostra o código do Postgres, sem a SQL", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    importarBaseAlunos.mockRejectedValueOnce(Object.assign(new Error("Failed query: select ... params: x@y"), { cause: { code: "42P01", message: 'relation "servidores" does not exist' } }));
    const res = await request(app).post("/api/import/alunos-seshat").set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Erro ao importar a base de alunos (42P01: tabela inexistente — relation "servidores" does not exist)');
  });
});
