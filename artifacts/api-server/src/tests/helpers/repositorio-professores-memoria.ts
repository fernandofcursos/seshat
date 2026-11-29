// Repositório em memória para testar a importação de professores e grade sem banco.
// Simula um tenant ("a"); usuários de "outra" escola só aparecem na unicidade do e-mail,
// e `siglasOcultas` simula siglas de disciplinas de outras escolas (invisíveis pelo RLS).
import { randomUUID } from "crypto";
import {
  ErroEmailEmUso, ErroSiglaEmUso, ErroNomeDisciplinaEmUso,
  type GradeServidor, type NovoServidor, type RepositorioProfessores, type ServidorRegistro,
} from "../../lib/importar-professores-seshat/repositorio.js";
import { descriptografarEmail } from "../../lib/crypto.js";

export type DadosProfessoresMemoria = {
  disciplinas: { id: string; nome: string; sigla: string; codigoModulacao: string }[];
  servidores: ServidorRegistro[];
  usuarios: { id: string; nome: string; emailHash: string; emailEncrypted?: string; escola: "a" | "outra" }[];
  roles: { id: string; nome: string }[];
  usuariosRoles: { usuarioId: string; roleId: string }[];
  turmas: { id: string; sigla: string; cursoId: string }[];
  cursos: { id: string; sigla: string }[];
  coordenadorCursos: { usuarioId: string; cursoId: string }[];
  turnos: { id: string; nome: string }[];
  ofertas: { id: string; disciplinaId: string; cursoId: string; turnoId: string }[];
  vinculos: { servidorId: string; turmaId: string; ofertaId: string; ano: number; semestre: number; turmaArquivoEmails: string | null }[];
  aulas: { servidorId: string | null; turmaId: string; ofertaId: string | null; diaSemana: number; horaInicio: string; horaFim: string; ano: number; semestre: number }[];
  jornada: { servidorId: string; ano: number; semestre: number; diaSemana: number; horaInicio: string; horaFim: string | null; atividade: string; texto: string | null }[];
  usuarioDisciplinas: { usuarioId: string; ofertaId: string }[];
  siglasOcultas: Set<string>;
  nomesOcultos: Set<string>;
};

export function criarRepositorioProfessoresMemoria(): RepositorioProfessores & { dados: DadosProfessoresMemoria } {
  let dados: DadosProfessoresMemoria = {
    disciplinas: [], servidores: [], usuarios: [], roles: [], usuariosRoles: [], turmas: [], turnos: [],
    cursos: [], coordenadorCursos: [],
    ofertas: [], vinculos: [], aulas: [], jornada: [], usuarioDisciplinas: [],
    siglasOcultas: new Set(), nomesOcultos: new Set(),
  };

  const repo: RepositorioProfessores & { dados: DadosProfessoresMemoria } = {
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
    async listarDisciplinas() {
      return dados.disciplinas.map(({ id, nome, sigla }) => ({ id, nome, sigla }));
    },
    async criarDisciplina(d) {
      if (dados.siglasOcultas.has(d.sigla) || dados.disciplinas.some((x) => x.sigla === d.sigla)) throw new ErroSiglaEmUso(d.sigla);
      if (dados.nomesOcultos.has(d.nome) || dados.disciplinas.some((x) => x.nome === d.nome)) throw new ErroNomeDisciplinaEmUso(d.nome);
      const id = randomUUID();
      dados.disciplinas.push({ id, ...d });
      return id;
    },
    async buscarServidorPorChave(chaveHash) {
      return structuredClone(dados.servidores.find((s) => s.chaveHash === chaveHash) ?? null);
    },
    async servidoresSemEmailPorNome(nomeHash) {
      return structuredClone(dados.servidores.filter((s) => s.nomeHash === nomeHash && !s.emailHash));
    },
    async servidoresComEmailPorNome(nomeHash) {
      return structuredClone(dados.servidores.filter((s) => s.nomeHash === nomeHash && !!s.emailHash));
    },
    async criarServidor(d: NovoServidor) {
      if (dados.servidores.some((s) => s.chaveHash === d.chaveHash)) throw new Error("uq_servidores_chave");
      const id = randomUUID();
      dados.servidores.push({ id, ...structuredClone(d) });
      return id;
    },
    async atualizarServidor(id, patch) {
      const s = dados.servidores.find((x) => x.id === id)!;
      Object.assign(s, structuredClone(patch));
    },
    async buscarUsuarioPorEmailHash(emailHash) {
      return dados.usuarios.find((u) => u.emailHash === emailHash && u.escola === "a")?.id ?? null;
    },
    async servidorDoUsuario(usuarioId) {
      return dados.servidores.find((s) => s.usuarioId === usuarioId)?.id ?? null;
    },
    async criarUsuario(d) {
      if (dados.usuarios.some((u) => u.emailHash === d.emailHash)) throw new ErroEmailEmUso();
      const id = randomUUID();
      dados.usuarios.push({ id, nome: d.nome, emailHash: d.emailHash, emailEncrypted: d.emailEncrypted, escola: "a" });
      return id;
    },
    async emailDoUsuario(usuarioId) {
      const u = dados.usuarios.find((x) => x.id === usuarioId && x.escola === "a");
      return u?.emailEncrypted ? descriptografarEmail(u.emailEncrypted) : null;
    },
    async atualizarEmailUsuario(usuarioId, d) {
      if (dados.usuarios.some((u) => u.emailHash === d.emailHash && u.id !== usuarioId)) throw new ErroEmailEmUso();
      const u = dados.usuarios.find((x) => x.id === usuarioId)!;
      u.emailEncrypted = d.emailEncrypted;
      u.emailHash = d.emailHash;
    },
    async buscarRole(nome) {
      return dados.roles.find((r) => r.nome === nome)?.id ?? null;
    },
    async garantirUsuarioRole(usuarioId, roleId) {
      if (!dados.usuariosRoles.some((x) => x.usuarioId === usuarioId && x.roleId === roleId)) dados.usuariosRoles.push({ usuarioId, roleId });
    },
    async buscarCursoPorSigla(sigla) {
      return dados.cursos.find((c) => c.sigla.toLowerCase() === sigla.toLowerCase())?.id ?? null;
    },
    async garantirCoordenadorCurso(usuarioId, cursoId) {
      if (dados.coordenadorCursos.some((x) => x.usuarioId === usuarioId && x.cursoId === cursoId)) return false;
      dados.coordenadorCursos.push({ usuarioId, cursoId });
      return true;
    },
    async buscarTurmasPorSigla(sigla) {
      return dados.turmas.filter((t) => t.sigla.toLowerCase() === sigla.toLowerCase()).map(({ id, cursoId }) => ({ id, cursoId }));
    },
    async listarTurnos() {
      return [...dados.turnos];
    },
    async garantirOferta(disciplinaId, cursoId, turnoId) {
      const o = dados.ofertas.find((x) => x.disciplinaId === disciplinaId && x.cursoId === cursoId && x.turnoId === turnoId);
      if (o) return { id: o.id, criada: false };
      const id = randomUUID();
      dados.ofertas.push({ id, disciplinaId, cursoId, turnoId });
      return { id, criada: true };
    },
    async substituirGrade(servidorId, ano, semestre, g: GradeServidor) {
      const doSemestre = (x: { servidorId: string | null; ano: number; semestre: number }) =>
        x.servidorId === servidorId && x.ano === ano && x.semestre === semestre;
      dados.vinculos = dados.vinculos.filter((x) => !doSemestre(x));
      dados.aulas = dados.aulas.filter((x) => !doSemestre(x));
      dados.jornada = dados.jornada.filter((x) => !doSemestre(x));
      for (const v of g.vinculos) dados.vinculos.push({ servidorId, ano, semestre, ...v });
      for (const a of g.aulas) {
        const ocupado = dados.aulas.some((x) => x.servidorId === servidorId && x.turmaId === a.turmaId
          && x.diaSemana === a.diaSemana && x.horaInicio === a.horaInicio && x.ano === ano && x.semestre === semestre);
        if (ocupado) throw new Error("uq_slot_turma");
        dados.aulas.push({ servidorId, ano, semestre, ...a });
      }
      for (const j of g.jornada) dados.jornada.push({ servidorId, ano, semestre, ...j });
    },
    async garantirUsuarioDisciplina(usuarioId, ofertaId) {
      if (!dados.usuarioDisciplinas.some((x) => x.usuarioId === usuarioId && x.ofertaId === ofertaId)) dados.usuarioDisciplinas.push({ usuarioId, ofertaId });
    },
  };
  return repo;
}
