/**
 * Regras puras da importação da base de alunos (JSON v1) e validação do contrato.
 */
import { describe, it, expect } from "vitest";
import {
  mesclar, unirTelefones, mapearModulo, registroCandidato, sha256, hashCpf, mascararCpf,
} from "../lib/importar-base-alunos/regras.js";
import { MODULOS_TURMA } from "../lib/importar-base-alunos/regras.js";
import { contratoV1Schema } from "../lib/importar-base-alunos/contrato.js";
import { MODULOS } from "../../../../lib/db/src/schema/turmas";

it("MODULOS_TURMA acompanha MODULOS do schema", () => {
  expect([...MODULOS_TURMA]).toEqual([...MODULOS]);
});

describe("mesclar", () => {
  it("null não sobrescreve; não-nulo diferente substitui", () => {
    expect(mesclar({ nome: "A", sexo: "F" }, { nome: null, sexo: "M" })).toEqual({ sexo: "M" });
  });
  it("texto vazio não sobrescreve", () => {
    expect(mesclar({ nome: "A" }, { nome: "" })).toEqual({});
  });
  it("valor igual não gera patch", () => {
    expect(mesclar({ nome: "A" }, { nome: "A" })).toEqual({});
  });
  it("preenche campo que estava vazio", () => {
    expect(mesclar({ nome: "A", anee: null as string | null }, { anee: "NÃO" })).toEqual({ anee: "NÃO" });
  });
});

describe("unirTelefones", () => {
  it("acrescenta só telefones com dígitos novos, mantendo a ordem atual", () => {
    expect(unirTelefones(["61 99999-0000"], ["(61) 99999-0000", "61 3333-4444"]))
      .toEqual(["61 99999-0000", "61 3333-4444"]);
  });
  it("null + null = lista vazia", () => {
    expect(unirTelefones(null, null)).toEqual([]);
  });
  it("nunca remove os existentes", () => {
    expect(unirTelefones(["1", "2"], [])).toEqual(["1", "2"]);
  });
});

describe("mapearModulo", () => {
  it.each([
    ["1", null, "I"], ["2", null, "II"], ["6", null, "VI"],
    ["Único", "3º bimestre", "Bimestre"], ["Único", "1º semestre", "Semestre"],
    ["Único", "anual", "Anual"], ["Único", null, null], ["7", null, null], [null, null, null],
  ])("(%s, %s) → %s", (modulo, periodo, esperado) => {
    expect(mapearModulo(modulo, periodo)).toBe(esperado);
  });
});

describe("registroCandidato", () => {
  it("BG-<id> na primeira tentativa e sufixo nas seguintes", () => {
    expect(registroCandidato("200000001", "K", 1)).toBe("BG-200000001");
    expect(registroCandidato("200000001", "K", 2)).toBe("BG-200000001-2");
  });
  it("sem ID usa 8 hex do SHA-256 da chave", () => {
    expect(registroCandidato(null, "K", 1)).toBe("BG-" + sha256("K").slice(0, 8));
  });
});

describe("CPF", () => {
  it("hash ignora pontuação", () => {
    expect(hashCpf("529.982.247-25")).toBe(hashCpf("52998224725"));
    expect(hashCpf("529.982.247-25")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("hash de CPF ausente é null", () => {
    expect(hashCpf(null)).toBeNull();
    expect(hashCpf("---")).toBeNull();
  });
  it("máscara mostra só os 4 últimos dígitos", () => {
    expect(mascararCpf("529.982.247-25")).toBe("***.***.*47-25");
    expect(mascararCpf(null)).toBeNull();
  });
});

describe("contratoV1Schema", () => {
  const base = () => ({
    versao: 1, gerado_em: "2026-11-22T14:30:00-03:00", origem: {}, regras: {},
    turmas: [{ sigla: "T1", curso: "C", sigla_curso: "C", letra: null, modulo: "1", periodo: null, programa: null, turno: "Matutino" }],
    estudantes: [{
      chave: "K", id_banco_geral: "1", nome: "Fulano", data_nascimento: "2008-01-01", sexo: "Masculino",
      cpf: null, filiacao_1: "Mae", filiacao_2: null, email: "", telefones: null, anee: "NÃO",
      data_matricula: null, turmas: ["T1"], responsaveis: null, extra: "ignorado",
    }],
  });
  it("aceita a versão 1 e converte texto vazio em null", () => {
    const c = contratoV1Schema.parse(base());
    expect(c.estudantes[0].email).toBeNull();
    expect("extra" in c.estudantes[0]).toBe(false);
  });
  it("rejeita outra versão", () => {
    expect(() => contratoV1Schema.parse({ ...base(), versao: 2 })).toThrow();
  });
  it("turmas null vira lista vazia", () => {
    const b = base();
    (b.estudantes[0] as Record<string, unknown>).turmas = null;
    expect(contratoV1Schema.parse(b).estudantes[0].turmas).toEqual([]);
  });
  it("rejeita aluno sem chave ou sem nome", () => {
    const b = base();
    (b.estudantes[0] as Record<string, unknown>).chave = "";
    expect(() => contratoV1Schema.parse(b)).toThrow();
  });
});
