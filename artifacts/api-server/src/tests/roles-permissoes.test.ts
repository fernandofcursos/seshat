/**
 * PUT /api/roles/:id/permissoes — administrador de escola (sem admin-escolas:manage)
 * pode editar roles não privilegiadas, concedendo apenas permissões que ele próprio tem.
 * Grava só ajustes da escola do token (roles_permissoes_escola); nunca a base.
 */
import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";
let dbMod: typeof import("@workspace/db");

const mockDb = {
  select: vi.fn(() => makeQuery()),
  insert: vi.fn(() => makeQuery()),
  update: vi.fn(() => makeQuery()),
  delete: vi.fn(() => makeQuery()),
  transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(mockDb)),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable:        {},
  rolesTable:           { id: "id", nome: "nome", descricao: "descricao", ativo: "ativo", criadoEm: "criadoEm", atualizadoEm: "atualizadoEm" },
  usuariosRolesTable:   { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable:      { id: "id", recurso: "recurso", acao: "acao", descricao: "descricao" },
  eq:  vi.fn(() => "eq"),
  and: vi.fn(() => "and"),
}));

vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const CATALOGO = [
  { id: "p-roles", recurso: "roles", acao: "manage" },
  { id: "p-usuarios", recurso: "usuarios", acao: "manage" },
  { id: "p-carometro", recurso: "carometro", acao: "view" },
  { id: "p-turnos", recurso: "turnos", acao: "manage" },
  { id: "p-ocorr", recurso: "ocorrencias", acao: "view" },
  { id: "p-admin", recurso: "admin-escolas", acao: "manage" },
];

const par = (chave: string) => {
  const [recurso, acao] = chave.split(":");
  return { recurso, acao };
};

async function buildApp() {
  const { default: rolesRouter } = await import("../routes/roles.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/roles", rolesRouter);
  return app;
}

async function makeAuthCookie(userId = "admin-escola-1") {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken(userId, ["administrador_escola"], "escola-1")}`;
}

interface Cenario {
  chamador: string[];
  role?: { id: string; nome: string } | null;
  permissoesDaRole?: string[];
  ajustes?: { chave: string; efeito: "conceder" | "revogar" }[];
}

/** Enfileira os selects na ordem em que o handler os executa. */
function prepararSelects({ chamador, role, permissoesDaRole = [], ajustes = [] }: Cenario) {
  mockDb.select.mockReturnValueOnce(makeQuery(chamador.map(par))); // base do chamador
  mockDb.select.mockReturnValueOnce(makeQuery([])); // ajustes da escola do chamador
  const superAdmin = chamador.includes("admin-escolas:manage");
  if (!superAdmin) {
    mockDb.select.mockReturnValueOnce(makeQuery(role === null ? [] : [role ?? { id: "role-1", nome: "coordenador" }]));
    if (role !== null) {
      mockDb.select.mockReturnValueOnce(makeQuery(permissoesDaRole.map((c) => ({ roleId: "role-1", ...par(c) }))));
      mockDb.select.mockReturnValueOnce(makeQuery(ajustes.map((a) => ({ roleId: "role-1", ...par(a.chave), efeito: a.efeito }))));
    }
  }
  mockDb.select.mockReturnValueOnce(makeQuery(CATALOGO));
}

const BASE = ["roles:manage", "usuarios:manage"];

beforeAll(async () => { dbMod = await import("@workspace/db"); });

describe("PUT /api/roles/:id/permissoes", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    // descarta respostas pendentes (mockReturnValueOnce) de testes anteriores
    mockDb.select.mockReset().mockImplementation(() => makeQuery());
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  const put = async (permissoes: string[], userId = "admin-escola-1") =>
    request(app).put("/api/roles/role-1/permissoes").set("Cookie", await makeAuthCookie(userId)).send({ permissoes });

  it("administrador de escola salva role comum e recebe 200", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"] });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDb.delete.mock.calls[0][0]).toBe(dbMod.rolesPermissoesEscolaTable);
    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    expect(mockDb.insert.mock.calls[0][0]).toBe(dbMod.rolesPermissoesEscolaTable);
  });

  it("403 para role privilegiada por nome", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"], role: { id: "role-1", nome: "administrador_escola" } });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Role privilegiada: somente o super admin pode alterar suas permissões");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("403 para role que tem admin-escolas:manage mesmo com nome comum", async () => {
    prepararSelects({
      chamador: [...BASE, "carometro:view"],
      role: { id: "role-1", nome: "x" },
      permissoesDaRole: ["admin-escolas:manage"],
    });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Role privilegiada: somente o super admin pode alterar suas permissões");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("403 ao adicionar admin-escolas:manage", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"] });
    const res = await put(["admin-escolas:manage"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("admin-escolas:manage");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("403 ao adicionar permissão que o chamador não tem", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"] });
    const res = await put(["turnos:manage"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("turnos:manage");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("200 ao reenviar permissão que a role já tem e o chamador não tem", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"], permissoesDaRole: ["ocorrencias:view"] });
    const res = await put(["ocorrencias:view", "carometro:view"]);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
  });

  it("403 para chave desconhecida, sem 500", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"] });
    const res = await put(["lixo"]);
    expect(res.status).toBe(403);
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("404 quando a role não existe", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"], role: null });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Role não encontrado");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("super admin mantém comportamento: salva role privilegiada", async () => {
    prepararSelects({ chamador: [...BASE, "admin-escolas:manage"] });
    const res = await put(["admin-escolas:manage", "turnos:manage"], "super-1");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDb.delete.mock.calls[0][0]).toBe(dbMod.rolesPermissoesTable);
  });

  it("200 ao remover permissão que o chamador não tem: grava revogação da escola, não a base", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"], permissoesDaRole: ["ocorrencias:view", "carometro:view"] });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(mockDb.delete.mock.calls.map((c) => c[0])).toEqual([dbMod.rolesPermissoesEscolaTable]);
    expect(mockDb.insert.mock.calls.map((c) => c[0])).toEqual([dbMod.rolesPermissoesEscolaTable]);
  });

  it("200 ao remover permissão que o chamador tem", async () => {
    prepararSelects({ chamador: [...BASE, "carometro:view"], permissoesDaRole: ["carometro:view"] });
    const res = await put([]);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDb.delete.mock.calls[0][0]).toBe(dbMod.rolesPermissoesEscolaTable);
  });

  it("403 para a role administrador (global) para quem não é super admin", async () => {
    prepararSelects({
      chamador: [...BASE, "carometro:view"],
      role: { id: "role-1", nome: "administrador" },
      permissoesDaRole: ["carometro:view"],
    });
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Role privilegiada: somente o super admin pode alterar suas permissões");
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("super admin edita a role administrador e recebe 200", async () => {
    prepararSelects({ chamador: [...BASE, "admin-escolas:manage"] });
    const res = await put(["carometro:view"], "super-2");
    expect(res.status).toBe(200);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
  });

  it("403 sem roles:manage", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([par("usuarios:manage")]));
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await put(["carometro:view"], "sem-roles-1");
    expect(res.status).toBe(403);
    expect(mockDb.delete).not.toHaveBeenCalled();
  });
});
