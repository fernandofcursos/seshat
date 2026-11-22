/**
 * Schema da importação da base de alunos (JSON v1): módulos, sigla de curso e migração SQL.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { MODULOS } from "../../../../lib/db/src/schema/turmas";
import { insertCursoSchema } from "../../../../lib/db/src/schema/cursos";

const SQL = readFileSync(
  path.resolve(__dirname, "../../../../scripts/migrate-importar-base-alunos.sql"),
  "utf8",
);

describe("schema da importação da base de alunos", () => {
  it("MODULOS tem I–VI e Bimestre/Semestre/Anual", () => {
    expect([...MODULOS]).toEqual(["I", "II", "III", "IV", "V", "VI", "Bimestre", "Semestre", "Anual"]);
  });

  it("sigla de curso aceita até 30 caracteres", () => {
    const r = insertCursoSchema.parse({ sigla: "cuidador_infantil", nome: "Cuidador Infantil" });
    expect(r.sigla).toBe("CUIDADOR_INFANTIL");
    expect(() => insertCursoSchema.parse({ sigla: "x".repeat(31), nome: "X" })).toThrow();
  });

  it("migração amplia sigla da turma e o check de módulo", () => {
    expect(SQL).toMatch(/sigla TYPE varchar\(150\)/i);
    expect(SQL).toContain("'Bimestre','Semestre','Anual'");
  });

  it("migração cria índice único parcial da chave do aluno por escola", () => {
    expect(SQL).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS uq_estudantes_chave_importacao\s+ON estudantes \(escola_id, chave_importacao\)\s+WHERE chave_importacao IS NOT NULL AND deletado_em IS NULL/i,
    );
  });

  it.each(["estudante_turmas", "responsaveis", "responsavel_estudantes"])("RLS em %s", (tabela) => {
    expect(SQL).toContain(`'${tabela}'`);
    expect(SQL).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/CREATE POLICY tenant_isolation/);
    expect(SQL).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${tabela}\\b`));
  });

  it("schema Drizzle declara o índice parcial (push-force não o apaga)", () => {
    const fonte = readFileSync(path.resolve(__dirname, "../../../../lib/db/src/schema/estudantes.ts"), "utf8");
    expect(fonte).toMatch(/uniqueIndex\("uq_estudantes_chave_importacao"\)\s*\.on\(t\.escolaId, t\.chaveImportacao\)\s*\.where\(/);
  });
});
