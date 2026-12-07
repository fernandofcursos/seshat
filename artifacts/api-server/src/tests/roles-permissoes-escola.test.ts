/**
 * Roles por escola: o administrador da escola grava apenas ajustes (conceder/revogar) da escola do
 * token em roles_permissoes_escola; a base roles_permissoes só é alterada pelo super admin.
 * Usa um banco falso que responde por tabela e filtra pelos `eq` do where, para provar o isolamento
 * entre escolas (token escola-A vs escola-B).
 */
import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { registrarAuditoria } from "../lib/audit.js";
let dbMod: typeof import("@workspace/db");

type Linha = Record<string, unknown>;
type Eq = { c: string; v: unknown };

const T = vi.hoisted(() => ({
  rolesTable: { id: "id", nome: "nome" },
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable: { id: "id", recurso: "recurso", acao: "acao" },
}));

// estado do "banco" de cada teste
const estado = vi.hoisted(() => ({
  roles: [] as Linha[],
  baseDaRole: {} as Record<string, string[]>,
  ajustes: [] as { escolaId: string; roleId: string; chave: string; efeito: string }[],
  chamador: [] as string[],
  catalogo: [] as Linha[],
}));

const par = (chave: string) => {
  const [recurso, acao] = chave.split(":");
  return { recurso, acao };
};
const eqs = (cond: unknown): Eq[] => (Array.isArray(cond) ? (cond as Eq[]).filter(Boolean) : cond ? [cond as Eq] : []);

function fakeSelect() {
  let tabela: unknown;
  let conds: Eq[] = [];
  const joins: unknown[] = [];
  const resolver = (): Linha[] => {
    const val = (c: string) => conds.find((e) => e.c === c)?.v;
    if (tabela === T.rolesTable) {
      const id = val("id");
      return id ? estado.roles.filter((r) => r.id === id) : estado.roles;
    }
    if (tabela === T.permissoesTable) return estado.catalogo;
    if (tabela === T.usuariosRolesTable) {
      return joins.includes(T.rolesPermissoesEscolaTable)
        ? []
        : estado.chamador.map((c) => ({ roleId: "role-chamador", ...par(c) }));
    }
    // sem filtro por roleId devolve as linhas de todas as roles (consulta única, sem N+1)
    if (tabela === T.rolesPermissoesTable) {
      return Object.entries(estado.baseDaRole)
        .filter(([id]) => !val("roleId") || id === val("roleId"))
        .flatMap(([id, chaves]) => chaves.map((c) => ({ roleId: id, ...par(c) })));
    }
    if (tabela === T.rolesPermissoesEscolaTable) {
      return estado.ajustes
        .filter((a) => a.escolaId === val("escolaId") && (!val("roleId") || a.roleId === val("roleId")))
        .map((a) => ({ roleId: a.roleId, ...par(a.chave), efeito: a.efeito }));
    }
    return [];
  };
  const q: Record<string, unknown> = {};
  q.from = (t: unknown) => { tabela = t; return q; };
  q.innerJoin = (t: unknown) => { joins.push(t); return q; };
  q.where = (c: unknown) => { conds = eqs(c); return q; };
  q.orderBy = () => q;
  q.limit = () => q;
  q.then = (ok: (v: unknown) => void, ko: (e: unknown) => void) => Promise.resolve(resolver()).then(ok, ko);
  return q;
}

const valuesSpy = vi.fn();
const deleteWhere = vi.fn();
const mockDb = {
  select: vi.fn(() => fakeSelect()),
  insert: vi.fn(() => ({ values: (v: unknown) => { valuesSpy(v); return Promise.resolve([]); } })),
  update: vi.fn(),
  delete: vi.fn(() => ({
    where: (c: unknown) => {
      deleteWhere(c);
      const conds = eqs(c);
      const val = (k: string) => conds.find((e) => e.c === k)?.v;
      estado.ajustes = estado.ajustes.filter((a) => !(a.escolaId === val("escolaId") && a.roleId === val("roleId")));
      return Promise.resolve([]);
    },
  })),
  // passthrough com rollback: se o callback lança, restaura os ajustes de antes da transação
  transaction: vi.fn(async (fn: (tx: unknown) => unknown) => {
    const antes = [...estado.ajustes];
    try { return await fn(mockDb); } catch (e) { estado.ajustes = antes; throw e; }
  }),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  ...T,
  usuariosTable: {},
  eq: (c: string, v: unknown) => ({ c, v }),
  and: (...a: unknown[]) => a,
}));
vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("pino-http", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const CATALOGO = [
  ["p-roles", "roles:manage"], ["p-usuarios", "usuarios:manage"], ["p-carometro", "carometro:view"],
  ["p-turnos", "turnos:manage"], ["p-ocorr", "ocorrencias:view"], ["p-admin", "admin-escolas:manage"],
].map(([id, chave]) => ({ id, ...par(chave) }));

const BASE = ["roles:manage", "usuarios:manage", "carometro:view"];
const ESCOLA_A = "escola-A";
const ESCOLA_B = "escola-B";

async function cookie(escolaId: string | undefined, userId = "admin-1") {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken(userId, ["administrador_escola"], escolaId)}`;
}

async function buildApp() {
  const { default: rolesRouter } = await import("../routes/roles.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/roles", rolesRouter);
  return app;
}

beforeAll(async () => { dbMod = await import("@workspace/db"); });

describe("roles por escola", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    estado.roles = [{ id: "role-1", nome: "coordenador" }];
    estado.baseDaRole = { "role-1": ["ocorrencias:view"] };
    estado.ajustes = [];
    estado.chamador = [...BASE];
    estado.catalogo = CATALOGO;
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });

  const put = async (permissoes: string[], escolaId: string | null = ESCOLA_A, userId = "admin-1") =>
    request(app).put("/api/roles/role-1/permissoes").set("Cookie", await cookie(escolaId ?? undefined, userId)).send({ permissoes });

  it("administrador da escola grava ajustes e nunca a base", async () => {
    const res = await put(["carometro:view"]); // base tem ocorrencias:view
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, total: 1 });
    expect(mockDb.delete.mock.calls.every((c) => (c as unknown[])[0] === dbMod.rolesPermissoesEscolaTable)).toBe(true);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDb.insert.mock.calls.every((c) => (c as unknown[])[0] === dbMod.rolesPermissoesEscolaTable)).toBe(true);
    expect(valuesSpy).toHaveBeenCalledTimes(1);
    const linhas = valuesSpy.mock.calls[0][0] as Linha[];
    expect(linhas).toHaveLength(2);
    expect(linhas).toContainEqual({ escolaId: ESCOLA_A, roleId: "role-1", permissaoId: "p-carometro", efeito: "conceder", criadoPor: "admin-1" });
    expect(linhas).toContainEqual({ escolaId: ESCOLA_A, roleId: "role-1", permissaoId: "p-ocorr", efeito: "revogar", criadoPor: "admin-1" });
  });

  it("revogar permissão que ele não tem é permitido", async () => {
    // chamador não tem ocorrencias:view, a role tem na base
    const res = await put([]);
    expect(res.status).toBe(200);
    const linhas = valuesSpy.mock.calls[0][0] as Linha[];
    expect(linhas).toEqual([{ escolaId: ESCOLA_A, roleId: "role-1", permissaoId: "p-ocorr", efeito: "revogar", criadoPor: "admin-1" }]);
  });

  it("conceder permissão que ele não tem → 403", async () => {
    const res = await put(["ocorrencias:view", "turnos:manage"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Você não pode conceder a permissão: turnos:manage");
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("conceder admin-escolas:manage → 403", async () => {
    estado.chamador = [...BASE, "turnos:manage"];
    const res = await put(["ocorrencias:view", "admin-escolas:manage"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Você não pode conceder a permissão: admin-escolas:manage");
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it.each([
    ["role privilegiada por nome", { id: "role-1", nome: "administrador_escola" }, ["ocorrencias:view"]],
    ["role administrador", { id: "role-1", nome: "administrador" }, ["ocorrencias:view"]],
    ["role com admin-escolas:manage na base", { id: "role-1", nome: "x" }, ["admin-escolas:manage"]],
  ])("%s → 403", async (_n, role, base) => {
    estado.roles = [role];
    estado.baseDaRole = { "role-1": base };
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Role privilegiada: somente o super admin pode alterar suas permissões");
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("chave desconhecida → 403", async () => {
    const res = await put(["lixo"]);
    expect(res.status).toBe(403);
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("role inexistente → 404", async () => {
    estado.roles = [];
    const res = await put(["carometro:view"]);
    expect(res.status).toBe(404);
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("mesmo conjunto efetivo → 200 e zero inserts", async () => {
    const res = await put(["ocorrencias:view"]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, total: 1 });
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(valuesSpy).not.toHaveBeenCalled();
  });

  it("se o insert falhar, o delete é desfeito e as revogações da escola permanecem", async () => {
    const revogacao = { escolaId: ESCOLA_A, roleId: "role-1", chave: "ocorrencias:view", efeito: "revogar" };
    estado.ajustes = [revogacao]; // efetivo atual: [] (base ocorrencias:view revogada)
    mockDb.insert.mockImplementationOnce(() => ({ values: () => Promise.reject(new Error("falha no insert")) }));
    const res = await put(["carometro:view"]); // delete + insert (conceder carometro, revogar ocorrencias)
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    expect(mockDb.delete).toHaveBeenCalledTimes(1); // o delete rodou, mas foi desfeito
    expect(estado.ajustes).toEqual([revogacao]);
  });

  it("mesmo conjunto efetivo (base + ajuste existente) → 200 e zero inserts", async () => {
    estado.ajustes = [{ escolaId: ESCOLA_A, roleId: "role-1", chave: "carometro:view", efeito: "conceder" }];
    const res = await put(["ocorrencias:view", "carometro:view"]);
    expect(res.status).toBe(200);
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("reenviar permissão já concedida na escola que o chamador não tem → 200", async () => {
    estado.ajustes = [{ escolaId: ESCOLA_A, roleId: "role-1", chave: "turnos:manage", efeito: "conceder" }];
    const res = await put(["ocorrencias:view", "turnos:manage", "carometro:view"]);
    expect(res.status).toBe(200);
    const linhas = valuesSpy.mock.calls[0][0] as Linha[];
    expect(linhas.map((l) => l.permissaoId).sort()).toEqual(["p-carometro", "p-turnos"]);
  });

  it("sem escola no token → 400", async () => {
    const res = await put(["carometro:view"], null);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Contexto de escola não definido.");
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("super admin ainda grava a base", async () => {
    estado.chamador = [...BASE, "admin-escolas:manage"];
    const res = await put(["carometro:view", "turnos:manage"], ESCOLA_A, "super-1");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(mockDb.delete.mock.calls[0][0]).toBe(dbMod.rolesPermissoesTable);
    expect(mockDb.insert.mock.calls[0][0]).toBe(dbMod.rolesPermissoesTable);
    expect(mockDb.delete.mock.calls.some((c) => (c as unknown[])[0] === dbMod.rolesPermissoesEscolaTable)).toBe(false);
  });

  it("limpa o cache de permissões após gravar ajustes", async () => {
    const { buscarPermissoes } = await import("../lib/permissions.js");
    await buscarPermissoes("admin-1", ESCOLA_A); // popula cache
    const antes = mockDb.select.mock.calls.length;
    await buscarPermissoes("admin-1", ESCOLA_A);
    expect(mockDb.select.mock.calls.length).toBe(antes); // cache hit
    await put(["carometro:view"]);
    const depois = mockDb.select.mock.calls.length;
    await buscarPermissoes("admin-1", ESCOLA_A);
    expect(mockDb.select.mock.calls.length).toBeGreaterThan(depois); // cache foi limpo
  });

  it("auditoria do PUT do admin da escola guarda escolaId e as listas concedidas/revogadas", async () => {
    const res = await put(["carometro:view"]); // efetivo atual: ocorrencias:view
    expect(res.status).toBe(200);
    const chamada = vi.mocked(registrarAuditoria).mock.calls.find((c) => c[0].tabela === "roles_permissoes_escola");
    expect(chamada).toBeTruthy();
    expect(chamada![0].registroId).toBe("role-1");
    expect(chamada![0].dadosDepois).toEqual({
      roleId: "role-1", escolaId: ESCOLA_A,
      concedidas: ["carometro:view"], revogadas: ["ocorrencias:view"],
    });
  });

  it("GET /roles não faz uma consulta por role (sem N+1)", async () => {
    const contar = async () => {
      mockDb.select.mockClear();
      const { limparCachePermissoes } = await import("../lib/permissions.js");
      limparCachePermissoes();
      const r = await request(app).get("/api/roles").set("Cookie", await cookie(ESCOLA_A, "adm-a"));
      expect(r.status).toBe(200);
      return { n: mockDb.select.mock.calls.length, body: r.body as { id: string; permissoes: string[] }[] };
    };
    const uma = await contar();
    estado.roles = [{ id: "role-1", nome: "a" }, { id: "role-2", nome: "b" }, { id: "role-3", nome: "c" }, { id: "role-4", nome: "d" }];
    estado.baseDaRole = { "role-1": ["ocorrencias:view"], "role-2": ["carometro:view"], "role-3": [], "role-4": ["turnos:manage"] };
    const quatro = await contar();
    expect(quatro.n).toBe(uma.n);
    expect(quatro.body.map((r) => r.permissoes)).toEqual([["ocorrencias:view"], ["carometro:view"], [], ["turnos:manage"]]);
  });

  describe("isolamento entre escolas", () => {
    beforeEach(() => {
      estado.ajustes = [{ escolaId: ESCOLA_A, roleId: "role-1", chave: "carometro:view", efeito: "conceder" }];
    });

    it("GET /roles do administrador da escola mostra o efetivo da escola A, não o da B", async () => {
      const a = await request(app).get("/api/roles").set("Cookie", await cookie(ESCOLA_A, "adm-a"));
      const b = await request(app).get("/api/roles").set("Cookie", await cookie(ESCOLA_B, "adm-b"));
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect([...a.body[0].permissoes].sort()).toEqual(["carometro:view", "ocorrencias:view"]);
      expect(b.body[0].permissoes).toEqual(["ocorrencias:view"]);
    });

    it("GET /roles/:id idem", async () => {
      const a = await request(app).get("/api/roles/role-1").set("Cookie", await cookie(ESCOLA_A, "adm-a"));
      const b = await request(app).get("/api/roles/role-1").set("Cookie", await cookie(ESCOLA_B, "adm-b"));
      expect([...a.body.permissoes].sort()).toEqual(["carometro:view", "ocorrencias:view"]);
      expect(b.body.permissoes).toEqual(["ocorrencias:view"]);
    });

    it("GET /roles/:id de role privilegiada → 404 para o admin da escola, 200 para o super admin", async () => {
      estado.roles = [{ id: "role-priv", nome: "administrador_escola" }];
      estado.baseDaRole = { "role-priv": ["roles:manage"] };
      const adm = await request(app).get("/api/roles/role-priv").set("Cookie", await cookie(ESCOLA_A, "adm-a"));
      expect(adm.status).toBe(404);
      estado.chamador = [...BASE, "admin-escolas:manage"];
      const { limparCachePermissoes } = await import("../lib/permissions.js");
      limparCachePermissoes();
      const sup = await request(app).get("/api/roles/role-priv").set("Cookie", await cookie(ESCOLA_A, "super-1"));
      expect(sup.status).toBe(200);
    });

    it("violação de unicidade (23505) no insert dos ajustes → 409 com mensagem curta", async () => {
      mockDb.insert.mockImplementationOnce(() => ({
        values: () => Promise.reject(Object.assign(new Error("duplicate key value violates unique constraint \"roles_permissoes_escola_pkey\""), { code: "23505" })),
      }));
      const res = await put(["carometro:view"]);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe("Os ajustes da role foram alterados por outra requisição. Recarregue e tente novamente.");
    });

    it("super admin vê a base, sem ajustes de escola", async () => {
      estado.chamador = [...BASE, "admin-escolas:manage"];
      const r = await request(app).get("/api/roles").set("Cookie", await cookie(ESCOLA_A, "super-1"));
      expect(r.body[0].permissoes).toEqual(["ocorrencias:view"]);
    });

    it("PUT da escola B apaga e insere somente com escolaId B", async () => {
      const res = await put(["ocorrencias:view", "carometro:view"], ESCOLA_B, "adm-b");
      expect(res.status).toBe(200);
      // para B o efetivo atual é só a base: concede carometro:view em B
      const linhas = valuesSpy.mock.calls[0][0] as Linha[];
      expect(linhas.every((l) => l.escolaId === ESCOLA_B)).toBe(true);
      expect(deleteWhere.mock.calls[0][0]).toContainEqual({ c: "escolaId", v: ESCOLA_B });
      expect(deleteWhere.mock.calls[0][0]).toContainEqual({ c: "roleId", v: "role-1" });
    });
  });
});
