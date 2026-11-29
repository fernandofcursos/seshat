import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

// ── DB mock ──────────────────────────────────────────────────────────────────
const mockDb = {
  select:         vi.fn(() => makeQuery()),
  selectDistinct: vi.fn(() => makeQuery()),
  insert:         vi.fn(() => makeQuery()),
  update:         vi.fn(() => makeQuery()),
  delete:         vi.fn(() => makeQuery()),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable:      { id: "id", emailHash: "emailHash", codigoAcesso: "codigoAcesso", deletadoEm: "deletadoEm", senhaHash: "senhaHash", bloqueadoAte: "bloqueadoAte", tentativasLoginFalhas: "tentativasLoginFalhas", ultimoLoginEm: "ultimoLoginEm", nome: "nome", emailEncrypted: "emailEncrypted", primeiroAcesso: "primeiroAcesso", atualizadoEm: "atualizadoEm", recuperacaoTokenHash: "recuperacaoTokenHash", recuperacaoExpiresAt: "recuperacaoExpiresAt" },
  rolesTable:         { id: "id", nome: "nome" },
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  permissoesTable:    { id: "id", recurso: "recurso", acao: "acao" },
  // tabelas adicionadas para multi-escola
  escolasTable:       { id: "id", nome: "nome", sigla: "sigla" },
  matriculasTable:    { usuarioId: "usuarioId", escolaId: "escolaId", ativo: "ativo", deletadoEm: "deletadoEm" },
  eq:     vi.fn((_a, _b) => "eq"),
  and:    vi.fn((..._args) => "and"),
  isNull: vi.fn((_col) => "isNull"),
  inArray: vi.fn((_col, _vals) => "inArray"),
  ilike:  vi.fn((_col, _val) => "ilike"),
  or:     vi.fn((..._args) => "or"),
  desc:   vi.fn((col) => col),
  asc:    vi.fn((col) => col),
  sql:    vi.fn(),
}));

// ── bcrypt mock ───────────────────────────────────────────────────────────────
vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(),
    hash:    vi.fn(async (_p: string, _r: number) => "$2b$12$hashedpassword"),
  },
}));

// ── crypto mock (descriptografarEmail) ───────────────────────────────────────
vi.mock("../lib/crypto.js", () => ({
  descriptografarEmail: vi.fn(() => "test@example.com"),
  criptografarEmail:    vi.fn(() => Buffer.from("encrypted")),
}));

// ── audit mock ────────────────────────────────────────────────────────────────
vi.mock("../lib/audit.js", () => ({
  registrarAuditoria: vi.fn(),
}));

// ── mailer mock ───────────────────────────────────────────────────────────────
vi.mock("../lib/mailer.js", () => ({
  enviarEmailRecuperacao: vi.fn().mockResolvedValue(undefined),
}));

// ── pino-http mock (avoid logs in tests) ─────────────────────────────────────
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// ── App setup ─────────────────────────────────────────────────────────────────
async function buildApp() {
  const { default: authRouter } = await import("../routes/auth.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", authRouter);
  return app;
}

// ── Fixtures ──────────────────────────────────────────────────────────────────
const USUARIO_FIXTURE = {
  id:                    "user-uuid-1",
  nome:                  "Admin Teste",
  emailHash:             "abc123",
  emailEncrypted:        Buffer.from("encrypted"),
  codigoAcesso:          "ADM001",
  senhaHash:             "$2b$12$realhashedpassword",
  bloqueadoAte:          null,
  tentativasLoginFalhas: 0,
  ultimoLoginEm:         null,
  primeiroAcesso:        false,
  deletadoEm:            null,
};

const ROLE_FIXTURE   = { id: "role-uuid-1", nome: "admin" };
const PERMS_FIXTURE  = [{ recurso: "roles", acao: "manage" }];

const FICTICIO = "pendente.abc123@sem-email.invalid";

describe("e-mail fictício — login e recuperação", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();
  });

  it("login com e-mail fictício retorna 401 genérico sem consultar o banco", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ identificador: " PENDENTE.X@SEM-EMAIL.INVALID ", senha: "qualquer" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Identificador ou senha inválidos" });
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("login por código de usuário com e-mail fictício continua funcionando", async () => {
    const bcrypt = (await import("bcryptjs")).default;
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never);

    mockDb.select.mockReturnValueOnce(makeQuery([{ ...USUARIO_FIXTURE, emailHash: "hash-ficticio" }]));
    mockDb.selectDistinct.mockReturnValueOnce(makeQuery([{ id: "escola-uuid-1", nome: "ETSM", sigla: "ETSM" }]));
    mockDb.update.mockReturnValueOnce(makeQuery([]));
    mockDb.select.mockReturnValueOnce(makeQuery([ROLE_FIXTURE]));
    mockDb.select.mockReturnValueOnce(makeQuery(PERMS_FIXTURE));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ identificador: "adm001", senha: "senhaCorreta123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: USUARIO_FIXTURE.id });
  });

  it("recuperação com e-mail fictício informado: resposta genérica, sem token nem envio", async () => {
    const { enviarEmailRecuperacao } = await import("../lib/mailer.js");
    const res = await request(app)
      .post("/api/auth/solicitar-recuperacao")
      .send({ email: FICTICIO });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mockDb.select).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(enviarEmailRecuperacao).not.toHaveBeenCalled();
  });

  it("recuperação para usuário encontrado com e-mail fictício: não grava token nem envia", async () => {
    const { enviarEmailRecuperacao } = await import("../lib/mailer.js");
    const { descriptografarEmail } = await import("../lib/crypto.js");
    vi.mocked(descriptografarEmail).mockReturnValueOnce(FICTICIO);
    mockDb.select.mockReturnValueOnce(makeQuery([USUARIO_FIXTURE]));

    const res = await request(app)
      .post("/api/auth/solicitar-recuperacao")
      .send({ email: "alguem@real.com" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(enviarEmailRecuperacao).not.toHaveBeenCalled();
  });
});
