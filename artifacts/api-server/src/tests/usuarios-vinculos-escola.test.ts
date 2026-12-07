/**
 * Vínculos gravados pela tela de usuários (perfis, disciplinas, cursos coordenados) levam o
 * escola_id do usuário: no banco multi-tenant a coluna é NOT NULL e a política de RLS a exige.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const gravados: { tabela: string; linhas: Record<string, unknown>[] }[] = [];
const tabela = (nome: string, colunas: string[] = []) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);

const mockDb = {
  select: vi.fn(() => makeQuery([])),
  delete: vi.fn(() => makeQuery([])),
  update: vi.fn(() => makeQuery([])),
  insert: vi.fn((t: { __nome?: string }) => {
    const q = makeQuery([]) as Record<string, unknown>;
    q.values = (v: Record<string, unknown> | Record<string, unknown>[]) => {
      const linhas = Array.isArray(v) ? v : [v];
      gravados.push({ tabela: t.__nome ?? "?", linhas });
      if (t.__nome === "usuarios") q.then = (ok: (x: unknown) => void) =>
        Promise.resolve([{ id: "u-novo", nome: "Nova", escolaId: "escola-1", emailHash: "h" }]).then(ok);
      return q;
    };
    return q;
  }),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "escolaId", "deletadoEm", "dataNascimento"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("roles_permissoes_escola", ["escolaId", "roleId", "permissaoId", "efeito"]),
  estudantesTable: tabela("estudantes"), estudanteEmailsTable: tabela("estudante_emails"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"),
  eq: vi.fn(() => "eq"), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: vi.fn(() => "and"), ne: vi.fn(() => "ne"), inArray: vi.fn(() => "inArray"),
  ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"), sql: vi.fn(() => "sql"),
}));
vi.mock("@workspace/db/schema", () => ({
  usuarioDisciplinasTable: tabela("usuario_disciplinas", ["usuarioId"]),
  disciplinaOfertasTable: tabela("disciplina_ofertas"), disciplinasTable: tabela("disciplinas"),
  cursosTable: tabela("cursos"), turnosTable: tabela("turnos"),
  coordenadorCursosTable: tabela("coordenador_cursos", ["usuarioId"]),
  fotosTable: tabela("fotos"),
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn(() => Promise.resolve()) }));
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ ligarResponsavelAoUsuario: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn(() => Promise.resolve("hash")) } }));

const PERM = [{ recurso: "usuarios", acao: "manage" }];
const ALVO = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";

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

const linhasDe = (t: string) => gravados.filter((g) => g.tabela === t).flatMap((g) => g.linhas);

describe("vínculos da tela de usuários levam o escola_id do usuário", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    gravados.length = 0;
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  for (const [rota, corpo, t] of [
    ["cursos", { cursoIds: [ID] }, "coordenador_cursos"],
    ["disciplinas", { disciplinaOfertaIds: [ID] }, "usuario_disciplinas"],
    ["roles", { roleIds: [ID] }, "usuarios_roles"],
  ] as const) {
    it(`PUT /:id/${rota}`, async () => {
      mockDb.select
        .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
        .mockReturnValueOnce(makeQuery([{ id: ALVO, escolaId: "escola-1", dataNascimento: null }]));
      const res = await request(app).put(`/api/usuarios/${ALVO}/${rota}`).set("Cookie", await cookie()).send(corpo);
      expect(res.status).toBe(200);
      expect(linhasDe(t)).toEqual([expect.objectContaining({ usuarioId: ALVO, escolaId: "escola-1" })]);
    });
  }

  it("POST / grava perfis, disciplinas e cursos com o escola_id do usuário criado", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).post("/api/usuarios").set("Cookie", await cookie()).send({
      email: "nova@exemplo.com", nome: "Nova", roleIds: [ID], disciplinaOfertaIds: [ID], cursoIds: [ID],
    });
    expect(res.status).toBe(201);
    for (const t of ["usuarios_roles", "usuario_disciplinas", "coordenador_cursos"]) {
      expect(linhasDe(t)).toEqual([expect.objectContaining({ usuarioId: "u-novo", escolaId: "escola-1" })]);
    }
  });
});
