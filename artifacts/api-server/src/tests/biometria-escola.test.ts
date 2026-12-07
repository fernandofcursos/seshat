/**
 * Logins por biometria facial e WebAuthn emitem token com escolaId
 * (matrícula única → ela; várias/nenhuma → usuarios.escola_id; nada → sem escola).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { createCipheriv, randomBytes } from "crypto";
import { makeQuery } from "./helpers/db-mock.js";

const mockDb = {
  select:         vi.fn(() => makeQuery()),
  selectDistinct: vi.fn(() => makeQuery()),
  insert:         vi.fn(() => makeQuery()),
  update:         vi.fn(() => makeQuery()),
  delete:         vi.fn(() => makeQuery()),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: { id: "id", escolaId: "escolaId", emailHash: "emailHash", codigoAcesso: "codigoAcesso", deletadoEm: "deletadoEm" },
  webauthnCredenciaisTable: { id: "id", credentialId: "credentialId", usuarioId: "usuarioId" },
  consentimentosLgpdTable: {},
  rolesTable: { id: "id", nome: "nome" },
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: {},
  permissoesTable: {},
  escolasTable: { id: "id", nome: "nome", sigla: "sigla" },
  matriculasTable: { usuarioId: "usuarioId", escolaId: "escolaId", ativo: "ativo", deletadoEm: "deletadoEm" },
  eq: vi.fn(() => "eq"), and: vi.fn(() => "and"), isNull: vi.fn(() => "isNull"),
}));

process.env.SESSION_SECRET ??= "x".repeat(64);
const CHAVE = Buffer.alloc(32, 7);
vi.mock("../lib/crypto.js", () => ({
  getChaveEncriptacao: () => CHAVE,
  descriptografarEmail: () => "u@test.com",
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailRecuperacao: vi.fn() }));

const permissoesEfetivas = vi.fn(async (_u: string, e?: string) => (e === "escola-revoga" ? ["a:view"] : ["a:view", "b:manage"]));
vi.mock("../lib/permissions.js", () => ({
  permissoesEfetivas: (u: string, e?: string) => permissoesEfetivas(u, e),
  invalidarCachePermissoes: vi.fn(),
}));

vi.mock("@simplewebauthn/server", () => ({
  generateRegistrationOptions: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
  generateAuthenticationOptions: vi.fn(async () => ({ challenge: "ch" })),
  verifyAuthenticationResponse: vi.fn(async () => ({ verified: true, authenticationInfo: { newCounter: 1 } })),
}));

const descriptor = Array.from({ length: 128 }, (_, i) => i / 128);
function cifrar() {
  const iv = randomBytes(16);
  const c = createCipheriv("aes-256-cbc", CHAVE, iv);
  const dados = Buffer.concat([c.update(Buffer.from(new Float32Array(descriptor).buffer)), c.final()]);
  return { dados, iv: iv.toString("base64") };
}

function usuario(escolaId: string | null) {
  const { dados, iv } = cifrar();
  return {
    id: "u1", emailEncrypted: Buffer.from("x"), codigoAcesso: "C1", primeiroAcesso: false,
    bloqueadoAte: null, tentativasLoginFalhas: 0, escolaId,
    biometriaFacialAtivada: true, biometriaFacialDescriptor: dados, biometriaFacialIv: iv,
  };
}

async function app() {
  const { default: router } = await import("../routes/biometria.js");
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api/auth/biometria", router);
  return a;
}

const ROLES = [{ id: "r1", nome: "professor" }];
const esc = (id: string) => ({ id, nome: id, sigla: id });

/** matriculas: escolas das matrículas ativas; homeEscola: usuarios.escola_id */
function cenario(matriculas: ReturnType<typeof esc>[], homeEscola: string | null) {
  mockDb.select.mockReset();
  mockDb.selectDistinct.mockReset();
  mockDb.select.mockImplementationOnce(() => makeQuery([usuario(homeEscola)])); // usuário
  mockDb.selectDistinct.mockImplementation(() => makeQuery(matriculas));
  // Fallback do helper (usuarios.escola_id) e roles: o helper roda antes das roles.
  if (matriculas.length === 0) mockDb.select.mockImplementationOnce(() => makeQuery([{ escolaId: homeEscola }]));
  mockDb.select.mockImplementation(() => makeQuery(ROLES));
}

function escolaDoToken(res: request.Response): string | undefined {
  const cookie = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("token="));
  const tk = cookie!.split(";")[0].split("=")[1];
  return (jwt.decode(tk) as { escolaId?: string }).escolaId;
}

const facial = (a: express.Express) =>
  request(a).post("/api/auth/biometria/facial/login").send({ identificador: "C1", descriptor });
const digital = async (a: express.Express) => {
  // storeChallenge exige passar pelo /digital/login/iniciar
  await request(a).post("/api/auth/biometria/digital/login/iniciar").send({ identificador: "C1" });
  return request(a).post("/api/auth/biometria/digital/login/confirmar").send({ identificador: "C1", credential: { id: "cred" } });
};

function cenarioDigital(matriculas: ReturnType<typeof esc>[], homeEscola: string | null) {
  mockDb.select.mockReset();
  mockDb.selectDistinct.mockReset();
  const u = usuario(homeEscola);
  mockDb.selectDistinct.mockImplementation(() => makeQuery(matriculas));
  // opcoes: usuário, credenciais | confirmar: usuário, credencial, [home], roles
  mockDb.select
    .mockImplementationOnce(() => makeQuery([u]))
    .mockImplementationOnce(() => makeQuery([{ credentialId: "cred" }]))
    .mockImplementationOnce(() => makeQuery([u]))
    .mockImplementationOnce(() => makeQuery([{ id: "c1", credentialId: "cred", publicKey: Buffer.from("k"), counter: 0, nomeDispositivo: "d" }]));
  if (matriculas.length === 0) mockDb.select.mockImplementationOnce(() => makeQuery([{ escolaId: homeEscola }]));
  mockDb.select.mockImplementation(() => makeQuery(ROLES));
}

describe("login biométrico emite token com escolaId", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("facial: uma matrícula → token e permissões com essa escola (revogação aplica)", async () => {
    cenario([esc("escola-revoga")], null);
    const res = await facial(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBe("escola-revoga");
    expect(permissoesEfetivas).toHaveBeenCalledWith("u1", "escola-revoga");
    expect(res.body.permissions).toEqual(["a:view"]);
  });

  it("facial: várias escolas → usa usuarios.escola_id", async () => {
    cenario([esc("e1"), esc("e2")], "e2");
    const res = await facial(await app());
    expect(escolaDoToken(res)).toBe("e2");
    expect(permissoesEfetivas).toHaveBeenCalledWith("u1", "e2");
  });

  it("facial: sem matrícula → usuarios.escola_id", async () => {
    cenario([], "e3");
    const res = await facial(await app());
    expect(escolaDoToken(res)).toBe("e3");
  });

  it("facial: sem escola em lugar nenhum → token sem escolaId", async () => {
    cenario([], null);
    const res = await facial(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBeUndefined();
    expect(permissoesEfetivas).toHaveBeenCalledWith("u1", undefined);
  });

  it("facial: várias escolas e sem escola_id → sem escolaId (como antes)", async () => {
    cenario([esc("e1"), esc("e2")], null);
    const res = await facial(await app());
    expect(escolaDoToken(res)).toBeUndefined();
  });

  it("facial: várias escolas e usuarios.escola_id sem matrícula ativa → sem escolaId", async () => {
    cenario([esc("e1"), esc("e2")], "e9");
    const res = await facial(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBeUndefined();
    expect(permissoesEfetivas).toHaveBeenCalledWith("u1", undefined);
  });

  it("webauthn: várias escolas e usuarios.escola_id sem matrícula ativa → sem escolaId", async () => {
    cenarioDigital([esc("e1"), esc("e2")], "e9");
    const res = await digital(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBeUndefined();
  });

  it("webauthn: uma matrícula → token e permissões com essa escola", async () => {
    cenarioDigital([esc("escola-revoga")], null);
    const res = await digital(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBe("escola-revoga");
    expect(res.body.permissions).toEqual(["a:view"]);
  });

  it("webauthn: várias escolas → usuarios.escola_id", async () => {
    cenarioDigital([esc("e1"), esc("e2")], "e1");
    const res = await digital(await app());
    expect(escolaDoToken(res)).toBe("e1");
  });

  it("webauthn: sem escola → token sem escolaId", async () => {
    cenarioDigital([], null);
    const res = await digital(await app());
    expect(res.status).toBe(200);
    expect(escolaDoToken(res)).toBeUndefined();
  });
});
