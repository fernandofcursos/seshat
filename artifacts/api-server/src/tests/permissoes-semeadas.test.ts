/**
 * Toda permissão exigida pelas rotas (requirePermissao) tem que ser semeada por algum script de instalação.
 * Garante que um banco criado do zero (drizzle push + seed-admin + scripts/migrate-* + scripts/seed-modulos.sql)
 * não fique sem a permissão que uma rota exige.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import path from "path";

const RAIZ = path.resolve(__dirname, "../../../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

const EXIGIDAS = new Set<string>();
const ROTAS = path.join(RAIZ, "artifacts/api-server/src/routes");
for (const arq of readdirSync(ROTAS).filter((f) => f.endsWith(".ts"))) {
  for (const m of readFileSync(path.join(ROTAS, arq), "utf8").matchAll(/requirePermissao\(\s*"([a-z_-]+:[a-z_-]+)"/g)) {
    EXIGIDAS.add(m[1]);
  }
}

// Semeadas pelo seed-admin (objetos { recurso: "x", acao: "y" })
const SEMEADAS = new Set<string>();
for (const m of ler("artifacts/api-server/src/scripts/seed-admin.ts").matchAll(/recurso:\s*"([a-z_-]+)",\s*acao:\s*"([a-z_-]+)"/g)) {
  SEMEADAS.add(`${m[1]}:${m[2]}`);
}
// Semeadas por scripts SQL que rodam do zero: pares ('recurso', 'acao') em INSERT INTO permissoes
for (const rel of ["scripts/seed-modulos.sql", "scripts/migrate-multi-tenant.sql", "scripts/migrate-envio-credenciais-iniciais.sql"]) {
  const sql = ler(rel);
  for (const bloco of sql.matchAll(/INSERT INTO permissoes[\s\S]*?(?:ON CONFLICT|;)/g)) {
    for (const m of bloco[0].matchAll(/\(\s*'([a-z_-]+)'\s*,\s*'([a-z_-]+)'/g)) SEMEADAS.add(`${m[1]}:${m[2]}`);
  }
}

describe("permissões semeadas", () => {
  it("o teste encontrou as permissões exigidas pelas rotas", () => {
    expect(EXIGIDAS.size).toBeGreaterThan(20);
  });

  it("toda permissão exigida por uma rota é semeada por algum script de instalação", () => {
    const faltando = [...EXIGIDAS].filter((p) => !SEMEADAS.has(p)).sort();
    expect(faltando).toEqual([]);
  });

  it("seed-modulos.sql é idempotente e transacional", () => {
    const sql = ler("scripts/seed-modulos.sql");
    expect(sql).toMatch(/^BEGIN;/m);
    expect(sql).toMatch(/^COMMIT;/m);
    // a tabela temporária termina com "ON COMMIT DROP"; fora isso, o script não pode apagar nada
    expect(sql.replace(/ON COMMIT DROP/gi, "")).not.toMatch(/\bDELETE\b|\bDROP\b|\bTRUNCATE\b/i);
    const inserts = sql.match(/INSERT INTO /g)?.length ?? 0;
    const conflitos = sql.match(/ON CONFLICT/g)?.length ?? 0;
    expect(conflitos).toBeGreaterThanOrEqual(inserts - 1); // só o INSERT da tabela temporária não tem
  });
});
