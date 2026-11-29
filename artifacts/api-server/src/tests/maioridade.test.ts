/**
 * Maioridade (18 anos) — helper compartilhado entre o portal do estudante e a troca da própria foto.
 */
import { describe, it, expect } from "vitest";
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

describe("ehEstudanteMenor", () => {
  it("sem role estudante e sem estudante ligado → false, mesmo sem data", () => {
    expect(ehEstudanteMenor({ roles: ["professor"], estudante: null, dataNascimentoUsuario: null }, HOJE)).toBe(false);
  });

  it("role estudante sem estudante ligado usa a data do usuário", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: null, dataNascimentoUsuario: "2010-01-01" }, HOJE)).toBe(true);
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: null, dataNascimentoUsuario: "1990-01-01" }, HOJE)).toBe(false);
  });

  it("estudante ligado sem role estudante também conta", () => {
    expect(ehEstudanteMenor({ roles: [], estudante: { dataNascimento: "2010-01-01" }, dataNascimentoUsuario: "1990-01-01" }, HOJE)).toBe(true);
  });

  it("data do estudante ligado tem prioridade sobre a do usuário", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: { dataNascimento: "1990-01-01" }, dataNascimentoUsuario: "2010-01-01" }, HOJE)).toBe(false);
  });

  it("estudante ligado sem data cai na data do usuário", () => {
    expect(ehEstudanteMenor({ roles: [], estudante: { dataNascimento: null }, dataNascimentoUsuario: "1990-01-01" }, HOJE)).toBe(false);
  });

  it("estudante sem nenhuma data → menor", () => {
    expect(ehEstudanteMenor({ roles: ["estudante"], estudante: { dataNascimento: null }, dataNascimentoUsuario: null }, HOJE)).toBe(true);
  });
});
