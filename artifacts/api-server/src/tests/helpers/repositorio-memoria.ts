// Repositório em memória para testar a importação da base de alunos sem banco.
// Simula um único tenant; `registrosOcupados` simula registros de outros tenants.
import { randomUUID } from "crypto";
import {
  ErroRegistroDuplicado,
  type EstudanteRegistro, type NovoEstudante, type NovoResponsavel,
  type RepositorioImportacao, type ResponsavelRegistro,
} from "../../lib/importar-base-alunos/repositorio.js";

export type DadosMemoria = {
  turnos: { id: string; nome: string }[];
  cursos: { id: string; sigla: string; nome: string }[];
  turmas: { id: string; sigla: string; descricao: string; cursoId: string; modulo: string | null; ano?: number | null; semestre?: number | null }[];
  turmaTurnos: { turmaId: string; turnoId: string }[];
  estudantes: (EstudanteRegistro & { chaveImportacao: string; registro: string; turmaId: string })[];
  estudanteTurmas: { estudanteId: string; turmaId: string }[];
  emails: { estudanteId: string; email: string }[];
  responsaveis: (ResponsavelRegistro & { chaveHash: string })[];
  vinculos: { responsavelId: string; estudanteId: string; parentesco: string | null; legal: boolean }[];
  usuarios: { id: string; emailHash: string }[];
  vinculosUsuario: { usuarioId: string; estudanteId: string }[];
  registrosOcupados: Set<string>;
};

export function criarRepositorioMemoria(): RepositorioImportacao & { dados: DadosMemoria } {
  let dados: DadosMemoria = {
    turnos: [], cursos: [], turmas: [], turmaTurnos: [], estudantes: [], estudanteTurmas: [],
    emails: [], responsaveis: [], vinculos: [], usuarios: [], vinculosUsuario: [], registrosOcupados: new Set(),
  };
  const lower = (s: string) => s.toLowerCase();

  const repo: RepositorioImportacao & { dados: DadosMemoria } = {
    get dados() { return dados; },
    async transacao(fn) {
      const copia = structuredClone(dados);
      try {
        return await fn(repo);
      } catch (e) {
        dados = copia;
        throw e;
      }
    },
    async buscarTurno(nome) { return dados.turnos.find((t) => lower(t.nome) === lower(nome))?.id ?? null; },
    async criarTurno(nome) { const id = randomUUID(); dados.turnos.push({ id, nome }); return id; },
    async buscarCurso(sigla, nome) {
      return dados.cursos.find((c) => lower(c.sigla) === lower(sigla) || lower(c.nome) === lower(nome))?.id ?? null;
    },
    async criarCurso(d) { const id = randomUUID(); dados.cursos.push({ id, ...d }); return id; },
    async buscarTurmasPorSigla(sigla) {
      return dados.turmas.filter((t) => lower(t.sigla) === lower(sigla)).map((t) => ({ id: t.id, modulo: t.modulo }));
    },
    async criarTurma(d) { const id = randomUUID(); dados.turmas.push({ id, ...d, ano: d.ano ?? null, semestre: d.semestre ?? null }); return id; },
    async definirModuloTurma(turmaId, modulo) { dados.turmas.find((t) => t.id === turmaId)!.modulo = modulo; },
    async garantirTurmaTurno(turmaId, turnoId) {
      if (!dados.turmaTurnos.some((x) => x.turmaId === turmaId && x.turnoId === turnoId)) dados.turmaTurnos.push({ turmaId, turnoId });
    },
    async buscarEstudantePorChave(chave) {
      const e = dados.estudantes.find((x) => x.chaveImportacao === chave);
      return e ? { ...e } : null;
    },
    async registroEmUso(registro) { return dados.estudantes.some((e) => e.registro === registro); },
    async criarEstudante(d: NovoEstudante) {
      if (dados.registrosOcupados.has(d.registro) || dados.estudantes.some((e) => e.registro === d.registro)) {
        throw new ErroRegistroDuplicado(d.registro);
      }
      const id = randomUUID();
      dados.estudantes.push({ id, ...d });
      return id;
    },
    async atualizarEstudante(id, patch) { Object.assign(dados.estudantes.find((e) => e.id === id)!, patch); },
    async garantirEstudanteTurma(estudanteId, turmaId) {
      if (!dados.estudanteTurmas.some((x) => x.estudanteId === estudanteId && x.turmaId === turmaId)) {
        dados.estudanteTurmas.push({ estudanteId, turmaId });
      }
    },
    async listarEmailsProprios(estudanteId) { return dados.emails.filter((x) => x.estudanteId === estudanteId).map((x) => x.email); },
    async adicionarEmailProprio(estudanteId, email) { dados.emails.push({ estudanteId, email }); },
    async buscarResponsavel(chaveHash) {
      const r = dados.responsaveis.find((x) => x.chaveHash === chaveHash);
      return r ? { ...r } : null;
    },
    async criarResponsavel(d: NovoResponsavel) {
      if (d.usuarioId && dados.responsaveis.some((r) => r.usuarioId === d.usuarioId)) throw new Error("unique usuario_id");
      const id = randomUUID(); dados.responsaveis.push({ id, ...d }); return id;
    },
    async atualizarResponsavel(id, patch) {
      if (patch.usuarioId && dados.responsaveis.some((r) => r.id !== id && r.usuarioId === patch.usuarioId)) throw new Error("unique usuario_id");
      Object.assign(dados.responsaveis.find((r) => r.id === id)!, patch);
    },
    async responsavelDoUsuario(usuarioId) { return dados.responsaveis.find((r) => r.usuarioId === usuarioId)?.id ?? null; },
    async garantirVinculo(responsavelId, estudanteId, parentesco, legal) {
      const v = dados.vinculos.find((x) => x.responsavelId === responsavelId && x.estudanteId === estudanteId);
      if (!v) { dados.vinculos.push({ responsavelId, estudanteId, parentesco, legal: legal ?? true }); return; }
      if (parentesco !== null) v.parentesco = parentesco;
      if (legal !== null) v.legal = legal;
    },
    async estudantesDoResponsavel(responsavelId) {
      return dados.vinculos.filter((v) => v.responsavelId === responsavelId).map((v) => v.estudanteId);
    },
    async buscarUsuarioPorEmailHash(emailHash) { return dados.usuarios.find((u) => u.emailHash === emailHash)?.id ?? null; },
    async responsaveisSemUsuarioPorEmailHash(emailHash) {
      return dados.responsaveis.filter((r) => r.emailHash === emailHash && !r.usuarioId).map((r) => r.id);
    },
    async garantirVinculoUsuario(usuarioId, estudanteId) {
      if (!dados.vinculosUsuario.some((x) => x.usuarioId === usuarioId && x.estudanteId === estudanteId)) {
        dados.vinculosUsuario.push({ usuarioId, estudanteId });
      }
    },
  };
  return repo;
}
