/**
 * Cursos: unicidade por escola — UNIQUE(escola_id, sigla) e UNIQUE(escola_id, nome), sem UNIQUE global.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { getTableConfig, cursosTable } from "@workspace/db";

const SQL = readFileSync(path.resolve(__dirname, "../../../../scripts/migrate-cursos-escola-unico.sql"), "utf8");
const SQL_TURNOS = readFileSync(path.resolve(__dirname, "../../../../scripts/migrate-turnos-escola.sql"), "utf8");

describe("schema de cursos", () => {
  const cfg = getTableConfig(cursosTable);
  const colunas = (i: { config: { columns: unknown[] } }) =>
    i.config.columns.map((c) => (c as { name: string }).name);

  it("sigla e nome não têm UNIQUE global", () => {
    for (const col of cfg.columns.filter((c) => ["sigla", "nome"].includes(c.name))) {
      expect(col.isUnique, col.name).toBe(false);
    }
    expect(cfg.uniqueConstraints).toHaveLength(0);
  });

  it("unicidade por (escola_id, sigla) e (escola_id, nome)", () => {
    const unicos = cfg.indexes.filter((i) => i.config.unique).map(colunas);
    expect(unicos).toContainEqual(["escola_id", "sigla"]);
    expect(unicos).toContainEqual(["escola_id", "nome"]);
  });
});

describe("migrate-cursos-escola-unico.sql", () => {
  it("é transacional, idempotente e não apaga dados", () => {
    expect(SQL).toMatch(/^BEGIN;/m);
    expect(SQL).toMatch(/^COMMIT;/m);
    expect(SQL.replace(/ON DELETE/gi, "")).not.toMatch(/\bDELETE\b|\bTRUNCATE\b|\bDROP\s+TABLE\b|\bDROP\s+COLUMN\b/i);
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_cursos_escola_sigla ON cursos \(escola_id, sigla\)/);
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_cursos_escola_nome ON cursos \(escola_id, nome\)/);
  });

  it("remove UNIQUE(sigla) e UNIQUE(nome) descobrindo-os no catálogo", () => {
    expect(SQL).toMatch(/pg_constraint/);
    expect(SQL).toMatch(/DROP CONSTRAINT/);
    expect(SQL).toMatch(/ARRAY\['sigla'\]/);
    expect(SQL).toMatch(/ARRAY\['nome'\]/);
  });

  it("preenche escola_id nulo só quando a escola é inequívoca e cria os índices depois do backfill", () => {
    expect(SQL).toMatch(/UPDATE cursos SET escola_id/i);
    expect(SQL.indexOf("UPDATE cursos")).toBeLessThan(SQL.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS"));
    expect(SQL).toMatch(/app\.is_super_admin/);
  });
});

describe("migrate-turnos-escola.sql: backfill de disciplina_ofertas sob RLS", () => {
  it("liga app.is_super_admin na transação antes do UPDATE de disciplina_ofertas", () => {
    const idx = SQL_TURNOS.indexOf("SELECT set_config('app.is_super_admin','true',true);");
    expect(idx).toBeGreaterThan(-1);
    expect(idx).toBeGreaterThan(SQL_TURNOS.indexOf("BEGIN;"));
    expect(idx).toBeLessThan(SQL_TURNOS.indexOf("UPDATE disciplina_ofertas"));
  });
});
