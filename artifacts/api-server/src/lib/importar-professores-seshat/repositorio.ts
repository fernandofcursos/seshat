// Operações de banco usadas pela importação de professores e grade.
// Todas já restritas ao tenant (escola) do repositório.

// Erro com mensagem segura para devolver ao usuário (sem dados pessoais).
export class ErroImportacao extends Error {}
/** usuarios.email_hash (único no sistema) já usado — em geral, por usuário de outra escola. */
export class ErroEmailEmUso extends Error {}
/** disciplinas.sigla (única no sistema) já usada. */
export class ErroSiglaEmUso extends Error {}
/** disciplinas.nome (único no sistema) já usado — por disciplina de outra escola. */
export class ErroNomeDisciplinaEmUso extends Error {}

export type ServidorRegistro = {
  id: string;
  chaveHash: string;
  nomeHash: string;
  nome: string | null;
  emailEncrypted: string | null;
  emailHash: string | null;
  usuarioId: string | null;
  perfis: string[] | null;
  funcoes: string[] | null;
  abas: string[] | null;
  cargasTexto: string | null;
  cargaHoraria: number | null;
};

export type NovoServidor = Omit<ServidorRegistro, "id">;

export type GradeServidor = {
  vinculos: { turmaId: string; ofertaId: string; turmaArquivoEmails: string | null }[];
  aulas: { turmaId: string; ofertaId: string; diaSemana: number; horaInicio: string; horaFim: string }[];
  jornada: { diaSemana: number; horaInicio: string; horaFim: string | null; atividade: string; texto: string | null }[];
};

export interface RepositorioProfessores {
  transacao<T>(fn: (r: RepositorioProfessores) => Promise<T>): Promise<T>;

  /** Disciplinas do tenant e as sem escola (anteriores ao multi-tenant). */
  listarDisciplinas(): Promise<{ id: string; nome: string; sigla: string }[]>;
  /** Lança ErroSiglaEmUso ou ErroNomeDisciplinaEmUso. */
  criarDisciplina(d: { nome: string; sigla: string; codigoModulacao: string }): Promise<string>;

  buscarServidorPorChave(chaveHash: string): Promise<ServidorRegistro | null>;
  servidoresSemEmailPorNome(nomeHash: string): Promise<ServidorRegistro[]>;
  servidoresComEmailPorNome(nomeHash: string): Promise<ServidorRegistro[]>;
  criarServidor(d: NovoServidor): Promise<string>;
  atualizarServidor(id: string, patch: Partial<NovoServidor>): Promise<void>;

  /** Usuário do tenant com este e-mail. */
  buscarUsuarioPorEmailHash(emailHash: string): Promise<string | null>;
  servidorDoUsuario(usuarioId: string): Promise<string | null>;
  /** Cria com senha temporária e primeiro acesso. Lança ErroEmailEmUso. */
  criarUsuario(d: { nome: string; emailEncrypted: string; emailHash: string }): Promise<string>;
  /** E-mail (descriptografado) do usuário do tenant; null se não houver. */
  emailDoUsuario(usuarioId: string): Promise<string | null>;
  /** Troca o e-mail do usuário. Lança ErroEmailEmUso. */
  atualizarEmailUsuario(usuarioId: string, d: { emailEncrypted: string; emailHash: string }): Promise<void>;
  buscarRole(nome: string): Promise<string | null>;
  garantirUsuarioRole(usuarioId: string, roleId: string): Promise<void>;

  /** Sem diferenciar maiúsculas e minúsculas, no tenant, sem as apagadas. */
  buscarTurmasPorSigla(sigla: string): Promise<{ id: string; cursoId: string }[]>;
  /** Curso do tenant pela sigla, sem diferenciar maiúsculas. */
  buscarCursoPorSigla(sigla: string): Promise<string | null>;
  /** Liga o coordenador ao curso; devolve false se já estava ligado. */
  garantirCoordenadorCurso(usuarioId: string, cursoId: string): Promise<boolean>;
  listarTurnos(): Promise<{ id: string; nome: string }[]>;
  garantirOferta(disciplinaId: string, cursoId: string, turnoId: string): Promise<{ id: string; criada: boolean }>;

  /** Apaga vínculos, aulas e jornada do servidor no ano/semestre e grava os novos. */
  substituirGrade(servidorId: string, ano: number, semestre: number, g: GradeServidor): Promise<void>;
  garantirUsuarioDisciplina(usuarioId: string, ofertaId: string): Promise<void>;
}
