/**
 * Meu Perfil: quem não tem `usuarios:manage` lê e edita só o próprio cadastro, e só e-mail e data de nascimento.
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


const andMock = vi.fn((...args: unknown[]) => ({ and: args }));
const eqMock = vi.fn((...args: unknown[]) => ({ eq: args }));
const sqlMock = vi.fn((_strings: TemplateStringsArray, ...valores: unknown[]) => ({ sql: valores }));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "nome", "escolaId", "deletadoEm", "dataNascimento", "fotoId", "emailEncrypted", "emailHash", "codigoAcesso"]),
  rolesTable: tabela("roles", ["id", "nome"]),
  usuariosRolesTable: tabela("usuarios_roles", ["usuarioId", "roleId"]),
  permissoesTable: tabela("permissoes", ["id", "recurso", "acao"]),
  rolesPermissoesTable: tabela("roles_permissoes", ["roleId", "permissaoId"]),
  rolesPermissoesEscolaTable: tabela("roles_permissoes_escola", ["escolaId", "roleId", "permissaoId", "efeito"]),
  estudantesTable: tabela("estudantes", ["id", "usuarioId", "fotoId", "deletadoEm"]),
  estudanteEmailsTable: tabela("estudante_emails"),
  responsaveisEstudantesTable: tabela("responsaveis_estudantes"),
  eq: (...args: unknown[]) => eqMock(...args), isNull: vi.fn(() => "isNull"), isNotNull: vi.fn(() => "isNotNull"),
  and: (...args: unknown[]) => andMock(...args), ne: vi.fn(() => "ne"),
  inArray: vi.fn(() => "inArray"),
  ilike: vi.fn(() => "ilike"), or: vi.fn(() => "or"),
  sql: (s: TemplateStringsArray, ...v: unknown[]) => sqlMock(s, ...v),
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
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn(() => Promise.resolve()) }));
vi.mock("../lib/importar-base-alunos/importar.js", () => ({ ligarResponsavelAoUsuario: vi.fn() }));
vi.mock("../lib/importar-base-alunos/repositorio-drizzle.js", () => ({ criarRepositorioDrizzle: vi.fn() }));

// "Criptografia" reversível para o teste: enc:<email> ↔ <email>
vi.mock("../lib/crypto.js", () => ({
  criptografarFoto: vi.fn(), descriptografarFoto: vi.fn(), verificarIntegridade: vi.fn(),
  criptografarEmail: vi.fn((v: string) => `enc:${v}`),
  descriptografarEmail: vi.fn((v: string) => String(v).replace(/^enc:/, "")),
}));

const PERM = [{ recurso: "usuarios", acao: "manage" }];
const CRIADO = new Date("2026-01-01T00:00:00Z");
const FICTICIO = "pendente.0123456789abcdef@sem-email.invalid";
const MSG_CAMPOS = "Você só pode alterar seu e-mail e sua data de nascimento.";

const usuario = (id: string, nome: string, email: string, extra: Record<string, unknown> = {}) => ({
  id, nome, dataNascimento: null, emailEncrypted: `enc:${email}`, codigoAcesso: `cod-${id}`,
  primeiroAcesso: false, fotoId: null, fotoStorageKey: null, fotoDados: null,
  bloqueadoAte: null, ultimoLoginEm: null, criadoEm: CRIADO, escolaId: "escola-1", deletadoEm: null, ...extra,
});

async function buildApp() {
  const { default: router } = await import("../routes/usuarios.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/usuarios", router);
  return app;
}

async function cookieDe(id: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken(id, ["professor"], "escola-1")}`;
}

let app: express.Express;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.resetModules(); // zera o estado do rate limit entre testes
  for (const m of [mockDb.select, mockDb.insert, mockDb.update, mockDb.delete]) {
    m.mockReset();
    m.mockImplementation(() => makeQuery([]));
  }
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
  app = await buildApp();
});

/** Select de permissões sem `usuarios:manage` (professor comum). */
const semManage = () => mockDb.select.mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])); // base + ajustes da escola

describe("Meu Perfil — GET /api/usuarios/:id sem usuarios:manage", () => {
  it("próprio id → 200 com e-mail fictício mascarado", async () => {
    semManage();
    mockDb.select
      .mockReturnValueOnce(makeQuery([usuario("p1", "Prof", FICTICIO)]))
      .mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([])).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/usuarios/p1").set("Cookie", await cookieDe("p1"));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "p1", email: "", emailPendente: true });
    expect(JSON.stringify(res.body)).not.toContain("sem-email.invalid");
  });

  it("id de outro usuário → 403 sem consultar o cadastro", async () => {
    semManage();
    const res = await request(app).get("/api/usuarios/outro").set("Cookie", await cookieDe("p1"));
    expect(res.status).toBe(403);
    expect(mockDb.select).toHaveBeenCalledTimes(2);
  });

  it("sem login → 401", async () => {
    const res = await request(app).get("/api/usuarios/p1");
    expect(res.status).toBe(401);
  });
});

describe("Meu Perfil — PUT /api/usuarios/:id sem usuarios:manage", () => {
  it("id de outro usuário → 403 sem atualizar", async () => {
    semManage();
    const res = await request(app).put("/api/usuarios/outro").set("Cookie", await cookieDe("p1")).send({ email: "x@real.com" });
    expect(res.status).toBe(403);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("próprio id + email → 200", async () => {
    semManage();
    mockDb.select.mockReturnValueOnce(makeQuery([])); // unicidade
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", "novo@real.com")]));
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ email: "Novo@Real.com" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "p1", email: "novo@real.com", emailPendente: false });
  });

  it("próprio id + dataNascimento → 200", async () => {
    semManage();
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", "a@real.com", { dataNascimento: "1990-05-20" })]));
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ dataNascimento: "1990-05-20" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "p1", dataNascimento: "1990-05-20" });
  });

  it("próprio id + nome → 403 com mensagem, sem atualizar", async () => {
    semManage();
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ nome: "x" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_CAMPOS });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("próprio id + primeiroAcesso → 403, sem atualizar", async () => {
    semManage();
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ primeiroAcesso: false });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: MSG_CAMPOS });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("próprio id + e-mail e campo extra → 403 (nada é ignorado em silêncio)", async () => {
    semManage();
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ email: "a@real.com", foto: "x" });
    expect(res.status).toBe(403);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("próprio id + e-mail fictício → 400", async () => {
    semManage();
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1"))
      .send({ email: "pendente.x@sem-email.invalid" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Informe um e-mail real" });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("sem login → 401", async () => {
    const res = await request(app).put("/api/usuarios/p1").send({ email: "a@real.com" });
    expect(res.status).toBe(401);
  });
});

describe("Meu Perfil — quem tem usuarios:manage segue sem restrição", () => {
  it("GET de outro id → 200", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([usuario("u1", "Ana", "ana@real.com")]));
    const res = await request(app).get("/api/usuarios/u1").set("Cookie", await cookieDe("admin-1"));
    expect(res.status).toBe(200);
  });

  it("PUT de outro id alterando nome → 200", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("u1", "Ana Nova", "ana@real.com")]));
    const res = await request(app).put("/api/usuarios/u1").set("Cookie", await cookieDe("admin-1")).send({ nome: "Ana Nova" });
    expect(res.status).toBe(200);
    expect(res.body.nome).toBe("Ana Nova");
  });

  it("PUT no próprio id alterando nome e primeiroAcesso → 200", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("admin-1", "Admin Novo", "adm@real.com")]));
    const res = await request(app).put("/api/usuarios/admin-1").set("Cookie", await cookieDe("admin-1"))
      .send({ nome: "Admin Novo", primeiroAcesso: false });
    expect(res.status).toBe(200);
  });
});

describe("Meu Perfil — proteções adicionais", () => {
  it("próprio id + e-mail já usado por outro → 409 sem atualizar", async () => {
    semManage();
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: "outro" }]));
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ email: "usado@real.com" });
    expect(res.status).toBe(409);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("GET e PUT próprios aplicam o filtro de escola", async () => {
    semManage();
    mockDb.select.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", "a@real.com")]));
    await request(app).get("/api/usuarios/p1").set("Cookie", await cookieDe("p1"));
    expect(eqMock).toHaveBeenCalledWith("usuarios.escolaId", "escola-1");
    eqMock.mockClear();
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", "a@real.com")]));
    await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ dataNascimento: "1990-05-20" });
    expect(eqMock).toHaveBeenCalledWith("usuarios.escolaId", "escola-1");
  });

  it.each([['{"__proto__":{}}'], ["[]"]])("corpo %s de não gestor → 403", async (corpo) => {
    semManage();
    const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1"))
      .set("Content-Type", "application/json").send(corpo);
    expect(res.status).toBe(403);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});

describe("Meu Perfil — rate limit de troca de e-mail", () => {
  const trocar = async (n: number) => {
    semManage();
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", `n${n}@real.com`)]));
    return request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ email: `n${n}@real.com` });
  };

  it("5 trocas passam e a 6ª → 429", async () => {
    for (let i = 1; i <= 5; i++) expect((await trocar(i)).status).toBe(200);
    const res = await trocar(6);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: "Muitas tentativas de alterar o e-mail. Tente novamente em 1 hora." });
  });

  it("dataNascimento sem e-mail nunca é limitado nem contado", async () => {
    for (let i = 0; i < 8; i++) {
      mockDb.update.mockReturnValueOnce(makeQuery([usuario("p1", "Prof", "a@real.com")]));
      const res = await request(app).put("/api/usuarios/p1").set("Cookie", await cookieDe("p1")).send({ dataNascimento: "1990-05-20" });
      expect(res.status).toBe(200);
    }
    expect((await trocar(1)).status).toBe(200);
  });

  it("gestor nunca é limitado", async () => {
    for (let i = 0; i < 8; i++) {
      if (i === 0) mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([])); // permissões ficam em cache
      mockDb.select.mockReturnValueOnce(makeQuery([]));
      mockDb.update.mockReturnValueOnce(makeQuery([usuario("u1", "Ana", `m${i}@real.com`)]));
      const res = await request(app).put("/api/usuarios/u1").set("Cookie", await cookieDe("admin-1")).send({ email: `m${i}@real.com` });
      expect(res.status).toBe(200);
    }
  });
});
