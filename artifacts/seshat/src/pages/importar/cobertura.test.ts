import { describe, it, expect } from "vitest";
import { formatarPercentual, textoResumo } from "./cobertura";

describe("cobertura", () => {
  it("formatarPercentual: 1 casa, vírgula; null → —", () => {
    expect(formatarPercentual(98.7)).toBe("98,7%");
    expect(formatarPercentual(99)).toBe("99,0%");
    expect(formatarPercentual(null)).toBe("—");
  });

  it("textoResumo monta o texto copiado", () => {
    const c = {
      meta: 98, indicadores: [
        { rotulo: "Alunos", gravados: 1234, total: 1250, percentual: 98.7, atingiu: true },
        { rotulo: "Grades", gravados: 0, total: 0, percentual: null, atingiu: false },
      ], motivos: [{ motivo: 'turma "X" não encontrada', quantidade: 16 }],
    };
    expect(textoResumo("Base de alunos", c)).toBe(
      "Importação: Base de alunos\n" +
      "Alunos: 1234/1250 (98,7%) — meta > 98%: atingida\n" +
      "Grades: 0/0 (—) — meta > 98%: não atingida\n" +
      "Motivos:\n" +
      '- 16 × turma "X" não encontrada',
    );
  });

  it("sem motivos → 'Motivos: nenhum'", () => {
    expect(textoResumo("T", { meta: 98, indicadores: [], motivos: [] })).toBe("Importação: T\nMotivos: nenhum");
  });
});
