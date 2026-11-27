import { describe, it, expect } from "vitest";
import { escolherFormato, extensaoDe, lerCsv, lerJsonV1, parseCSV, type Formato } from "./formatos";

const f = (id: string, rotulo: string, extensoes: string[]) => ({ id, rotulo, extensoes }) as Formato;
const FORMATOS = [f("json", "JSON do Banco Geral", [".json"]), f("csv", "CSV", [".csv", ".txt"])];

describe("extensaoDe / escolherFormato", () => {
  it("extensão sem diferenciar maiúsculas", () => {
    expect(extensaoDe("Base.JSON")).toBe(".json");
    expect(extensaoDe("semponto")).toBe("");
  });
  it("escolhe pelo sufixo", () => {
    expect((escolherFormato("a.csv", FORMATOS) as Formato).id).toBe("csv");
    expect((escolherFormato("A.JSON", FORMATOS) as Formato).id).toBe("json");
  });
  it("extensão não aceita lista o que o card aceita", () => {
    expect(escolherFormato("x.pdf", FORMATOS)).toEqual({ erro: "Formato não aceito aqui. Este card aceita: JSON do Banco Geral, CSV" });
  });
});

describe("lerJsonV1", () => {
  it("JSON de alunos no card de alunos", () => {
    const r = lerJsonV1(JSON.stringify({ versao: 1, estudantes: [{}, {}], turmas: [{}] }), "alunos");
    expect(r).toMatchObject({ ok: true, resumo: "2 alunos, 1 turma (versão 1)" });
  });
  it("JSON de professores no card de professores", () => {
    const r = lerJsonV1(JSON.stringify({ versao: 1, ano: 2026, semestre: 2, servidores: [{}], vinculos: [{}, {}], aulas: [] }), "professores");
    expect(r).toMatchObject({ ok: true, resumo: "2026.2 · 1 servidor, 2 vínculos, 0 aulas (versão 1)" });
  });
  it("JSON do outro assunto indica o card certo", () => {
    expect(lerJsonV1(JSON.stringify({ versao: 1, servidores: [] }), "alunos"))
      .toEqual({ ok: false, erro: "Este é o JSON da grade (professores) — use o card Professores" });
    expect(lerJsonV1(JSON.stringify({ versao: 1, estudantes: [] }), "professores"))
      .toEqual({ ok: false, erro: "Este é o JSON do Banco Geral (alunos) — use o card Alunos" });
  });
  it("JSON inválido, versão diferente ou sem lista", () => {
    expect(lerJsonV1("{", "alunos")).toEqual({ ok: false, erro: "Arquivo não é um JSON válido" });
    expect(lerJsonV1(JSON.stringify({ versao: 2, estudantes: [] }), "alunos")).toEqual({ ok: false, erro: "Versão do JSON não suportada (esperada: 1)" });
    expect(lerJsonV1(JSON.stringify({ versao: 1 }), "alunos")).toEqual({ ok: false, erro: "JSON não reconhecido: não é do Banco Geral nem da grade" });
  });
});

describe("parseCSV / lerCsv", () => {
  it("remove BOM do cabeçalho", () => {
    expect(parseCSV("﻿nome,descricao\nA,B")).toEqual([{ nome: "A", descricao: "B" }]);
  });
  it("exige colunas obrigatórias e resume", () => {
    expect(lerCsv("nome\nA\nB", ["nome"], "cursos")).toMatchObject({ ok: true, resumo: "2 linhas de cursos" });
    expect(lerCsv("sigla\nA", ["nome"], "cursos")).toEqual({ ok: false, erro: "CSV sem a coluna obrigatória: nome" });
    expect(lerCsv("", ["nome"], "cursos")).toEqual({ ok: false, erro: "Arquivo vazio ou sem linhas" });
  });
});
