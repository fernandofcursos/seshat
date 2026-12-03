// Operações de banco usadas pela importação da base de alunos.
// Todas já restritas ao tenant (escola) do repositório.

// Erro com mensagem segura para devolver ao usuário (sem dados pessoais).
export class ErroImportacao extends Error {}

export class ErroRegistroDuplicado extends Error {
  constructor(registro: string) {
    super(`registro ${registro} já está em uso`);
  }
}

export type EstudanteRegistro = {
  id: string;
  nome: string;
  dataNascimento: string | null;
  sexo: string | null;
  nomeMae: string | null;
  filiacao2: string | null;
  cpfEncrypted: string | null;
  cpfHash: string | null;
  anee: string | null;
  dataMatricula: string | null;
  idBancoGeral: string | null;
  telefones: string[] | null;
};

export type ResponsavelRegistro = {
  id: string;
  nome: string | null;
  cpfEncrypted: string | null;
  cpfHash: string | null;
  emailEncrypted: string | null;
  emailHash: string | null;
  telefones: string[] | null;
  usuarioId: string | null;
};

export type NovoEstudante = Omit<EstudanteRegistro, "id"> & {
  chaveImportacao: string;
  registro: string;
  turmaId: string;
};

export type NovoResponsavel = Omit<ResponsavelRegistro, "id"> & { chaveHash: string };

export interface RepositorioImportacao {
  transacao<T>(fn: (r: RepositorioImportacao) => Promise<T>): Promise<T>;

  buscarTurno(nome: string): Promise<string | null>;
  criarTurno(nome: string): Promise<string>;
  buscarCurso(sigla: string, nome: string): Promise<string | null>;
  criarCurso(d: { sigla: string; nome: string }): Promise<string>;
  /** Sem diferenciar maiúsculas e minúsculas. */
  buscarTurmasPorSigla(sigla: string): Promise<{ id: string; modulo: string | null }[]>;
  criarTurma(d: { sigla: string; descricao: string; cursoId: string; modulo: string | null; ano?: number | null; semestre?: number | null }): Promise<string>;
  definirModuloTurma(turmaId: string, modulo: string): Promise<void>;
  garantirTurmaTurno(turmaId: string, turnoId: string): Promise<void>;

  buscarEstudantePorChave(chave: string): Promise<EstudanteRegistro | null>;
  registroEmUso(registro: string): Promise<boolean>;
  /** Lança ErroRegistroDuplicado se o registro já existe (inclusive em outro tenant). */
  criarEstudante(d: NovoEstudante): Promise<string>;
  atualizarEstudante(id: string, patch: Partial<Omit<EstudanteRegistro, "id">>): Promise<void>;
  garantirEstudanteTurma(estudanteId: string, turmaId: string): Promise<void>;
  listarEmailsProprios(estudanteId: string): Promise<string[]>;
  adicionarEmailProprio(estudanteId: string, email: string): Promise<void>;

  buscarResponsavel(chaveHash: string): Promise<ResponsavelRegistro | null>;
  criarResponsavel(d: NovoResponsavel): Promise<string>;
  atualizarResponsavel(id: string, patch: Partial<Omit<ResponsavelRegistro, "id">>): Promise<void>;
  /** Cria o vínculo ou atualiza parentesco/legal quando não-nulos. */
  garantirVinculo(responsavelId: string, estudanteId: string, parentesco: string | null, legal: boolean | null): Promise<void>;
  estudantesDoResponsavel(responsavelId: string): Promise<string[]>;
  buscarUsuarioPorEmailHash(emailHash: string): Promise<string | null>;
  /** Responsável-contato que já está ligado a este usuário (usuario_id é único). */
  responsavelDoUsuario(usuarioId: string): Promise<string | null>;
  responsaveisSemUsuarioPorEmailHash(emailHash: string): Promise<string[]>;
  /** Vínculo do portal (responsaveis_estudantes); não faz nada se já existe. */
  garantirVinculoUsuario(usuarioId: string, estudanteId: string): Promise<void>;
}
