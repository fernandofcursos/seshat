import { describe, it, expect } from "vitest";
import { descreverErroBanco } from "../lib/erro-banco.js";

// Erro do driver pg como o Drizzle entrega: DrizzleQueryError com o erro do pg em `cause`.
const doDrizzle = (pg: Record<string, unknown>) =>
  Object.assign(new Error("Failed query: insert into ... params: Fulano,12345678900"), { cause: pg });

describe("descreverErroBanco", () => {
  it("regra (check) violada: código e nome da regra", () => {
    expect(descreverErroBanco(doDrizzle({ code: "23514", constraint: "ck_turma_modulo", table: "turmas" })))
      .toBe("erro ao gravar (23514: viola a regra ck_turma_modulo)");
  });
  it("valor duplicado: código e nome do índice", () => {
    expect(descreverErroBanco(doDrizzle({ code: "23505", constraint: "uq_turmas_sigla_curso", detail: "Key (sigla)=(X) already exists." })))
      .toBe("erro ao gravar (23505: valor duplicado em uq_turmas_sigla_curso)");
  });
  it("campo obrigatório vazio: código e coluna", () => {
    expect(descreverErroBanco(doDrizzle({ code: "23502", column: "escola_id", table: "turnos" })))
      .toBe("erro ao gravar (23502: campo obrigatório vazio em turnos.escola_id)");
  });
  it("coluna/tabela inexistente: nome tirado da mensagem do pg", () => {
    expect(descreverErroBanco(doDrizzle({ code: "42703", message: 'column "modulo" of relation "turmas" does not exist' })))
      .toBe('erro ao gravar (42703: coluna inexistente — column "modulo" of relation "turmas" does not exist)');
    expect(descreverErroBanco(doDrizzle({ code: "42P01", message: 'relation "responsaveis" does not exist' })))
      .toBe('erro ao gravar (42P01: tabela inexistente — relation "responsaveis" does not exist)');
  });
  it("código conhecido sem nomes extras e código desconhecido", () => {
    expect(descreverErroBanco(doDrizzle({ code: "22001" }))).toBe("erro ao gravar (22001: texto longo demais)");
    expect(descreverErroBanco(doDrizzle({ code: "40P01" }))).toBe("erro ao gravar (40P01)");
  });
  it("erro do pg direto (sem cause) também é lido", () => {
    expect(descreverErroBanco({ code: "23514", constraint: "ck_x" })).toBe("erro ao gravar (23514: viola a regra ck_x)");
  });
  it("sem código: mensagem genérica, sem vazar texto do erro", () => {
    expect(descreverErroBanco(new Error("conexão caiu com Fulano"))).toBe("erro ao gravar");
    expect(descreverErroBanco(undefined, "erro ao consultar")).toBe("erro ao consultar");
  });
  it("nunca inclui detail, valores ou a SQL", () => {
    const texto = descreverErroBanco(doDrizzle({ code: "23505", constraint: "uq_x", detail: "Key (cpf)=(12345678900) already exists." }));
    expect(texto).not.toMatch(/12345678900|Fulano|insert/);
  });
  it("mensagem 42703/42P01 com valor entre aspas simples é descartada", () => {
    expect(descreverErroBanco(doDrizzle({ code: "42703", message: "column 'Fulano' does not exist" })))
      .toBe("erro ao gravar (42703: coluna inexistente)");
  });
});
