// Operações de banco usadas pela limpeza do que a importação de alunos e de
// professores gravou. Todas já restritas ao tenant (escola) do repositório.
//
// Alvos (por escola), na ordem em que `apagar` executa:
//  1. servidor_vinculos e horarios_aulas com servidor_id preenchido no ano/semestre;
//  2. estudantes com chave_importacao preenchida (e as cascatas);
//  3. responsaveis ligados a esses estudantes que ficaram sem estudante e sem usuario_id;
//  4. turmas cuja sigla (sem espaços nas pontas, sem diferenciar maiúsculas) está na
//     lista importada e que ficaram sem estudante (e as cascatas, como turma_turnos).
// Turma da lista que ainda tem estudante manual (sem chave_importacao) é mantida.
// Bloqueia também o vínculo do portal (responsaveis_estudantes) de aluno alvo, que pode
// ser criado à mão e sumiria em cascata, e as necessidades especiais (dado de saúde
// registrado à mão) de aluno alvo.

export type ParametrosLimpeza = { siglasImportadas: string[]; ano: number; semestre: number };

export type Contagens = {
  vinculosProfessor: number; horariosProfessor: number; estudantes: number;
  estudanteTurmas: number; responsavelVinculos: number; responsaveis: number;
  turmas: number; turmaTurnos: number;
  /** Cascata da turma apagada: servidor_vinculos fora do ano/semestre dos parâmetros. */
  vinculosOutrosSemestres: number;
  /** Cascata da turma apagada: horarios_aulas com servidor_id fora do ano/semestre dos parâmetros. */
  horariosOutrosSemestres: number;
};

/** Tipos possíveis, sempre nesta grafia. */
export const TIPOS_BLOQUEIO = [
  "atestados", "avisoDaTurma", "carteiras", "cartoesSaida", "contaDoAluno", "fotoDoAluno",
  "horarioManual", "matriculas", "necessidadesEspeciais", "ocorrencias", "requerimentos", "responsavelComConta", "vinculoPortal",
] as const;
export type TipoBloqueio = (typeof TIPOS_BLOQUEIO)[number];

export type Bloqueio = { tipo: string; quantidade: number };

export type Levantamento = {
  contagens: Contagens;
  /** Só os tipos com quantidade > 0, ordenados por tipo. */
  bloqueios: Bloqueio[];
  /** Turmas da lista que não serão apagadas porque ainda têm estudante manual. */
  turmasMantidas: number;
  /** Nomes de cursos que ficariam sem turma ativa (ordenados). */
  cursosSemTurma: string[];
};

/** Campos de `Contagens` que são linhas apagadas diretamente por um DELETE (não cascata). */
export const CONTAGENS_DIRETAS = ["vinculosProfessor", "horariosProfessor", "estudantes", "responsaveis", "turmas"] as const;
export type ContagensDiretas = Pick<Contagens, (typeof CONTAGENS_DIRETAS)[number]>;

/**
 * Operações dentro da transação da limpeza. `apagar` só existe aqui: fora de uma
 * transação não há como apagar.
 */
export interface RepositorioLimpezaTx {
  levantar(p: ParametrosLimpeza): Promise<Levantamento>;
  /**
   * Executa os 4 passos acima com DELETE de verdade e confere quantas linhas cada DELETE
   * direto apagou. Lança ErroLimpeza (e a transação é desfeita) se alguma quantidade
   * divergir de `esperadas` (as contagens do levantar da mesma transação).
   */
  apagar(p: ParametrosLimpeza, esperadas: Contagens): Promise<void>;
  /** Só contagens: nunca nomes, CPF ou e-mail. */
  registrarAuditoria(contagens: Contagens): Promise<void>;
}

export interface RepositorioLimpeza {
  /** Escola (tenant) a que todas as operações se restringem. Entra no código de confirmação. */
  readonly escolaId: string;
  levantar(p: ParametrosLimpeza): Promise<Levantamento>;
  transacao<T>(fn: (tx: RepositorioLimpezaTx) => Promise<T>): Promise<T>;
}

/** Normaliza a sigla para comparação: sem espaços nas pontas e em minúsculas. */
export function normalizarSigla(sigla: string): string {
  return sigla.trim().toLowerCase();
}

/** Monta a lista de bloqueios a partir das quantidades: só > 0, ordenada por tipo. */
export function montarBloqueios(q: Record<TipoBloqueio, number>): Bloqueio[] {
  return TIPOS_BLOQUEIO
    .filter((tipo) => q[tipo] > 0)
    .map((tipo) => ({ tipo, quantidade: q[tipo] }))
    .sort((a, b) => (a.tipo < b.tipo ? -1 : a.tipo > b.tipo ? 1 : 0));
}
