/**
 * scripts/migrate-roles-permissoes-escola.sql: ajustes de permissões por escola (conceder/revogar) sobre a base global.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { getTableConfig, rolesPermissoesEscolaTable } from "@workspace/db";

const SQL = readFileSync(path.resolve(__dirname, "../../../../scripts/migrate-roles-permissoes-escola.sql"), "utf8");

describe("migrate-roles-permissoes-escola.sql", () => {
  it("é transacional e não apaga nada", () => {
    expect(SQL).toMatch(/^BEGIN;/m);
    expect(SQL).toMatch(/^COMMIT;/m);
    // "ON DELETE ..." das FKs não conta: só comandos DELETE/TRUNCATE.
    expect(SQL.replace(/ON DELETE/gi, "")).not.toMatch(/\bDELETE\b|\bTRUNCATE\b/i);
    // O único DROP permitido é de POLICY (idempotência da política).
    const drops = SQL.match(/\bDROP\s+\w+/gi) ?? [];
    for (const d of drops) expect(d).toMatch(/DROP\s+POLICY/i);
  });

  it("cria a tabela com PK composta e CHECK de efeito", () => {
    expect(SQL).toMatch(/PRIMARY KEY \(escola_id, role_id, permissao_id\)/);
    expect(SQL).toMatch(/CHECK \(efeito IN \('conceder',\s*'revogar'\)\)/);
    expect(SQL).toMatch(/REFERENCES escolas\(id\) ON DELETE RESTRICT/);
    expect(SQL).toMatch(/REFERENCES roles\(id\) ON DELETE CASCADE/);
    expect(SQL).toMatch(/REFERENCES permissoes\(id\) ON DELETE CASCADE/);
  });

  it("habilita e força RLS com a política tenant_isolation", () => {
    expect(SQL).toMatch(/ALTER TABLE roles_permissoes_escola ENABLE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/ALTER TABLE roles_permissoes_escola FORCE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/CREATE POLICY tenant_isolation ON roles_permissoes_escola/);
    expect(SQL).toContain("escola_id = current_setting('app.current_escola_id', true)::uuid");
    expect(SQL).toContain("current_setting('app.is_super_admin', true) = 'true'");
    expect(SQL).toMatch(/USING[\s\S]*WITH CHECK/);
  });

  it("usa DEFAULT escola_id_da_sessao()", () => {
    expect(SQL).toMatch(/escola_id\s+uuid NOT NULL DEFAULT escola_id_da_sessao\(\)/);
  });

  it("traz o aviso de rodar antes do push do drizzle", () => {
    expect(SQL).toMatch(/Rodar ANTES de `pnpm --filter db push`/);
  });

  it("é idempotente", () => {
    expect(SQL).toMatch(/CREATE TABLE IF NOT EXISTS roles_permissoes_escola/);
    expect(SQL).toMatch(/DROP POLICY IF EXISTS tenant_isolation ON roles_permissoes_escola;\s*CREATE POLICY tenant_isolation/);
  });
});

describe("rolesPermissoesEscolaTable (schema Drizzle)", () => {
  it("exporta as colunas esperadas", () => {
    const cols: string[] = getTableConfig(rolesPermissoesEscolaTable).columns.map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["escola_id", "role_id", "permissao_id", "efeito", "criado_por", "criado_em"]));
  });

  it("declara o CHECK de efeito igual ao SQL", () => {
    const checks = getTableConfig(rolesPermissoesEscolaTable).checks;
    expect(checks.map((c) => c.name)).toContain("roles_permissoes_escola_efeito_check");
  });
});
