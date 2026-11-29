/**
 * Schema do envio de credenciais iniciais: tabela só com ids/status (sem senha) e migração SQL.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const raiz = path.resolve(__dirname, "../../../..");
const ler = (p: string) => readFileSync(path.resolve(raiz, p), "utf8");
const SQL = ler("scripts/migrate-envio-credenciais-iniciais.sql");
const TS = ler("lib/db/src/schema/envios-credenciais-iniciais.ts");
const INDEX = ler("lib/db/src/schema/index.ts");

describe("schema envios_credenciais_iniciais", () => {
  it("declara a tabela e é exportada pelo índice do schema", () => {
    expect(TS).toContain('pgTable("envios_credenciais_iniciais"');
    expect(TS).toContain("enviosCredenciaisIniciaisTable");
    expect(INDEX).toContain('export * from "./envios-credenciais-iniciais";');
  });

  it("guarda só ids, status e código de erro — nenhuma coluna de senha ou e-mail", () => {
    for (const col of ["escola_id", "usuario_id", "enviado_por", "status", "erro_codigo", "criado_em"]) {
      expect(TS).toContain(`"${col}"`);
      expect(SQL).toContain(col);
    }
    expect(TS.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")).not.toMatch(/senha|password|email/i);
    expect(SQL.replace(/--.*$/gm, "")).not.toMatch(/senha_|password|email/i);
  });

  it("migração: idempotente, status restrito, índice, RLS e permissão", () => {
    expect(SQL).toContain("CREATE TABLE IF NOT EXISTS envios_credenciais_iniciais");
    expect(SQL).toMatch(/CHECK \(status IN \('enviado', ?'falhou'\)\)/);
    expect(SQL).toMatch(/CREATE INDEX IF NOT EXISTS idx_envios_cred_usuario[\s\S]*\(usuario_id, criado_em DESC\)/);
    expect(SQL).toContain("ENABLE ROW LEVEL SECURITY");
    expect(SQL).toContain("FORCE ROW LEVEL SECURITY");
    expect(SQL).toContain("DROP POLICY IF EXISTS tenant_isolation");
    expect(SQL).toContain("current_setting('app.current_escola_id', true)::uuid");
    expect(SQL).toMatch(/INSERT INTO permissoes \(recurso, acao\)[\s\S]*'credenciais', ?'enviar'[\s\S]*ON CONFLICT/);
  });

  it("migração: concede credenciais:enviar a quem já tem import:execute", () => {
    expect(SQL).toMatch(/INSERT INTO roles_permissoes/);
    expect(SQL).toMatch(/p\.recurso = 'import' AND p\.acao = 'execute'/);
    expect(SQL).toMatch(/ON CONFLICT DO NOTHING/);
  });
});
