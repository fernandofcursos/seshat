import { describe, it, expect } from "vitest";
import {
  semestreAtual, contarOcorrenciasPorTipo, textoOcorrencias, itensEstudantes, itensEquipe, iniciais,
} from "./carrossel-carometro";

const S = (ano: number, semestre: number, inicio: string, fim: string) => ({ ano, semestre, inicio, fim });
const CAL = [S(2026, 1, "2026-02-09", "2026-07-03"), S(2026, 2, "2026-07-27", "2026-12-18")];

describe("semestreAtual", () => {
  it("dentro do semestre do calendário", () => {
    expect(semestreAtual(new Date(2026, 10, 28), CAL)).toEqual({ rotulo: "2026.2", inicio: "2026-07-27", fim: "2026-12-18" });
  });
  it("recesso: último semestre que já terminou", () => {
    expect(semestreAtual(new Date(2026, 6, 15), CAL).rotulo).toBe("2026.1");
  });
  it("sem calendário (ou antes do 1º semestre): jan–jun = 1, jul–dez = 2", () => {
    expect(semestreAtual(new Date(2026, 2, 10), [])).toEqual({ rotulo: "2026.1", inicio: "2026-01-01", fim: "2026-06-30" });
    expect(semestreAtual(new Date(2026, 7, 1), [])).toEqual({ rotulo: "2026.2", inicio: "2026-07-01", fim: "2026-12-31" });
    expect(semestreAtual(new Date(2026, 0, 20), CAL).rotulo).toBe("2026.1"); // antes de 09/02, nada terminou
  });
  it("limites inclusivos", () => {
    expect(semestreAtual(new Date(2026, 6, 27), CAL).rotulo).toBe("2026.2");
    expect(semestreAtual(new Date(2026, 6, 3), CAL).rotulo).toBe("2026.1");
  });
});

describe("contarOcorrenciasPorTipo / textoOcorrencias", () => {
  const P = { rotulo: "2026.2", inicio: "2026-07-27", fim: "2026-12-18" };
  const o = (tipoDescricao: string | null, dataOcorrencia: string) => ({ tipoDescricao, dataOcorrencia });
  it("só o período, por tipo, mais frequente primeiro (empate: alfabética); tipo nulo vira 'Ocorrência'", () => {
    const c = contarOcorrenciasPorTipo([
      o("Atraso", "2026-07-27"), o("Atraso", "2026-12-18"), o("Indisciplina", "2026-09-01"),
      o(null, "2026-10-01"), o("Atraso", "2026-07-26"), o("Elogio", "2026-12-19"),
    ], P);
    expect(c).toEqual([{ tipo: "Atraso", quantidade: 2 }, { tipo: "Indisciplina", quantidade: 1 }, { tipo: "Ocorrência", quantidade: 1 }]);
    expect(textoOcorrencias(c, P)).toBe("Ocorrências em 2026.2: Atraso 2 · Indisciplina 1 · Ocorrência 1");
  });
  it("sem nenhuma no período", () => {
    expect(textoOcorrencias(contarOcorrenciasPorTipo([o("Atraso", "2026-01-10")], P), P)).toBe("Nenhuma ocorrência em 2026.2");
  });
  it("dataOcorrencia com hora também é aceita (compara só a data)", () => {
    expect(contarOcorrenciasPorTipo([o("Atraso", "2026-12-18T23:00:00Z")], P)).toEqual([{ tipo: "Atraso", quantidade: 1 }]);
  });
});

describe("itensEstudantes", () => {
  it("mantém a ordem da grade e monta as linhas", () => {
    const itens = itensEstudantes([
      { turmaSigla: "TDS_A", turnoNome: "Matutino", cursoNome: "TDS", estudantes: [
        { id: "1", nome: "Ana", fotoUrl: null, registro: "BG-1" }, { id: "2", nome: "Bia", fotoUrl: "/f.jpg", registro: "BG-2" }] },
      { turmaSigla: "TDS_B", turnoNome: "Matutino", cursoNome: "TDS", estudantes: [{ id: "3", nome: "Caio", fotoUrl: null, registro: "BG-3" }] },
    ]);
    expect(itens.map((i) => i.id)).toEqual(["1", "2", "3"]);
    expect(itens[0]).toEqual({ id: "1", nome: "Ana", fotoUrl: null, linhas: ["TDS_A · Matutino · TDS", "Registro BG-1"] });
  });
});

describe("itensEquipe", () => {
  it("remove repetidos (1ª ocorrência), usa e-mail sem nome, funções e cursos/disciplinas", () => {
    const itens = itensEquipe([
      { id: "u1", nome: "Rita", email: "r@x", fotoUrl: null, roles: [{ nome: "coordenador" }, { nome: "professor" }],
        cursosCoordenados: [{ nome: "TDS" }, { nome: "TRC" }], disciplinas: ["Lógica"] },
      { id: "u2", nome: null, email: "s@x", fotoUrl: null, roles: [{ nome: "professor" }], disciplinas: ["Redes", "BD"] },
      { id: "u1", nome: "Rita", email: "r@x", fotoUrl: null, roles: [], cursosCoordenados: [] },
    ]);
    expect(itens.map((i) => i.id)).toEqual(["u1", "u2"]);
    expect(itens[0].linhas).toEqual(["coordenador · professor", "Coordena: TDS · TRC"]);
    expect(itens[1]).toMatchObject({ nome: "s@x", linhas: ["professor", "Redes · BD"] });
  });
  it("sem funções nem cursos: sem linhas vazias", () => {
    expect(itensEquipe([{ id: "u", nome: "X", email: "x@x", fotoUrl: null, roles: [] }])[0].linhas).toEqual([]);
  });
});

it("iniciais", () => {
  expect(iniciais("Maria Eduarda Souza")).toBe("MS");
  expect(iniciais("ana")).toBe("A");
  expect(iniciais("")).toBe("?");
});
