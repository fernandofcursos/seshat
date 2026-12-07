/**
 * scripts/migrate-turnos-escola.sql: turnos passam a pertencer a uma escola.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { getTableConfig, turnosTable, insertTurnoSchema } from "@workspace/db";

const SQL = readFileSync(path.resolve(__dirname, "../../../../scripts/migrate-turnos-escola.sql"), "utf8");

describe("migrate-turnos-escola.sql", () => {
  it("é transacional e não apaga dados", () => {
    expect(SQL).toMatch(/^BEGIN;/m);
    expect(SQL).toMatch(/^COMMIT;/m);
    expect(SQL.replace(/ON DELETE/gi, "")).not.toMatch(/\bDELETE\b|\bTRUNCATE\b/i);
    expect(SQL).not.toMatch(/\bDROP\s+TABLE\b|\bDROP\s+COLUMN\b/i);
  });

  it("adiciona escola_id e faz backfill com a escola padrão ou a única escola", () => {
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS escola_id uuid/i);
    expect(SQL).toContain("00000000-0000-0000-0000-000000000001");
    expect(SQL).toMatch(/UPDATE turnos SET escola_id/i);
    expect(SQL).toMatch(/SET NOT NULL/i);
    expect(SQL).toMatch(/REFERENCES escolas\(id\) ON DELETE RESTRICT/);
  });

  it("preenche disciplina_ofertas.escola_id nulo a partir do turno (idempotente)", () => {
    expect(SQL).toMatch(/UPDATE disciplina_ofertas o SET escola_id = t\.escola_id FROM turnos t WHERE o\.turno_id = t\.id AND o\.escola_id IS NULL;/);
    expect(SQL.indexOf("UPDATE disciplina_ofertas")).toBeGreaterThan(SQL.indexOf("SET NOT NULL"));
  });

  it("aborta com 23502 quando há várias escolas e nenhuma padrão", () => {
    expect(SQL).toMatch(/RAISE EXCEPTION[\s\S]*ERRCODE = '23502'/);
  });

  it("procura a FK por tabela/coluna referenciada (qualquer nome) e usa o nome do drizzle-kit", () => {
    expect(SQL).toMatch(/c\.confrelid = 'escolas'::regclass/);
    expect(SQL).toMatch(/c\.conkey = ARRAY\[/);
    expect(SQL).toMatch(/ADD CONSTRAINT turnos_escola_id_escolas_id_fk/);
    expect(SQL).not.toMatch(/turnos_escola_id_fk\b/);
    expect(SQL).toMatch(/pnpm --filter db push/);
  });

  it("descobre a restrição única de nome e a troca por (escola_id, nome)", () => {
    expect(SQL).toMatch(/pg_constraint/);
    expect(SQL).toMatch(/DROP CONSTRAINT/);
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_turnos_escola_nome ON turnos \(escola_id, nome\)/);
  });

  it("habilita e força RLS com a política tenant_isolation e DEFAULT escola_id_da_sessao()", () => {
    expect(SQL).toMatch(/ALTER TABLE turnos ENABLE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/ALTER TABLE turnos FORCE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/DROP POLICY IF EXISTS tenant_isolation ON turnos;\s*CREATE POLICY tenant_isolation ON turnos/);
    expect(SQL).toContain("escola_id = current_setting('app.current_escola_id', true)::uuid");
    expect(SQL).toContain("current_setting('app.is_super_admin', true) = 'true'");
    expect(SQL).toMatch(/USING[\s\S]*WITH CHECK/);
    expect(SQL).toMatch(/ALTER COLUMN escola_id SET DEFAULT escola_id_da_sessao\(\)/);
  });
});

describe("turnosTable (schema Drizzle)", () => {
  it("tem escola_id NOT NULL e índice único (escola_id, nome)", () => {
    const cfg = getTableConfig(turnosTable);
    const escola = cfg.columns.find((c) => c.name === "escola_id");
    expect(escola).toBeDefined();
    expect(escola!.notNull).toBe(true);
    const nome = cfg.columns.find((c) => c.name === "nome");
    expect(nome!.isUnique).toBe(false);
    const idx = cfg.indexes.find((i) => i.config.unique);
    expect(idx?.config.columns.map((c: any) => c.name)).toEqual(["escola_id", "nome"]);
  });

  it("insertTurnoSchema não expõe escolaId", () => {
    expect(Object.keys(insertTurnoSchema.shape)).toEqual(["nome"]);
  });
});
