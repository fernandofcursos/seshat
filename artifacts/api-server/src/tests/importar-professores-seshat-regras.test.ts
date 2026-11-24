/**
 * Regras puras e contrato da importação de professores e grade (JSON v1).
 */
import { describe, it, expect } from "vitest";
import {
  normalizar, siglaCandidata, chaveNome, hashEmail, unirListas, semRepetidos,
} from "../lib/importar-professores-seshat/regras.js";
import { contratoProfessoresV1Schema } from "../lib/importar-professores-seshat/contrato.js";

describe("normalizar (igual à automação)", () => {
  it("tira acentos, colapsa espaços e põe em maiúsculas", () => {
    expect(normalizar("  José  da   Silva ")).toBe("JOSE DA SILVA");
    expect(normalizar("Coordenação")).toBe("COORDENACAO");
  });
  it("null vira vazio e espaço não separável vira espaço", () => {
    expect(normalizar(null)).toBe("");
    expect(normalizar("Ana Maria")).toBe("ANA MARIA");
  });
});

describe("siglaCandidata", () => {
  it("usa as iniciais sem palavras de ligação", () => {
    expect(siglaCandidata("Modelagem de Dados", 1)).toBe("MD");
    expect(siglaCandidata("Ética e Cidadania", 1)).toBe("EC");
  });
  it("acrescenta o número da tentativa", () => {
    expect(siglaCandidata("Modelagem de Dados", 2)).toBe("MD2");
  });
  it("nome de uma palavra usa as 3 primeiras letras", () => {
    expect(siglaCandidata("Libras", 1)).toBe("LIB");
  });
  it("nunca passa de 20 caracteres", () => {
    const nome = Array.from({ length: 25 }, (_, i) => `Palavra${i}`).join(" ");
    expect(siglaCandidata(nome, 1).length).toBeLessThanOrEqual(20);
    expect(siglaCandidata(nome, 12).length).toBeLessThanOrEqual(20);
    expect(siglaCandidata(nome, 12).endsWith("12")).toBe(true);
  });
});

describe("chaves e hashes", () => {
  it("chaveNome segue a chave nome: da automação", () => {
    expect(chaveNome("Ana  Lúcia")).toBe("nome:ANA LUCIA");
  });
  it("hashEmail ignora maiúsculas e espaços nas pontas", () => {
    expect(hashEmail(" A@X.COM ")).toBe(hashEmail("a@x.com"));
    expect(hashEmail("a@x.com")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("listas", () => {
  it("unirListas é aditiva e sem repetição", () => {
    expect(unirListas(["a"], ["b", "a"])).toEqual(["a", "b"]);
    expect(unirListas(null, null)).toBeNull();
    expect(unirListas(null, ["x"])).toEqual(["x"]);
  });
  it("semRepetidos mantém a primeira ocorrência", () => {
    expect(semRepetidos([{ k: 1, v: "a" }, { k: 1, v: "b" }, { k: 2, v: "c" }], (x) => String(x.k)))
      .toEqual([{ k: 1, v: "a" }, { k: 2, v: "c" }]);
  });
});

const base = () => ({
  versao: 1, ano: 2026, semestre: 2,
  servidores: [{ chave: "email:p@exemplo.com", nome: "Prof", email: "p@exemplo.com", perfis: ["professor"] }],
  disciplinas: [{ chave: "MODELAGEM DE DADOS", nome: "Modelagem de Dados" }],
  vinculos: [{ servidor: "email:p@exemplo.com", turma: "T1", disciplina: "MODELAGEM DE DADOS", turno: "Matutino" }],
  aulas: [{ servidor: "email:p@exemplo.com", turma: "T1", disciplina: "MODELAGEM DE DADOS", dia_semana: 1, hora_inicio: "08:00", hora_fim: "09:00" }],
  jornada: [{ servidor: "email:p@exemplo.com", dia_semana: 2, hora_inicio: "08:00", hora_fim: null, atividade: "CPIP" }],
});

describe("contrato v1", () => {
  it("aceita o JSON mínimo e completa padrões", () => {
    const c = contratoProfessoresV1Schema.parse(base());
    expect(c.servidores[0].grade_completa).toBe(false);
    expect(c.jornada[0].hora_fim).toBeNull();
  });
  it("recusa versão diferente de 1", () => {
    expect(contratoProfessoresV1Schema.safeParse({ ...base(), versao: 2 }).success).toBe(false);
  });
  it("listas null viram vazias", () => {
    expect(contratoProfessoresV1Schema.parse({ ...base(), aulas: null }).aulas).toEqual([]);
  });
  it("texto vazio vira null", () => {
    const j = base();
    j.servidores[0].email = "";
    expect(contratoProfessoresV1Schema.parse(j).servidores[0].email).toBeNull();
  });
  it("recusa dia fora de 1 a 5 e hora fora de HH:MM", () => {
    const j = base();
    j.aulas[0].dia_semana = 6;
    expect(contratoProfessoresV1Schema.safeParse(j).success).toBe(false);
    const k = base();
    k.aulas[0].hora_inicio = "8h";
    expect(contratoProfessoresV1Schema.safeParse(k).success).toBe(false);
  });
});
