/**
 * permissoesEfetivas / buscarPermissoes: (base ∪ conceder) − revogar por role, união entre roles.
 * Ordem das consultas: 1) base (com roleId), 2) ajustes da escola (só com escolaId).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeQuery } from "./helpers/db-mock.js";

const mockDb = { select: vi.fn(() => makeQuery()) };
const eqMock = vi.fn((...a: unknown[]) => ({ eq: a }));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosRolesTable: { usuarioId: "ur.usuarioId", roleId: "ur.roleId" },
  rolesPermissoesTable: { roleId: "rp.roleId", permissaoId: "rp.permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "rpe.escolaId", roleId: "rpe.roleId", permissaoId: "rpe.permissaoId", efeito: "rpe.efeito" },
  permissoesTable: { id: "p.id", recurso: "p.recurso", acao: "p.acao" },
  rolesTable: { id: "r.id", nome: "r.nome" },
  eq: eqMock,
  and: vi.fn((...a: unknown[]) => ({ and: a })),
}));

const base = (roleId: string, recurso: string, acao: string) => ({ roleId, recurso, acao });
const aj = (roleId: string, recurso: string, acao: string, efeito: "conceder" | "revogar") =>
  ({ roleId, recurso, acao, efeito });

function filas(...resultados: unknown[][]) {
  mockDb.select.mockReset();
  for (const r of resultados) mockDb.select.mockImplementationOnce(() => makeQuery(r));
  mockDb.select.mockImplementation(() => makeQuery());
}

describe("permissoesEfetivas", () => {
  beforeEach(async () => {
    eqMock.mockClear();
    const m = await import("../lib/permissions.js");
    m.limparCachePermissoes();
  });

  it("sem ajustes devolve exatamente a base", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view"), base("r1", "b", "manage"), base("r2", "a", "view")], []);
    const r = await permissoesEfetivas("u1", "escola-1");
    expect([...r].sort()).toEqual(["a:view", "b:manage"]);
  });

  it("conceder acrescenta à base", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view")], [aj("r1", "c", "view", "conceder")]);
    expect([...(await permissoesEfetivas("u1", "escola-1"))].sort()).toEqual(["a:view", "c:view"]);
  });

  it("revogar remove da base", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view"), base("r1", "b", "manage")], [aj("r1", "b", "manage", "revogar")]);
    expect(await permissoesEfetivas("u1", "escola-1")).toEqual(["a:view"]);
  });

  it("revogada numa role e concedida por outra do mesmo usuário continua valendo", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas(
      [base("r1", "a", "view"), base("r2", "a", "view")],
      [aj("r1", "a", "view", "revogar")],
    );
    expect(await permissoesEfetivas("u1", "escola-1")).toEqual(["a:view"]);
  });

  it("sem escolaId devolve só a base, ignorando ajustes", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view")], [aj("r1", "a", "view", "revogar")]);
    expect(await permissoesEfetivas("u1", undefined)).toEqual(["a:view"]);
    expect(mockDb.select).toHaveBeenCalledTimes(1);
  });

  it("ajustes de outra escola não entram (a consulta filtra por escolaId)", async () => {
    const { permissoesEfetivas } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view")], []);
    await permissoesEfetivas("u1", "escola-A");
    expect(eqMock).toHaveBeenCalledWith("rpe.escolaId", "escola-A");
  });

  it("cache separa escolas do mesmo usuário", async () => {
    const { buscarPermissoes } = await import("../lib/permissions.js");
    filas(
      [base("r1", "a", "view")], [aj("r1", "a", "view", "revogar")],
      [base("r1", "a", "view")], [],
    );
    expect(await buscarPermissoes("u1", "escola-A")).toEqual([]);
    expect(await buscarPermissoes("u1", "escola-B")).toEqual(["a:view"]);
    expect(await buscarPermissoes("u1", "escola-A")).toEqual([]); // cache, sem nova consulta
    expect(mockDb.select).toHaveBeenCalledTimes(4);
  });

  it("invalidarCachePermissoes limpa todas as escolas do usuário", async () => {
    const { buscarPermissoes, invalidarCachePermissoes } = await import("../lib/permissions.js");
    filas([base("r1", "a", "view")], [], [base("r1", "a", "view")], []);
    await buscarPermissoes("u1", "escola-A");
    await buscarPermissoes("u1", "escola-B");
    expect(mockDb.select).toHaveBeenCalledTimes(4);
    invalidarCachePermissoes("u1");
    filas([base("r1", "a", "view")], [], [base("r1", "a", "view")], []);
    await buscarPermissoes("u1", "escola-A");
    await buscarPermissoes("u1", "escola-B");
    expect(mockDb.select).toHaveBeenCalledTimes(4);
  });
});
