/**
 * withTenant: o Postgres não aceita parâmetro em SET ("syntax error at or near $1");
 * o contexto do tenant deve ir por set_config(..., true).
 */
import { describe, it, expect, vi } from "vitest";

type Consulta = { texto: string; params: unknown[] };
const executadas: Consulta[] = [];

vi.mock("@workspace/db", () => ({
  // sql`...` simulado: guarda o texto com $n no lugar de cada parâmetro
  sql: (partes: TemplateStringsArray, ...params: unknown[]): Consulta => ({
    texto: partes.reduce((acc, p, i) => acc + (i > 0 ? "$" + i : "") + p, ""),
    params,
  }),
  db: {
    transaction: async (fn: (tx: unknown) => unknown) =>
      fn({ execute: async (q: Consulta) => { executadas.push(q); } }),
  },
}));

describe("withTenant", () => {
  it("define o tenant com set_config parametrizado, nunca SET com $1", async () => {
    const { withTenant } = await import("../middleware/tenant.js");
    await withTenant("escola-1", async () => null);
    expect(executadas.some((q) => /set_config\('app\.current_escola_id', \$1, true\)/.test(q.texto) && q.params[0] === "escola-1")).toBe(true);
    expect(executadas.every((q) => !/^\s*SET\b.*\$\d/i.test(q.texto))).toBe(true);
  });
});
