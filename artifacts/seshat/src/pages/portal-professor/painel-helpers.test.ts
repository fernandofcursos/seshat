import { describe, it, expect } from "vitest";
import {
  saudacao, aulasDoDia, turmaPadrao, turmasDoProfessor, pendentesDeCiencia, iniciais,
  type AulaSlot, type HorarioCurso, type Ocorrencia, type ProfMe,
} from "./painel-helpers";

const aula = (horaInicio: string, horaFim: string, turmaSigla: string, disciplinaNome = "Disc"): AulaSlot => ({
  horaInicio, horaFim, disciplinaNome, disciplinaSigla: "D", turmaSigla, sala: null,
});

const curso = (cursoId: string, agenda: HorarioCurso["agenda"]): HorarioCurso => ({
  cursoId, cursoNome: cursoId, turnoId: "tn", turnoNome: "Matutino", agenda,
});

const disc = (turmaId: string | null, turmaSigla: string | null): ProfMe["disciplinas"][number] => ({
  ofertaId: `o-${turmaId}`, disciplinaId: "d", disciplinaNome: "Disc", disciplinaSigla: "D",
  cursoId: "c", cursoNome: "Curso", turnoId: "tn", turnoNome: "Matutino", turmaId, turmaSigla,
});

const disciplinas = [disc(null, null), disc("t-1B", "1B"), disc("t-2A", "2A"), disc("t-1B", "1B")];
const aulasHoje = [aula("07:30", "08:20", "1B"), aula("09:20", "10:10", "2A"), aula("13:30", "14:20", "1B")];

const oc = (id: string, dataOcorrencia: string, cienteEm: string | null = null): Ocorrencia => ({
  id, estudanteId: "e", estudanteNome: "Ana", tipoDescricao: "Atraso", disciplinaNome: null,
  dataOcorrencia, observacao: null, cienteEm, criadoEm: dataOcorrencia,
});

describe("painel-helpers", () => {
  it("saudacao", () => {
    expect(saudacao(9)).toBe("Bom dia");
    expect(saudacao(12)).toBe("Boa tarde");
    expect(saudacao(18)).toBe("Boa noite");
  });

  it("aulasDoDia junta cursos e ordena", () => {
    const horarios = [
      curso("a", [{ dia: 3, diaNome: "Quarta", aulas: [aula("13:30", "14:20", "2A"), aula("07:30", "08:20", "2A")] }]),
      curso("b", [
        { dia: 2, diaNome: "Terça", aulas: [aula("10:10", "11:00", "1B")] },
        { dia: 3, diaNome: "Quarta", aulas: [aula("08:20", "09:10", "1B")] },
      ]),
    ];
    expect(aulasDoDia(horarios, 3).map((a) => a.horaInicio)).toEqual(["07:30", "08:20", "13:30"]);
    expect(aulasDoDia(horarios, 5)).toEqual([]);
  });

  it("turmaPadrao: aula em andamento", () =>
    expect(turmaPadrao({ aulasHoje, agora: "09:40", disciplinas })).toBe("t-2A"));
  it("turmaPadrao: próxima aula", () =>
    expect(turmaPadrao({ aulasHoje, agora: "11:00", disciplinas })).toBe("t-1B"));
  it("turmaPadrao: sem aula hoje usa a primeira turma", () =>
    expect(turmaPadrao({ aulasHoje: [], agora: "10:00", disciplinas })).toBe("t-1B"));
  it("turmaPadrao: sem turma", () =>
    expect(turmaPadrao({ aulasHoje: [], agora: "10:00", disciplinas: [] })).toBeNull());
  it("turmaPadrao: depois da última aula usa a primeira turma", () =>
    expect(turmaPadrao({ aulasHoje: [aula("07:30", "08:20", "2A")], agora: "18:00", disciplinas })).toBe("t-1B"));

  it("turmasDoProfessor: únicas e ordenadas por sigla", () => {
    expect(turmasDoProfessor([disc("t-2A", "2A"), ...disciplinas])).toEqual([
      { id: "t-1B", sigla: "1B" },
      { id: "t-2A", sigla: "2A" },
    ]);
  });

  it("pendentesDeCiencia filtra, ordena e corta em 5", () => {
    const lista = [
      oc("1", "2026-11-17"), oc("2", "2026-11-23"), oc("3", "2026-11-19"), oc("4", "2026-11-25"),
      oc("5", "2026-11-18"), oc("6", "2026-11-24"), oc("7", "2026-11-20"),
      oc("ciente", "2026-11-26", "2026-11-26T10:00:00Z"),
    ];
    expect(pendentesDeCiencia(lista).map((o) => o.id)).toEqual(["4", "6", "2", "7", "3"]);
  });

  it("iniciais", () => {
    expect(iniciais("Ana Beatriz Souza")).toBe("AS");
    expect(iniciais("lucas")).toBe("L");
  });
});
