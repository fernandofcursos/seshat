import { describe, it, expect } from "vitest";
import {
  agruparErros, coberturaAlunos, coberturaProfessores, indicador, motivoDoErro,
} from "../lib/cobertura-importacao.js";
import type { ResultadoImportacao } from "../lib/importar-base-alunos/importar.js";
import type { ContratoV1 } from "../lib/importar-base-alunos/contrato.js";
import type { ResultadoImportacaoProfessores } from "../lib/importar-professores-seshat/importar.js";
import type { ContratoProfessoresV1, ServidorJson } from "../lib/importar-professores-seshat/contrato.js";

describe("indicador", () => {
  it("arredonda para baixo e exige mais que 98%", () => {
    expect(indicador("Alunos", 1959, 2000)).toMatchObject({ percentual: 97.9, atingiu: false }); // 97,95
    expect(indicador("Alunos", 49, 50)).toMatchObject({ percentual: 98, atingiu: false });
    expect(indicador("Alunos", 99, 100)).toMatchObject({ percentual: 99, atingiu: true });
  });
  it("total zero → percentual null e não atingiu", () => {
    expect(indicador("Grades", 0, 0)).toEqual({ rotulo: "Grades", gravados: 0, total: 0, percentual: null, atingiu: false });
  });
});

describe("motivoDoErro / agruparErros", () => {
  it("tira o prefixo com o nome da pessoa", () => {
    expect(motivoDoErro('Aluno "Fulano de Tal": turma "TDS_A" não encontrada')).toBe('turma "TDS_A" não encontrada');
    expect(motivoDoErro('Servidor "Ana "Nina" Souza": grade não gravada — erro ao gravar')).toBe("grade não gravada — erro ao gravar");
  });
  it("mantém prefixos que não são pessoas", () => {
    expect(motivoDoErro('Turma "T1": curso não informado')).toBe('Turma "T1": curso não informado');
    expect(motivoDoErro('Disciplina "Química": erro ao gravar')).toBe('Disciplina "Química": erro ao gravar');
  });
  it("agrupa, conta e ordena por quantidade decrescente (empate: ordem alfabética)", () => {
    expect(agruparErros([
      'Aluno "A": turma "X" não encontrada', 'Aluno "B": nenhuma turma válida', 'Aluno "C": turma "X" não encontrada',
    ])).toEqual([{ motivo: 'turma "X" não encontrada', quantidade: 2 }, { motivo: "nenhuma turma válida", quantidade: 1 }]);
    expect(agruparErros(['Aluno "A": b', 'Aluno "B": a']).map((m) => m.motivo)).toEqual(["a", "b"]);
  });
  it("nenhum nome sobra no agrupamento", () => {
    const m = agruparErros([
      'Aluno "Maria Secreta": turma "X" não encontrada',
      'Servidor "João Secreto": perfil outro não cadastrado no Seshat; usuário não criado',
    ]);
    expect(JSON.stringify(m)).not.toMatch(/Secret/);
  });
});

const resultadoAlunos = (criados: number, atualizados: number, erros: string[]): ResultadoImportacao => ({
  estudantes: { criados, atualizados }, responsaveis: { criados: 0, atualizados: 0 },
  turmas: { criadas: 0, existentes: 0 }, cursos: { criados: 0 }, turnos: { criados: 0 },
  erros, imported: criados + atualizados,
});
const estudante = (chave: string) => ({
  chave, nome: chave, id_banco_geral: null, data_nascimento: null, sexo: null, cpf: null, filiacao_1: null,
  filiacao_2: null, email: null, anee: null, data_matricula: null, telefones: null, turmas: ["T1"], responsaveis: null,
}) as ContratoV1["estudantes"][number];

describe("coberturaAlunos", () => {
  it("gravados = criados + atualizados sobre alunos no JSON", () => {
    const c: ContratoV1 = { versao: 1, turmas: [], estudantes: [estudante("a"), estudante("b"), estudante("c")] };
    const r = resultadoAlunos(2, 0, ['Aluno "Z": nenhuma turma válida']);
    expect(coberturaAlunos(r, c)).toEqual({
      meta: 98, indicadores: [indicador("Alunos", 2, 3)], motivos: [{ motivo: "nenhuma turma válida", quantidade: 1 }],
    });
  });
});

const servidor = (chave: string, grade_completa: boolean) => ({
  chave, nome: chave, email: null, perfis: ["professor"], funcoes: [], cursos: [], abas: [],
  cargas_texto: null, carga_horaria: null, grade_completa,
}) as unknown as ServidorJson;

describe("coberturaProfessores", () => {
  it("servidores únicos por chave e grades sobre servidores com grade_completa", () => {
    const c: ContratoProfessoresV1 = {
      versao: 1, ano: 2026, semestre: 2,
      servidores: [servidor("s1", true), servidor("s1", false), servidor("s2", true), servidor("s3", false)],
      disciplinas: [], vinculos: [], aulas: [], jornada: [],
    };
    const r: ResultadoImportacaoProfessores = {
      servidores: { criados: 2, atualizados: 0, unidos: 0 }, usuarios: { criados: 0, ligados: 0, semEmail: 0 },
      disciplinas: { criadas: 0, existentes: 0 }, ofertas: { criadas: 0 }, coordenacao: { ligados: 0 },
      grade: { substituidas: 1, mantidas: 0, vinculos: 0, aulas: 0, jornada: 0 }, erros: [], imported: 2,
    };
    expect(coberturaProfessores(r, c).indicadores).toEqual([indicador("Servidores", 2, 3), indicador("Grades", 1, 2)]);
  });
});
