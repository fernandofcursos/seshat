/**
 * Maioridade (18 anos) — helper compartilhado entre o portal do estudante e a troca da própria foto.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { calcularIdade, isMaiorDeIdade, ehEstudanteMenor } from "../lib/maioridade.js";

const HOJE = new Date(2026, 10, 29, 10, 0, 0); // 29/11/2026, horário local

describe("calcularIdade", () => {
  it("null/vazio → null", () => {
    expect(calcularIdade(null, HOJE)).toBeNull();
    expect(calcularIdade(undefined, HOJE)).toBeNull();
    expect(calcularIdade("", HOJE)).toBeNull();
  });

  it("faz 18 hoje → 18", () => {
    expect(calcularIdade("2008-11-29", HOJE)).toBe(18);
  });

  it("falta 1 dia para os 18 → 17", () => {
    expect(calcularIdade("2008-11-30", HOJE)).toBe(17);
  });

  it("fez 18 ontem → 18", () => {
    expect(calcularIdade("2008-11-28", HOJE)).toBe(18);
  });

  it("data inválida → null", () => {
    expect(calcularIdade("abc", HOJE)).toBeNull();
    expect(calcularIdade("2008-13-40", HOJE)).toBeNull();
    expect(calcularIdade(new Date("x"), HOJE)).toBeNull();
  });

  it("sem `hoje` usa a data atual", () => {
    const ano = new Date().getFullYear();
    expect(calcularIdade(`${ano - 30}-01-01`)).toBeGreaterThanOrEqual(29);
  });
});

describe("isMaiorDeIdade", () => {
  it("faz 18 hoje → maior", () => {
    expect(isMaiorDeIdade("2008-11-29", HOJE)).toBe(true);
  });

  it("falta 1 dia → menor", () => {
    expect(isMaiorDeIdade("2008-11-30", HOJE)).toBe(false);
  });

  it("null → menor", () => {
    expect(isMaiorDeIdade(null, HOJE)).toBe(false);
  });

  it("adulto → maior", () => {
    expect(isMaiorDeIdade("1990-05-20", HOJE)).toBe(true);
  });
});

describe("calcularIdade — independente do fuso", () => {
  const FUSOS = ["UTC", "America/Sao_Paulo", "Pacific/Auckland"];
  let tzOriginal: string | undefined;
  beforeEach(() => { tzOriginal = process.env.TZ; });
  afterEach(() => { if (tzOriginal === undefined) delete process.env.TZ; else process.env.TZ = tzOriginal; });

  it.each(FUSOS)("%s: limites dos 18 anos em qualquer hora do dia", (tz) => {
    process.env.TZ = tz;
    for (const hora of [0, 1, 12, 22, 23]) {
      const hoje = new Date(2026, 10, 29, hora, 59);
      expect(calcularIdade("2008-11-29", hoje), `${tz} ${hora}h`).toBe(18);
      expect(calcularIdade("2008-11-30", hoje), `${tz} ${hora}h`).toBe(17);
      expect(isMaiorDeIdade("2008-11-29", hoje)).toBe(true);
      expect(isMaiorDeIdade("2008-11-30", hoje)).toBe(false);
    }
  });

  it.each(FUSOS)("%s: Date de data pura (meia-noite UTC) usa o dia do calendário", (tz) => {
    process.env.TZ = tz;
    const hoje = new Date(2026, 10, 29, 12);
    expect(calcularIdade(new Date("2008-11-29"), hoje)).toBe(18);
    expect(calcularIdade(new Date("2008-11-30"), hoje)).toBe(17);
  });

  it.each(FUSOS)("%s: aniversário em 29/02 conta a partir de 01/03 em ano não bissexto", (tz) => {
    process.env.TZ = tz;
    expect(calcularIdade("2008-02-29", new Date(2026, 1, 28, 12))).toBe(17);
    expect(calcularIdade("2008-02-29", new Date(2026, 2, 1, 12))).toBe(18);
  });
});

describe("ehEstudanteMenor — idade só pela data do estudante ligado", () => {
  it("sem role estudante e sem estudante ligado → false (fora da regra)", () => {
    expect(ehEstudanteMenor({ roles: ["professor"], estudante: null }, HOJE)).toBe(false);
  });

  it("role estudante sem estudante ligado → menor", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: null }, HOJE)).toBe(true);
  });

  it("estudante ligado sem data → menor", () => {
    expect(ehEstudanteMenor({ roles: [], estudante: { dataNascimento: null } }, HOJE)).toBe(true);
  });

  it("estudante ligado menor (mesmo sem role estudante) → menor", () => {
    expect(ehEstudanteMenor({ roles: [], estudante: { dataNascimento: "2010-01-01" } }, HOJE)).toBe(true);
  });

  it("estudante ligado adulto → false", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: { dataNascimento: "1990-01-01" } }, HOJE)).toBe(false);
  });

  it("estudante ligado faz 18 hoje → false; falta 1 dia → menor", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: { dataNascimento: "2008-11-29" } }, HOJE)).toBe(false);
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: { dataNascimento: "2008-11-30" } }, HOJE)).toBe(true);
  });
});
