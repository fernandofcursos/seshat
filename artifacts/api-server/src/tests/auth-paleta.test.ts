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
  usuariosTable:      { id: "id", emailHash: "emailHash", codigoAcesso: "codigoAcesso", deletadoEm: "deletadoEm", senhaHash: "senhaHash", bloqueadoAte: "bloqueadoAte", tentativasLoginFalhas: "tentativasLoginFalhas", ultimoLoginEm: "ultimoLoginEm", nome: "nome", emailEncrypted: "emailEncrypted", primeiroAcesso: "primeiroAcesso", atualizadoEm: "atualizadoEm", recuperacaoTokenHash: "recuperacaoTokenHash", recuperacaoExpiresAt: "recuperacaoExpiresAt", paleta: "paleta" },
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
const USUARIO = {
  id: "user-uuid-1",
  nome: "Admin Teste",
  emailEncrypted: Buffer.from("encrypted"),
  codigoAcesso: "ADM001",
  primeiroAcesso: false,
  paleta: null as string | null,
};
const ROLE = { id: "role-uuid-1", nome: "admin" };
const PERMS = [{ recurso: "roles", acao: "manage" }];

async function tokenValido() {
  const { signToken } = await import("../lib/auth.js");
  return signToken(USUARIO.id, ["admin"]);
}

describe("paletaValida", () => {
  it("aceita os 5 ids", async () => {
    const { paletaValida, PALETA_IDS } = await import("../lib/paletas.js");
    expect([...PALETA_IDS]).toEqual(["floresta", "por-do-sol", "violeta", "rosa", "grafite"]);
    for (const id of PALETA_IDS) expect(paletaValida(id)).toBe(true);
  });
  it("rejeita null, undefined, caixa errada e id desconhecido", async () => {
    const { paletaValida } = await import("../lib/paletas.js");
    for (const v of [null, undefined, "Floresta", "oceano"]) expect(paletaValida(v)).toBe(false);
  });
});

describe("GET /api/auth/me — paleta", () => {
  let app: express.Express;
  beforeEach(async () => { vi.clearAllMocks(); app = await buildApp(); });

  async function getMe(paleta: string | null) {
    mockDb.select.mockReturnValueOnce(makeQuery([{ ...USUARIO, paleta }]));
    mockDb.select.mockReturnValueOnce(makeQuery([ROLE]));
    mockDb.select.mockReturnValueOnce(makeQuery(PERMS));
    return request(app).get("/api/auth/me").set("Cookie", `token=${await tokenValido()}`);
  }

  it("GET /me devolve paleta salva", async () => {
    const res = await getMe("violeta");
    expect(res.status).toBe(200);
    expect(res.body.paleta).toBe("violeta");
  });
  it("GET /me devolve null quando não há paleta", async () => {
    const res = await getMe(null);
    expect(res.status).toBe(200);
    expect(res.body.paleta).toBeNull();
  });
  it("GET /me devolve null quando o banco guarda id fora da lista", async () => {
    const res = await getMe("removida");
    expect(res.status).toBe(200);
    expect(res.body.paleta).toBeNull();
  });
});

describe("PUT /api/auth/me/paleta", () => {
  let app: express.Express;
  beforeEach(async () => { vi.clearAllMocks(); app = await buildApp(); });

  it("aceita um id válido e grava (204)", async () => {
    const res = await request(app).put("/api/auth/me/paleta")
      .set("Cookie", `token=${await tokenValido()}`).send({ paleta: "floresta" });
    expect(res.status).toBe(204);
    expect(mockDb.update).toHaveBeenCalledOnce();
  });
  it("aceita null para voltar ao padrão (204)", async () => {
    const res = await request(app).put("/api/auth/me/paleta")
      .set("Cookie", `token=${await tokenValido()}`).send({ paleta: null });
    expect(res.status).toBe(204);
    expect(mockDb.update).toHaveBeenCalledOnce();
  });

  const invalidos: [string, unknown][] = [
    ["id desconhecido", { paleta: "neon" }],
    ["string vazia", { paleta: "" }],
    ["número", { paleta: 7 }],
    ["objeto", { paleta: {} }],
    ["corpo vazio", {}],
  ];
  it.each(invalidos)("rejeita %s com 400 sem gravar", async (_n, body) => {
    const res = await request(app).put("/api/auth/me/paleta")
      .set("Cookie", `token=${await tokenValido()}`).send(body as object);
    expect(res.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("retorna 401 sem cookie", async () => {
    const res = await request(app).put("/api/auth/me/paleta").send({ paleta: "rosa" });
    expect(res.status).toBe(401);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});
