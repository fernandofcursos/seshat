/**
 * scripts/migrate-escola-id-padrao.sql: valor padrão de escola_id para o código que ainda não informa a escola.
 * (O comportamento no banco foi verificado num Postgres real: com sessão usa a escola da sessão; sem sessão e
 * com uma única escola usa essa escola; com mais de uma escola e sem sessão, falha com 23502.)
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const SQL = readFileSync(path.resolve(__dirname, "../../../../scripts/migrate-escola-id-padrao.sql"), "utf8");

describe("migrate-escola-id-padrao.sql", () => {
  it("é transacional e não apaga nada", () => {
    expect(SQL).toMatch(/^BEGIN;/m);
    expect(SQL).toMatch(/^COMMIT;/m);
    expect(SQL).not.toMatch(/\bDELETE\b|\bTRUNCATE\b|\bDROP\b/i);
  });

  it("usa a escola da sessão e só cai na escola única quando há exatamente uma", () => {
    expect(SQL).toContain("app.current_escola_id");
    expect(SQL).toMatch(/v_total\s*=\s*1/);
  });

  it("recusa atribuir quando há mais de uma escola e nenhuma sessão (erro 23502)", () => {
    expect(SQL).toMatch(/RAISE EXCEPTION[\s\S]*ERRCODE = '23502'/);
  });

  it("define o DEFAULT só onde escola_id é NOT NULL e ainda não tem valor padrão (idempotente)", () => {
    expect(SQL).toMatch(/is_nullable = 'NO'/);
    expect(SQL).toMatch(/column_default IS NULL/);
    expect(SQL).toMatch(/SET DEFAULT escola_id_da_sessao\(\)/);
    expect(SQL).toMatch(/CREATE OR REPLACE FUNCTION escola_id_da_sessao/);
  });
});
