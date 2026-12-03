// Repositório em memória para testar a limpeza da importação de alunos sem banco.
// Simula um único tenant (escola). É o "oráculo" das regras de alvo e de bloqueio:
// o repositório Drizzle deve dar as mesmas contagens para os mesmos dados.
// Campos espelham as colunas reais (lib/db/src/schema), em camelCase.
import {
  montarBloqueios, normalizarSigla,
  type Contagens, type Levantamento, type ParametrosLimpeza, type RepositorioLimpeza, type RepositorioLimpezaTx,
} from "../../lib/limpar-importacao-alunos/repositorio.js";
import { conferirApagadas } from "../../lib/limpar-importacao-alunos/plano.js";

/** Escola fictícia padrão do oráculo (entra no código de confirmação). */
export const ESCOLA_MEMORIA = "00000000-0000-4000-8000-000000000001";

export type DadosLimpezaMemoria = {
  cursos: { id: string; nome: string; sigla: string }[];
  turnos: { id: string; nome: string }[];
  turmas: { id: string; sigla: string; cursoId: string; ativo: boolean; deletadoEm: string | null }[];
  turmaTurnos: { turmaId: string; turnoId: string }[];
  estudantes: { id: string; turmaId: string; chaveImportacao: string | null; fotoId: string | null; usuarioId: string | null }[];
  estudanteTurmas: { estudanteId: string; turmaId: string }[];
  responsaveis: { id: string; usuarioId: string | null }[];
  responsavelEstudantes: { responsavelId: string; estudanteId: string }[];
  /** responsaveis_estudantes: vínculo do portal usuário ↔ estudante */
  vinculosPortal: { usuarioId: string; estudanteId: string }[];
  servidores: { id: string; usuarioId: string | null }[];
  usuarios: { id: string }[];
  disciplinaOfertas: { id: string }[];
  /** servidor_vinculos */
  vinculos: { id: string; servidorId: string; turmaId: string; disciplinaOfertaId: string; ano: number; semestre: number }[];
  /** horarios_aulas */
  horarios: { id: string; turmaId: string; servidorId: string | null; ano: number; semestre: number }[];
  avisos: { id: string; turmaId: string | null }[];
  ocorrencias: { id: string; estudanteId: string }[];
  cartoesSaida: { id: string; estudanteId: string }[];
  /** estudante_necessidades_especiais (dado de saúde registrado à mão) */
  necessidadesEspeciais: { id: string; estudanteId: string }[];
  /** atestados_medicos */
  atestados: { id: string; estudanteId: string }[];
  requerimentos: { id: string; estudanteId: string }[];
  matriculas: { id: string; usuarioId: string; turmaId: string }[];
  carteiras: { id: string; usuarioId: string; matriculaId: string | null }[];
  auditoria: Contagens[];
};

type Alvos = {
  estudantes: Set<string>;
  responsaveis: Set<string>;
  turmas: Set<string>;
  turmasMantidas: number;
};

export function criarRepositorioLimpezaMemoria(escolaId = ESCOLA_MEMORIA): RepositorioLimpeza & { dados: DadosLimpezaMemoria } {
  let dados: DadosLimpezaMemoria = {
    cursos: [], turnos: [], turmas: [], turmaTurnos: [], estudantes: [], estudanteTurmas: [],
    responsaveis: [], responsavelEstudantes: [], vinculosPortal: [], servidores: [], usuarios: [], disciplinaOfertas: [],
    vinculos: [], horarios: [], avisos: [], ocorrencias: [], cartoesSaida: [], necessidadesEspeciais: [], atestados: [],
    requerimentos: [], matriculas: [], carteiras: [], auditoria: [],
  };

  const doProfessor = (p: ParametrosLimpeza) =>
    (x: { servidorId: string | null; ano: number; semestre: number }) =>
      x.servidorId !== null && x.ano === p.ano && x.semestre === p.semestre;

  function calcularAlvos(p: ParametrosLimpeza): Alvos {
    const estudantes = new Set(dados.estudantes.filter((e) => e.chaveImportacao !== null).map((e) => e.id));

    // Responsáveis ligados a alunos alvo, sem conta e sem nenhum outro aluno.
    const ligados = new Set(dados.responsavelEstudantes.filter((v) => estudantes.has(v.estudanteId)).map((v) => v.responsavelId));
    const responsaveis = new Set(dados.responsaveis
      .filter((r) => ligados.has(r.id) && r.usuarioId === null)
      .filter((r) => !dados.responsavelEstudantes.some((v) => v.responsavelId === r.id && !estudantes.has(v.estudanteId)))
      .map((r) => r.id));

    // Turmas da lista; as que ainda têm aluno manual (principal ou em estudante_turmas) ficam.
    const siglas = new Set(p.siglasImportadas.map(normalizarSigla));
    const candidatas = dados.turmas.filter((t) => siglas.has(normalizarSigla(t.sigla)));
    const comManual = new Set([
      ...dados.estudantes.filter((e) => !estudantes.has(e.id)).map((e) => e.turmaId),
      ...dados.estudanteTurmas.filter((v) => !estudantes.has(v.estudanteId)).map((v) => v.turmaId),
    ]);
    const turmas = new Set(candidatas.filter((t) => !comManual.has(t.id)).map((t) => t.id));
    return { estudantes, responsaveis, turmas, turmasMantidas: candidatas.length - turmas.size };
  }

  // apagar/registrarAuditoria só existem dentro de `transacao` (como no Drizzle).
  const tx: RepositorioLimpezaTx = {
    async levantar(p): Promise<Levantamento> {
      const a = calcularAlvos(p);
      const contagens: Contagens = {
        vinculosProfessor: dados.vinculos.filter(doProfessor(p)).length,
        horariosProfessor: dados.horarios.filter(doProfessor(p)).length,
        estudantes: a.estudantes.size,
        estudanteTurmas: dados.estudanteTurmas.filter((v) => a.estudantes.has(v.estudanteId)).length,
        responsavelVinculos: dados.responsavelEstudantes.filter((v) => a.estudantes.has(v.estudanteId)).length,
        responsaveis: a.responsaveis.size,
        turmas: a.turmas.size,
        turmaTurnos: dados.turmaTurnos.filter((v) => a.turmas.has(v.turmaId)).length,
        vinculosOutrosSemestres: dados.vinculos.filter((v) => a.turmas.has(v.turmaId) && !doProfessor(p)(v)).length,
        horariosOutrosSemestres: dados.horarios
          .filter((h) => a.turmas.has(h.turmaId) && h.servidorId !== null && !doProfessor(p)(h)).length,
      };

      const doAlvo = (x: { estudanteId: string }) => a.estudantes.has(x.estudanteId);
      const usuariosAlvo = new Set(dados.estudantes
        .filter((e) => a.estudantes.has(e.id) && e.usuarioId !== null).map((e) => e.usuarioId!));
      const matriculas = dados.matriculas.filter((m) => a.turmas.has(m.turmaId) || usuariosAlvo.has(m.usuarioId));
      const idsMatriculas = new Set(matriculas.map((m) => m.id));
      const responsaveisComConta = new Set(dados.responsavelEstudantes
        .filter((v) => a.estudantes.has(v.estudanteId)).map((v) => v.responsavelId));

      const bloqueios = montarBloqueios({
        ocorrencias: dados.ocorrencias.filter(doAlvo).length,
        cartoesSaida: dados.cartoesSaida.filter(doAlvo).length,
        atestados: dados.atestados.filter(doAlvo).length,
        requerimentos: dados.requerimentos.filter(doAlvo).length,
        matriculas: matriculas.length,
        carteiras: dados.carteiras.filter((c) =>
          usuariosAlvo.has(c.usuarioId) || (c.matriculaId !== null && idsMatriculas.has(c.matriculaId))).length,
        avisoDaTurma: dados.avisos.filter((x) => x.turmaId !== null && a.turmas.has(x.turmaId)).length,
        horarioManual: dados.horarios.filter((h) => h.servidorId === null && a.turmas.has(h.turmaId)).length,
        responsavelComConta: dados.responsaveis.filter((r) => r.usuarioId !== null && responsaveisComConta.has(r.id)).length,
        fotoDoAluno: dados.estudantes.filter((e) => a.estudantes.has(e.id) && e.fotoId !== null).length,
        contaDoAluno: usuariosAlvo.size,
        vinculoPortal: dados.vinculosPortal.filter(doAlvo).length,
        necessidadesEspeciais: dados.necessidadesEspeciais.filter(doAlvo).length,
      });

      // Cursos que tinham turma alvo e ficariam sem nenhuma turma ativa.
      const cursosAfetados = new Set(dados.turmas.filter((t) => a.turmas.has(t.id)).map((t) => t.cursoId));
      const cursosSemTurma = dados.cursos
        .filter((c) => cursosAfetados.has(c.id))
        .filter((c) => !dados.turmas.some((t) => t.cursoId === c.id && !a.turmas.has(t.id) && t.ativo && t.deletadoEm === null))
        .map((c) => c.nome)
        .sort((x, y) => x.localeCompare(y));

      return { contagens, bloqueios, turmasMantidas: a.turmasMantidas, cursosSemTurma };
    },

    async apagar(p, esperadas) {
      // 1. vínculos e horários do professor no semestre
      const prof = doProfessor(p);
      const vinculosAntes = dados.vinculos.length;
      const horariosAntes = dados.horarios.length;
      dados.vinculos = dados.vinculos.filter((x) => !prof(x));
      dados.horarios = dados.horarios.filter((x) => !prof(x));
      const vinculosProfessor = vinculosAntes - dados.vinculos.length;
      const horariosProfessor = horariosAntes - dados.horarios.length;

      // Alvos calculados depois do passo 1, como no banco (não dependem dele).
      const a = calcularAlvos(p);

      // 2. estudantes importados e cascatas (ON DELETE CASCADE)
      const doAlvo = (x: { estudanteId: string }) => a.estudantes.has(x.estudanteId);
      dados.estudanteTurmas = dados.estudanteTurmas.filter((x) => !doAlvo(x));
      dados.responsavelEstudantes = dados.responsavelEstudantes.filter((x) => !doAlvo(x));
      dados.vinculosPortal = dados.vinculosPortal.filter((x) => !doAlvo(x));
      dados.ocorrencias = dados.ocorrencias.filter((x) => !doAlvo(x));
      dados.cartoesSaida = dados.cartoesSaida.filter((x) => !doAlvo(x));
      dados.atestados = dados.atestados.filter((x) => !doAlvo(x));
      dados.necessidadesEspeciais = dados.necessidadesEspeciais.filter((x) => !doAlvo(x));
      const estudantesAntes = dados.estudantes.length;
      dados.estudantes = dados.estudantes.filter((e) => !a.estudantes.has(e.id));
      const estudantes = estudantesAntes - dados.estudantes.length;

      // 3. contatos sem estudante restante e sem conta
      const responsaveisAntes = dados.responsaveis.length;
      dados.responsaveis = dados.responsaveis.filter((r) => !a.responsaveis.has(r.id));
      const responsaveis = responsaveisAntes - dados.responsaveis.length;

      // 4. turmas da lista que ficaram sem estudante, e cascatas
      const daTurma = (x: { turmaId: string }) => a.turmas.has(x.turmaId);
      dados.turmaTurnos = dados.turmaTurnos.filter((x) => !daTurma(x));
      dados.horarios = dados.horarios.filter((x) => !daTurma(x));
      dados.vinculos = dados.vinculos.filter((x) => !daTurma(x));
      dados.avisos = dados.avisos.map((x) => (x.turmaId !== null && a.turmas.has(x.turmaId) ? { ...x, turmaId: null } : x));
      const turmasAntes = dados.turmas.length;
      dados.turmas = dados.turmas.filter((t) => !a.turmas.has(t.id));
      const turmas = turmasAntes - dados.turmas.length;

      // Mesma conferência do Drizzle: diverge → ErroLimpeza e a transação desfaz.
      conferirApagadas(esperadas, { vinculosProfessor, horariosProfessor, estudantes, responsaveis, turmas });
    },

    async registrarAuditoria(contagens) {
      dados.auditoria.push({ ...contagens });
    },
  };

  const repo: RepositorioLimpeza & { dados: DadosLimpezaMemoria } = {
    escolaId,
    get dados() { return dados; },
    levantar: tx.levantar,

    async transacao(fn) {
      const copia = structuredClone(dados);
      try {
        return await fn(tx);
      } catch (e) {
        dados = copia;
        throw e;
      }
    },
  };
  return repo;
}
