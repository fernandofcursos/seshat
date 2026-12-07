/**
 * GET /api/usuarios/:id calcula as permissões do usuário-alvo na escola do ALVO
 * (o super admin sem escola no token, ou com outra escola, não vê permissões de escola errada).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const tabela = (nome: string, colunas: string[] = []) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);
const mockDb = {
  select: vi.fn(() => makeQuery([])), insert: vi.fn(() => makeQuery([])),
  update: vi.fn(() => makeQuery([])), delete: vi.fn(() => makeQuery([])),
};
const eqMock = vi.fn((...args: unknown[]) => ({ eq: args }));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "nome", "escolaId", "deletadoEm"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("rpe", ["escolaId", "roleId", "permissaoId", "efeito"]),
  estudantesTable: tabela("estudantes", ["id", "usuarioId", "fotoId", "deletadoEm", "escolaId"]),
  estudanteEmailsTable: tabela("estudante_emails"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"),
  eq: (...a: unknown[]) => eqMock(...a), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: (...a: unknown[]) => ({ and: a }), ne: vi.fn(() => "ne"), inArray: vi.fn(() => "inArray"),
  ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"),
  sql: (s: TemplateStringsArray, ...v: unknown[]) => ({ sql: v }),
  count: vi.fn(() => "count"), asc: vi.fn((c) => c),
}));
vi.mock("@workspace/db/schema", () => ({
  usuarioDisciplinasTable: tabela("usuario_disciplinas", ["usuarioId", "disciplinaOfertaId"]),
  disciplinaOfertasTable: tabela("disciplina_ofertas", ["id", "disciplinaId", "cursoId", "turnoId"]),
  disciplinasTable: tabela("disciplinas", ["id", "nome"]),
  cursosTable: tabela("cursos", ["id", "nome"]),
  turnosTable: tabela("turnos", ["id", "nome"]),
  coordenadorCursosTable: tabela("coordenador_cursos", ["usuarioId", "cursoId"]),
  fotosTable: tabela("fotos"),
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn() }));
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ ligarResponsavelAoUsuario: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));
vi.mock("../lib/crypto.js", () => ({
  criptografarFoto: vi.fn(), descriptografarFoto: vi.fn(), verificarIntegridade: vi.fn(),
  criptografarEmail: vi.fn((v: string) => `enc:${v}`),
  descriptografarEmail: vi.fn((v: string) => String(v).replace(/^enc:/, "")),
}));

const perm = (...chaves: string[]) => chaves.map((c) => { const [recurso, acao] = c.split(":"); return { roleId: "r1", recurso, acao }; });
const alvo = (escolaId: string | null) => ({
  id: "alvo", nome: "Alvo", dataNascimento: null, emailEncrypted: "enc:a@b.com", codigoAcesso: "C",
  primeiroAcesso: false, fotoId: null, fotoStorageKey: null, fotoDados: null,
  bloqueadoAte: null, ultimoLoginEm: null, criadoEm: new Date(), escolaId, deletadoEm: null,
});
const escolasConsultadasPeloAlvo = () =>
  eqMock.mock.calls.filter(([a]) => a === "rpe.escolaId").map(([, v]) => v);

async function chamar(cookieEscola: string | undefined, quem: string, escolaDoAlvo: string | null, comoSuper: boolean) {
  const { default: router } = await import("../routes/usuarios.js");
  const app = express();
  app.use(express.json()); app.use(cookieParser()); app.use("/api/usuarios", router);
  const { signToken } = await import("../lib/auth.js");
  const cookie = `token=${signToken(quem, ["x"], cookieEscola)}`;
  // permissões do chamador: base [+ ajustes se houver escola no token]
  mockDb.select.mockReturnValueOnce(makeQuery(perm("usuarios:manage", ...(comoSuper ? ["admin-escolas:manage"] : []))));
  if (cookieEscola) mockDb.select.mockReturnValueOnce(makeQuery([]));
  mockDb.select.mockReturnValueOnce(makeQuery([alvo(escolaDoAlvo)]));  // usuário-alvo
  mockDb.select.mockReturnValueOnce(makeQuery([]));                    // roles do alvo
  mockDb.select.mockReturnValueOnce(makeQuery(perm("a:view")));        // base do alvo
  mockDb.select.mockReturnValueOnce(makeQuery([]));                    // ajustes do alvo
  return request(app).get("/api/usuarios/alvo").set("Cookie", cookie);
}

beforeEach(async () => {
  vi.clearAllMocks();
  for (const m of [mockDb.select, mockDb.insert, mockDb.update, mockDb.delete]) m.mockReset().mockImplementation(() => makeQuery([]));
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
});

describe("GET /api/usuarios/:id — escola das permissões do alvo", () => {
  it("super admin sem escola no token: usa a escola do alvo", async () => {
    const res = await chamar(undefined, "super", "escola-alvo", true);
    expect(res.status).toBe(200);
    expect(escolasConsultadasPeloAlvo()).toContain("escola-alvo");
  });

  it("super admin com OUTRA escola no token: usa a escola do alvo, não a do token", async () => {
    const res = await chamar("escola-token", "super", "escola-alvo", true);
    expect(res.status).toBe(200);
    expect(escolasConsultadasPeloAlvo()).toContain("escola-alvo");
    // a do token só entrou na checagem de permissões do chamador (1 vez), não no cálculo do alvo
    expect(escolasConsultadasPeloAlvo().filter((e) => e === "escola-token")).toHaveLength(1);
  });

  it("administrador da escola: continua usando a escola do token (= a do alvo)", async () => {
    const res = await chamar("escola-1", "adm", "escola-1", false);
    expect(res.status).toBe(200);
    expect(escolasConsultadasPeloAlvo()).toContain("escola-1");
  });

  it("alvo sem escola: cai na escola do token", async () => {
    const res = await chamar("escola-token", "super", null, true);
    expect(res.status).toBe(200);
    expect(escolasConsultadasPeloAlvo().filter((e) => e === "escola-token")).toHaveLength(2); // chamador + alvo
  });
});
