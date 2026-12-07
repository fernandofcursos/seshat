/**
 * Carômetro de servidores (/api/carometro/corpo-docente etc.): o e-mail fictício de usuário
 * sem e-mail real nunca sai — vem `email: ""` com `emailPendente: true`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { createCipheriv, createHash, randomBytes } from "crypto";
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
  estudantesTable: tabela("estudantes"), turmasTable: tabela("turmas"), turmaTurnosTable: tabela("turma_turnos"),
  cursosTable: tabela("cursos"), turnosTable: tabela("turnos"),
  usuariosTable: tabela("usuarios", ["id", "nome", "emailEncrypted", "codigoAcesso", "fotoId", "fotoStorageKey", "escolaId"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("roles_permissoes_escola", ["escolaId", "roleId", "permissaoId", "efeito"]),
  usuarioDisciplinasTable: tabela("usuario_disciplinas"), disciplinaOfertasTable: tabela("disciplina_ofertas"),
  disciplinasTable: tabela("disciplinas"), coordenadorCursosTable: tabela("coordenador_cursos"),
  eq: vi.fn(() => "eq"), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: vi.fn(() => "and"), or: vi.fn(() => "or"), ilike: vi.fn(() => "ilike"), inArray: vi.fn(() => "inArray"),
}));

/** Mesmo formato do decryptEmail local de routes/seshat.ts (ivHex:encHex, chave sha256(SESSION_SECRET)). */
function cifrar(email: string) {
  const key = createHash("sha256").update(process.env.SESSION_SECRET!).digest();
  const iv = randomBytes(16);
  const c = createCipheriv("aes-256-cbc", key, iv);
  return `${iv.toString("hex")}:${Buffer.concat([c.update(email, "utf8"), c.final()]).toString("hex")}`;
}

const PERM = [{ recurso: "carometro", acao: "view" }];
const FICTICIO = "pendente.0123456789abcdef@sem-email.invalid";

const linha = (id: string, nome: string | null, email: string) => ({
  id, nome, emailEncrypted: cifrar(email), codigoAcesso: `cod-${id}`, fotoId: null, fotoStorageKey: null,
  roleId: "r1", roleName: "professor",
});

async function buildApp() {
  const { default: router } = await import("../routes/seshat.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/carometro", router);
  return app;
}

describe("GET /api/carometro/corpo-docente — e-mail pendente", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery([]));
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  it("fictício → email vazio e emailPendente true; real → mantido e emailPendente false", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([linha("u1", "Ana", "ana@real.com"), linha("u2", null, FICTICIO)]));
    const { signToken } = await import("../lib/auth.js");
    const res = await request(app).get("/api/carometro/corpo-docente")
      .set("Cookie", `token=${signToken("user-1", ["professor"], "escola-1")}`);
    expect(res.status).toBe(200);
    const porId = Object.fromEntries(res.body.map((u: { id: string }) => [u.id, u]));
    expect(porId.u1).toMatchObject({ email: "ana@real.com", emailPendente: false });
    expect(porId.u2).toMatchObject({ nome: null, email: "", emailPendente: true });
    expect(JSON.stringify(res.body)).not.toContain("sem-email.invalid");
  });
});
