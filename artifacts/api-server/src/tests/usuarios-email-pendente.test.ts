/**
 * Usuários com e-mail fictício ("e-mail pendente"):
 * - GET /api/usuarios e GET /api/usuarios/:id marcam `emailPendente` e nunca devolvem o endereço fictício;
 * - filtro `emailPendente=true` restringe a listagem (e o total) aos pendentes do escopo;
 * - PUT/POST recusam e-mail fictício enviado pelo cliente; e-mail real substitui o fictício;
 * - resetar senha de pendente não tenta enviar e-mail e responde `semEmail: true`.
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

const inArrayMock = vi.fn((...args: unknown[]) => ({ inArray: args }));

/** Query que registra o argumento de `where`. */
function comWhere(result: unknown[], registro: unknown[]) {
  const q = makeQuery(result) as Record<string, unknown>;
  q.where = (w: unknown) => { registro.push(w); return q; };
  return q;
}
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
  inArray: (...args: unknown[]) => inArrayMock(...args),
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

async function cookie() {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("admin-1", ["admin"], "escola-1")}`;
}

let app: express.Express;
beforeEach(async () => {
  vi.clearAllMocks();
  for (const m of [mockDb.select, mockDb.insert, mockDb.update, mockDb.delete]) {
    m.mockReset();
    m.mockImplementation(() => makeQuery([]));
  }
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
  app = await buildApp();
});

describe("GET /api/usuarios — emailPendente", () => {
  it("marca emailPendente e devolve email vazio para o fictício", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 2 }]))
      .mockReturnValueOnce(makeQuery([usuario("u1", "Ana", "ana@real.com"), usuario("u2", "Bruno", FICTICIO)]));

    const res = await request(app).get("/api/usuarios").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    const [a, b] = res.body.itens;
    expect(a).toMatchObject({ id: "u1", email: "ana@real.com", emailPendente: false });
    expect(b).toMatchObject({ id: "u2", email: "", emailPendente: true });
    expect(JSON.stringify(res.body)).not.toContain("sem-email.invalid");
  });

  it("filtro emailPendente=true restringe aos pendentes do escopo e conta certo", async () => {
    const wheres: unknown[] = [];
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([ // escopo: id + emailEncrypted
        { id: "u1", emailEncrypted: "enc:ana@real.com" },
        { id: "u2", emailEncrypted: `enc:${FICTICIO}` },
        { id: "u3", emailEncrypted: "enc:PENDENTE.FFFF@SEM-EMAIL.INVALID" },
      ]))
      .mockReturnValueOnce(comWhere([{ total: 2 }], wheres))
      .mockReturnValueOnce(comWhere([usuario("u2", "Bruno", FICTICIO), usuario("u3", "Carla", "pendente.ffff@sem-email.invalid")], wheres));

    const res = await request(app).get("/api/usuarios?emailPendente=true").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.itens.map((u: { id: string }) => u.id)).toEqual(["u2", "u3"]);
    expect(res.body.itens.every((u: { emailPendente: boolean; email: string }) => u.emailPendente && u.email === "")).toBe(true);

    // count e página filtram pelos ids pendentes
    expect(wheres).toHaveLength(2);
    for (const w of wheres) expect(JSON.stringify(w)).toContain(JSON.stringify({ inArray: ["usuarios.id", ["u2", "u3"]] }));
  });

  it("filtro emailPendente=true sem pendentes → vazio, sem consultar count nem página", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ id: "u1", emailEncrypted: "enc:ana@real.com" }]));

    const res = await request(app).get("/api/usuarios?emailPendente=true&porPagina=10").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 10 });
    expect(mockDb.select).toHaveBeenCalledTimes(3);
  });

  it("emailPendente=false não filtra", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ total: 0 }]))
      .mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/usuarios?emailPendente=false").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(mockDb.select).toHaveBeenCalledTimes(4);
  });

  it("emailPendente inválido → 400 em português", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).get("/api/usuarios?emailPendente=sim").set("Cookie", await cookie());
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("O parâmetro 'emailPendente' deve ser 'true' ou 'false'.");
  });
});

describe("GET /api/usuarios?emailPendente=true — escopo, busca e paginação", () => {
  it("a varredura do escopo usa o mesmo escopo (escola + busca) e a página respeita pagina>1", async () => {
    const wheres: unknown[] = [];
    const reg: Record<string, unknown[]> = {};
    const pagina = comWhere([usuario("u7", "Ana Sete", FICTICIO)], wheres) as Record<string, unknown>;
    pagina.limit = (...a: unknown[]) => { reg.limit = a; return pagina; };
    pagina.offset = (...a: unknown[]) => { reg.offset = a; return pagina; };
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(comWhere(
        Array.from({ length: 7 }, (_, i) => ({ id: `u${i + 1}`, emailEncrypted: `enc:${i % 2 === 0 ? FICTICIO : "x@real.com"}` })),
        wheres,
      ))
      .mockReturnValueOnce(comWhere([{ total: 4 }], wheres))
      .mockReturnValueOnce(pagina);

    const res = await request(app).get("/api/usuarios?emailPendente=true&busca=ana&pagina=2&porPagina=3")
      .set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 4, pagina: 2, porPagina: 3 });
    expect(res.body.itens).toEqual([expect.objectContaining({ id: "u7", email: "", emailPendente: true })]);
    expect(reg.limit).toEqual([3]);
    expect(reg.offset).toEqual([3]);

    const [escopo, contagem, paginaWhere] = wheres.map((w) => JSON.stringify(w));
    // escopo: escola do chamador + busca, sem filtro de ids
    expect(escopo).toContain(JSON.stringify({ eq: ["usuarios.escolaId", "escola-1"] }));
    expect(escopo).toContain(JSON.stringify({ sql: ["usuarios.nome", "%ana%"] }));
    expect(escopo).not.toContain("inArray");
    // count e página: o mesmo escopo + ids pendentes (u1, u3, u5, u7)
    for (const w of [contagem, paginaWhere]) {
      expect(w).toContain(escopo);
      expect(w).toContain(JSON.stringify({ inArray: ["usuarios.id", ["u1", "u3", "u5", "u7"]] }));
    }
  });
});

describe("GET /api/usuarios/:id — emailPendente", () => {
  it("pendente → email vazio e emailPendente true", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([usuario("u2", "Bruno", FICTICIO)]))
      .mockReturnValueOnce(makeQuery([])) // roles
      .mockReturnValueOnce(makeQuery([])) // permissões
      .mockReturnValueOnce(makeQuery([])); // estudante (foto)
    const res = await request(app).get("/api/usuarios/u2").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "u2", email: "", emailPendente: true });
  });

  it("e-mail real → devolvido e emailPendente false", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([usuario("u1", "Ana", "ana@real.com")]));
    const res = await request(app).get("/api/usuarios/u1").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "u1", email: "ana@real.com", emailPendente: false });
  });
});

describe("PUT /api/usuarios/:id — e-mail fictício", () => {
  it("e-mail fictício enviado pelo cliente → 400 'Informe um e-mail real'", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).put("/api/usuarios/u2").set("Cookie", await cookie())
      .send({ email: "Pendente.ABC@Sem-Email.Invalid" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Informe um e-mail real" });
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("e-mail real em usuário pendente → 200, substitui o fictício e emailPendente false", async () => {
    const sets: unknown[] = [];
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([])); // conflito de unicidade: nenhum
    mockDb.update.mockImplementationOnce(() => {
      const q = makeQuery([usuario("u2", "Bruno", "bruno@real.com")]) as Record<string, unknown>;
      q.set = (v: unknown) => { sets.push(v); return q; };
      return q;
    });
    const res = await request(app).put("/api/usuarios/u2").set("Cookie", await cookie())
      .send({ email: "Bruno@Real.com" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "u2", email: "bruno@real.com", emailPendente: false });
    expect(sets[0]).toMatchObject({ emailEncrypted: "enc:bruno@real.com" });
  });

  it("resposta do PUT não devolve o fictício (atualização sem trocar e-mail)", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("u2", "Bruno Novo", FICTICIO)]));
    const res = await request(app).put("/api/usuarios/u2").set("Cookie", await cookie())
      .send({ nome: "Bruno Novo", email: "" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "", emailPendente: true });
  });
});

describe("POST /api/usuarios — e-mail fictício", () => {
  it("e-mail fictício → 400 'Informe um e-mail real' sem inserir", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    const res = await request(app).post("/api/usuarios").set("Cookie", await cookie())
      .send({ email: FICTICIO, nome: "X" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Informe um e-mail real" });
    expect(mockDb.insert).not.toHaveBeenCalled();
  });
});

describe("POST /api/usuarios/:id/resetar-senha", () => {
  it("usuário pendente → semEmail true e não envia e-mail", async () => {
    const { enviarEmailBoasVindas } = await import("../lib/mailer.js");
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("u2", "Bruno", FICTICIO)]));
    const res = await request(app).post("/api/usuarios/u2/resetar-senha").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, semEmail: true });
    expect(typeof res.body.senhaGerada).toBe("string");
    expect(enviarEmailBoasVindas).not.toHaveBeenCalled();
  });

  it("usuário com e-mail real → semEmail false e envia", async () => {
    const { enviarEmailBoasVindas } = await import("../lib/mailer.js");
    mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]));
    mockDb.update.mockReturnValueOnce(makeQuery([usuario("u1", "Ana", "ana@real.com")]));
    const res = await request(app).post("/api/usuarios/u1/resetar-senha").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, semEmail: false });
    expect(enviarEmailBoasVindas).toHaveBeenCalledWith("ana@real.com", "cod-u1", res.body.senhaGerada, "Ana");
  });
});

describe("GET /api/usuarios/responsaveis — e-mail fictício", () => {
  it("não devolve o endereço fictício nem casa a busca com ele", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ id: "role-pai" }]))
      .mockReturnValueOnce(makeQuery([{ usuarioId: "u2" }]))
      .mockReturnValueOnce(makeQuery([{ id: "u2", nome: "Bruno", codigoAcesso: "C2", emailEncrypted: `enc:${FICTICIO}` }]));
    const res = await request(app).get("/api/usuarios/responsaveis").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: "u2", nome: "Bruno", codigoAcesso: "C2", email: "", emailPendente: true }]);

    mockDb.select
      .mockReturnValueOnce(makeQuery([{ id: "role-pai" }]))
      .mockReturnValueOnce(makeQuery([{ usuarioId: "u2" }]))
      .mockReturnValueOnce(makeQuery([{ id: "u2", nome: "Bruno", codigoAcesso: "C2", emailEncrypted: `enc:${FICTICIO}` }]));
    const busca = await request(app).get("/api/usuarios/responsaveis?q=sem-email").set("Cookie", await cookie());
    expect(busca.body).toEqual([]);
  });
});
