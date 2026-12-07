/**
 * POST /api/import/professores-seshat — guards, validação do contrato, tenant e auditoria.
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

vi.mock("../lib/importar-base-alunos/importar.js", () => ({ importarBaseAlunos: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));

const RESULTADO = {
  servidores: { criados: 2, atualizados: 0, unidos: 0 },
  usuarios: { criados: 1, ligados: 0, semEmail: 0 },
  disciplinas: { criadas: 1, existentes: 0 },
  ofertas: { criadas: 1 },
  grade: { substituidas: 1, mantidas: 1, vinculos: 1, aulas: 1, jornada: 1 },
  erros: [], imported: 2,
};
const importarProfessoresSeshat = vi.fn(async () => RESULTADO);
vi.mock("../lib/importar-professores-seshat/importar.js", () => ({ importarProfessoresSeshat }));
const criarRepositorioProfessoresDrizzle = vi.fn(() => ({}));
vi.mock("../lib/importar-professores-seshat/repositorio-drizzle.js", () => ({ criarRepositorioProfessoresDrizzle }));

const EMAIL = "fulana@exemplo.com";
const corpo = (versao = 1) => ({
  versao, ano: 2026, semestre: 2,
  servidores: [{ chave: `email:${EMAIL}`, nome: "Fulana", email: EMAIL, perfis: ["professor"], grade_completa: true }],
  disciplinas: [{ chave: "LOGICA", nome: "Lógica" }],
  vinculos: [{ servidor: `email:${EMAIL}`, turma: "T1", disciplina: "LOGICA", turno: "Matutino" }],
  aulas: [{ servidor: `email:${EMAIL}`, turma: "T1", disciplina: "LOGICA", dia_semana: 1, hora_inicio: "08:00", hora_fim: "09:00" }],
  jornada: [],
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
const URL = "/api/import/professores-seshat";

describe("POST /api/import/professores-seshat", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("401 sem cookie", async () => {
    const res = await request(app).post(URL).send(corpo());
    expect(res.status).toBe(401);
  });

  it("403 sem import:execute", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([{ recurso: "cursos", acao: "manage" }]));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(403);
  });

  it("400 sem tenant", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post(URL).set("Cookie", await cookie()).send(corpo());
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Contexto de escola não definido.");
    expect(importarProfessoresSeshat).not.toHaveBeenCalled();
  });

  it("400 com versão diferente de 1", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo(2));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/^JSON fora do contrato v1/);
    expect(importarProfessoresSeshat).not.toHaveBeenCalled();
  });

  it("200 importa no tenant do token e audita sem e-mail", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject(RESULTADO);
    expect(criarRepositorioProfessoresDrizzle).toHaveBeenCalledWith("escola-1");
    const tabelas = registrarAuditoria.mock.calls.map((c) => (c[0] as { tabela: string }).tabela).sort();
    expect(tabelas).toEqual(["disciplinas", "horarios_aulas", "servidores"]);
    for (const [p] of registrarAuditoria.mock.calls) expect((p as { endpoint: string }).endpoint).toBe(`POST ${URL}`);
    expect(JSON.stringify(registrarAuditoria.mock.calls)).not.toContain("@");
  });

  it("200 devolve cobertura além do resultado", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(200);
    expect(res.body.cobertura.meta).toBe(98);
    expect(res.body.cobertura.indicadores.map((i: { rotulo: string; total: number }) => [i.rotulo, i.total])).toEqual([["Servidores", 1], ["Grades", 1]]);
    expect(res.body.cobertura.motivos).toEqual([]);
  });

  it("500 genérico quando a importação falha", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    importarProfessoresSeshat.mockRejectedValueOnce(new Error(`falha com ${EMAIL}`));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(500);
    expect(res.body.error).toBe("Erro ao importar professores e grade");
  });
  it("500 mostra o código do Postgres, sem a SQL", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM));
    importarProfessoresSeshat.mockRejectedValueOnce(Object.assign(new Error("Failed query: select ... params: x@y"), { cause: { code: "42P01", message: 'relation "servidores" does not exist' } }));
    const res = await request(app).post(URL).set("Cookie", await cookie("escola-1")).send(corpo());
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Erro ao importar professores e grade (42P01: tabela inexistente — relation "servidores" does not exist)');
  });
});
