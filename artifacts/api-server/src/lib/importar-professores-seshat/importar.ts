// Orquestra a importação do JSON v1 de professores e grade: disciplinas → servidores → grade.
// Regras: servidores e disciplinas por upsert, nunca apaga, null não sobrescreve, listas aditivas;
// a grade (vínculos, aulas, jornada) do semestre é substituída só para grade_completa = true
// e só quando tudo dela foi resolvido. Mensagens identificam o servidor pelo nome — nunca e-mail ou chave.
import { descreverErroBanco } from "../erro-banco.js";
import { criptografarEmail } from "../crypto.js";
import { ehEmailFicticio, gerarEmailFicticio } from "../email-ficticio.js";
import type { AulaJson, ContratoProfessoresV1, JornadaJson, ServidorJson, VinculoJson } from "./contrato.js";
import {
  ErroEmailEmUso, ErroImportacao, ErroNomeDisciplinaEmUso, ErroSiglaEmUso,
  type GradeServidor, type NovoServidor, type RepositorioProfessores, type ServidorRegistro,
} from "./repositorio.js";
import { chaveNome, hashEmail, mesclar, normalizar, semRepetidos, sha256, siglaCandidata, unirListas } from "./regras.js";

export type ResultadoImportacaoProfessores = {
  servidores: { criados: number; atualizados: number; unidos: number };
  usuarios: { criados: number; ligados: number; semEmail: number };
  disciplinas: { criadas: number; existentes: number };
  ofertas: { criadas: number };
  coordenacao: { ligados: number };
  grade: { substituidas: number; mantidas: number; vinculos: number; aulas: number; jornada: number };
  erros: string[];
  imported: number;
};

export const CODIGO_MODULACAO_PENDENTE = "A DEFINIR";
const MAX_TENTATIVAS_SIGLA = 20;
const ROLE_DO_PERFIL: Record<string, string> = { professor: "professor", coordenador: "coordenador" };

// Só mensagens nossas (ErroImportacao) chegam ao usuário; erros do banco trazem parâmetros,
// então viram "erro ao gravar" + só o código do Postgres e nomes de regra/coluna.
function mensagem(err: unknown, generica = "erro ao gravar"): string {
  return err instanceof ErroImportacao ? err.message : descreverErroBanco(err, generica);
}

type Gravado = { id: string; usuarioId: string | null; nome: string };
type Turma = { id: string; cursoId: string };
type Resolvido<T> = { ok: T } | { erro: string };

export async function importarProfessoresSeshat(
  repo: RepositorioProfessores, c: ContratoProfessoresV1,
): Promise<ResultadoImportacaoProfessores> {
  const r: ResultadoImportacaoProfessores = {
    servidores: { criados: 0, atualizados: 0, unidos: 0 },
    usuarios: { criados: 0, ligados: 0, semEmail: 0 },
    disciplinas: { criadas: 0, existentes: 0 },
    ofertas: { criadas: 0 },
    coordenacao: { ligados: 0 },
    grade: { substituidas: 0, mantidas: 0, vinculos: 0, aulas: 0, jornada: 0 },
    erros: [],
    imported: 0,
  };

  // ── Passo 1: disciplinas ──────────────────────────────────────────────────
  const disciplinas = await importarDisciplinas(repo, c, r);

  // ── Passo 2: servidores (cada um na sua transação) ────────────────────────
  const servidores = semRepetidos(c.servidores, (s) => s.chave);
  const gravados = new Map<string, Gravado>();
  const roles = new Map<string, string | null>();
  // União nome: → email: só quando o JSON não traz outro servidor com esse nome
  // (a automação emite nome:X quando o mesmo nome tem dois e-mails: são pessoas diferentes).
  const contexto: ContextoUniao = {
    chavesDoJson: new Set(servidores.map((s) => sha256(s.chave))),
    nomesDoJson: new Map(),
  };
  for (const s of servidores) {
    const h = sha256(chaveNome(s.nome));
    contexto.nomesDoJson.set(h, (contexto.nomesDoJson.get(h) ?? 0) + 1);
  }
  const idsGravados = new Set<string>();
  for (const s of servidores) {
    try {
      const res = await repo.transacao(async (tx) => {
        const gravado = await gravarServidor(tx, s, roles, contexto);
        // Rede de segurança: dois servidores do JSON nunca caem no mesmo cadastro.
        if (idsGravados.has(gravado.id)) throw new ErroImportacao("cadastro já usado por outro servidor deste arquivo");
        return gravado;
      });
      idsGravados.add(res.id);
      gravados.set(s.chave, { id: res.id, usuarioId: res.usuarioId, nome: s.nome });
      r.servidores[res.criado ? "criados" : "atualizados"]++;
      if (res.unido) r.servidores.unidos++;
      if (res.usuarioCriado) r.usuarios.criados++;
      if (res.usuarioLigado) r.usuarios.ligados++;
      if (res.usuarioSemEmail) r.usuarios.semEmail++;
      r.coordenacao.ligados += res.coordenacoesNovas;
      r.erros.push(...res.avisos.map((a) => `Servidor "${s.nome}": ${a}`));
    } catch (err) {
      r.erros.push(`Servidor "${s.nome}": ${mensagem(err)}`);
    }
  }

  // ── Passo 3: grade ────────────────────────────────────────────────────────
  const chaves = new Set(servidores.map((s) => s.chave));
  const porServidor = <T extends { servidor: string }>(itens: T[], tipo: string) => {
    const m = new Map<string, T[]>();
    let fora = 0;
    for (const i of itens) {
      if (!chaves.has(i.servidor)) { fora++; continue; }
      m.set(i.servidor, [...(m.get(i.servidor) ?? []), i]);
    }
    if (fora) r.erros.push(`${fora} item(ns) de ${tipo} de servidor que não está na lista de servidores`);
    return m;
  };
  const vinculos = porServidor(c.vinculos, "vínculos");
  const aulas = porServidor(c.aulas, "aulas");
  const jornada = porServidor(c.jornada, "jornada");

  const resolvedor = criarResolvedor(repo, disciplinas);
  const ofertas = new Map<string, string>();

  for (const s of servidores) {
    const g = gravados.get(s.chave);
    if (!g) continue;
    if (!s.grade_completa) { r.grade.mantidas++; continue; }

    const plano = await resolverGrade(
      resolvedor, vinculos.get(s.chave) ?? [], aulas.get(s.chave) ?? [], jornada.get(s.chave) ?? [],
    );
    if ("erros" in plano) {
      r.grade.mantidas++;
      r.erros.push(...plano.erros.map((e) => `Servidor "${g.nome}": ${e} — grade mantida`));
      continue;
    }
    try {
      const novas = new Map<string, string>();
      let criadas = 0;
      const grade = await repo.transacao(async (tx) => {
        const idDaOferta = async (k: string, o: OfertaChave) => {
          const conhecida = ofertas.get(k) ?? novas.get(k);
          if (conhecida) return conhecida;
          const res = await tx.garantirOferta(o.disciplinaId, o.cursoId, o.turnoId);
          if (res.criada) criadas++;
          novas.set(k, res.id);
          return res.id;
        };
        const gs: GradeServidor = { vinculos: [], aulas: [], jornada: plano.jornada };
        for (const v of plano.vinculos) gs.vinculos.push({ turmaId: v.turmaId, ofertaId: await idDaOferta(v.ofertaChave, v.oferta), turmaArquivoEmails: v.turmaArquivoEmails });
        for (const a of plano.aulas) gs.aulas.push({ ...a.aula, ofertaId: await idDaOferta(a.ofertaChave, a.oferta) });
        await tx.substituirGrade(g.id, c.ano, c.semestre, gs);
        if (g.usuarioId) {
          for (const ofertaId of new Set(gs.vinculos.map((v) => v.ofertaId))) await tx.garantirUsuarioDisciplina(g.usuarioId, ofertaId);
        }
        return gs;
      });
      for (const [k, id] of novas) ofertas.set(k, id);
      r.ofertas.criadas += criadas;
      r.grade.substituidas++;
      r.grade.vinculos += grade.vinculos.length;
      r.grade.aulas += grade.aulas.length;
      r.grade.jornada += grade.jornada.length;
    } catch (err) {
      r.grade.mantidas++;
      r.erros.push(`Servidor "${g.nome}": grade não gravada — ${mensagem(err)}`);
    }
  }

  r.imported = r.servidores.criados + r.servidores.atualizados;
  return r;
}

// ── Disciplinas ─────────────────────────────────────────────────────────────

async function importarDisciplinas(
  repo: RepositorioProfessores, c: ContratoProfessoresV1, r: ResultadoImportacaoProfessores,
): Promise<Map<string, Resolvido<string>>> {
  const existentes = await repo.listarDisciplinas();
  const porNome = new Map<string, string>();
  for (const d of existentes) if (!porNome.has(normalizar(d.nome))) porNome.set(normalizar(d.nome), d.id);
  const siglas = new Set(existentes.map((d) => d.sigla));
  const resultado = new Map<string, Resolvido<string>>();

  for (const d of semRepetidos(c.disciplinas, (x) => normalizar(x.chave))) {
    const chave = normalizar(d.chave);
    const id = porNome.get(chave) ?? porNome.get(normalizar(d.nome));
    if (id) {
      resultado.set(chave, { ok: id });
      r.disciplinas.existentes++;
      continue;
    }
    try {
      const novo = await criarDisciplinaComSigla(repo, d.nome, siglas);
      resultado.set(chave, { ok: novo });
      porNome.set(chave, novo);
      r.disciplinas.criadas++;
    } catch (err) {
      resultado.set(chave, { erro: `disciplina "${d.nome}" não gravada` });
      r.erros.push(`Disciplina "${d.nome}": ${mensagem(err)}`);
    }
  }
  // Disciplina citada em vínculos sem constar de disciplinas[]: usar a já cadastrada.
  for (const v of c.vinculos) {
    const chave = normalizar(v.disciplina);
    if (resultado.has(chave)) continue;
    const id = porNome.get(chave);
    resultado.set(chave, id ? { ok: id } : { erro: `disciplina "${v.disciplina}" não está na lista de disciplinas` });
  }
  return resultado;
}

async function criarDisciplinaComSigla(repo: RepositorioProfessores, nome: string, siglas: Set<string>): Promise<string> {
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_SIGLA; tentativa++) {
    const sigla = siglaCandidata(nome, tentativa);
    if (siglas.has(sigla)) continue;
    try {
      const id = await repo.transacao((tx) => tx.criarDisciplina({ nome, sigla, codigoModulacao: CODIGO_MODULACAO_PENDENTE }));
      siglas.add(sigla);
      return id;
    } catch (err) {
      if (err instanceof ErroSiglaEmUso) { siglas.add(sigla); continue; }
      if (err instanceof ErroNomeDisciplinaEmUso) throw new ErroImportacao("disciplina já existe em outra escola");
      throw err;
    }
  }
  throw new ErroImportacao("não foi possível gerar uma sigla livre");
}

// ── Servidores ──────────────────────────────────────────────────────────────

type ResultadoServidor = {
  id: string; usuarioId: string | null; criado: boolean; unido: boolean;
  usuarioCriado: boolean; usuarioLigado: boolean; usuarioSemEmail: boolean; coordenacoesNovas: number; avisos: string[];
};

type ContextoUniao = { chavesDoJson: Set<string>; nomesDoJson: Map<string, number> };

const mesmaLista = (a: string[] | null, b: string[] | null) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

async function gravarServidor(
  tx: RepositorioProfessores, s: ServidorJson, roles: Map<string, string | null>, contexto: ContextoUniao,
): Promise<ResultadoServidor> {
  const chaveHash = sha256(s.chave);
  const nomeHash = sha256(chaveNome(s.nome));
  const emailHash = s.email ? hashEmail(s.email) : null;
  const avisos: string[] = [];

  let atual: ServidorRegistro | null = await tx.buscarServidorPorChave(chaveHash);
  let unido = false;
  if (!atual && emailHash) {
    const semEmail = await tx.servidoresSemEmailPorNome(nomeHash);
    const homonimoNoJson = (contexto.nomesDoJson.get(nomeHash) ?? 0) > 1;
    if (semEmail.length === 1 && !homonimoNoJson && !contexto.chavesDoJson.has(semEmail[0].chaveHash)) {
      atual = semEmail[0];
      unido = true;
    } else if (semEmail.length >= 1) {
      avisos.push("nome ambíguo para união com cadastro sem e-mail; criado cadastro novo");
    }
  }
  // Linha sem e-mail de quem já foi importado com e-mail: reutiliza o cadastro (sem trocar chave nem e-mail).
  if (!atual && !s.email) {
    const comEmail = await tx.servidoresComEmailPorNome(nomeHash);
    const homonimoNoJson = (contexto.nomesDoJson.get(nomeHash) ?? 0) > 1;
    if (comEmail.length === 1 && !homonimoNoJson && !contexto.chavesDoJson.has(comEmail[0].chaveHash)) {
      atual = comEmail[0];
      avisos.push("veio sem e-mail; usado o cadastro existente");
    }
  }

  let id: string;
  let usuarioId: string | null;
  if (atual) {
    const patch: Partial<NovoServidor> = mesclar(
      { nome: atual.nome, cargasTexto: atual.cargasTexto, cargaHoraria: atual.cargaHoraria },
      { nome: s.nome, cargasTexto: s.cargas_texto, cargaHoraria: s.carga_horaria },
    );
    if (atual.nomeHash !== nomeHash) patch.nomeHash = nomeHash;
    if (unido) patch.chaveHash = chaveHash;
    if (s.email && emailHash !== atual.emailHash) {
      patch.emailEncrypted = criptografarEmail(s.email.trim().toLowerCase());
      patch.emailHash = emailHash;
    }
    for (const [campo, novos] of [["perfis", s.perfis], ["funcoes", s.funcoes], ["abas", s.abas]] as const) {
      const unidos = unirListas(atual[campo], novos);
      if (!mesmaLista(unidos, atual[campo])) patch[campo] = unidos;
    }
    if (Object.keys(patch).length) await tx.atualizarServidor(atual.id, patch);
    id = atual.id;
    usuarioId = atual.usuarioId;
  } else {
    id = await tx.criarServidor({
      chaveHash, nomeHash, nome: s.nome,
      emailEncrypted: s.email ? criptografarEmail(s.email.trim().toLowerCase()) : null,
      emailHash, usuarioId: null,
      perfis: unirListas(null, s.perfis), funcoes: unirListas(null, s.funcoes), abas: unirListas(null, s.abas),
      cargasTexto: s.cargas_texto, cargaHoraria: s.carga_horaria,
    });
    usuarioId = null;
  }

  let usuarioCriado = false;
  let usuarioLigado = false;
  let usuarioSemEmail = false;
  // Perfis do servidor (todos os do cadastro, após a união) → roles; role ausente impede criar/ligar.
  const perfis = unirListas(atual?.perfis ?? null, s.perfis) ?? [];
  const roleIds: string[] = [];
  let faltaRole = false;
  for (const nomeRole of new Set(perfis.map((p) => ROLE_DO_PERFIL[p]).filter(Boolean))) {
    if (!roles.has(nomeRole)) roles.set(nomeRole, await tx.buscarRole(nomeRole));
    const roleId = roles.get(nomeRole);
    if (roleId) roleIds.push(roleId);
    else { faltaRole = true; avisos.push(`perfil ${nomeRole} não cadastrado no Seshat; usuário não criado`); }
  }

  if (emailHash && s.email) {
    const emailReal = s.email.trim().toLowerCase();
    if (!usuarioId && !faltaRole) {
      const existente = await tx.buscarUsuarioPorEmailHash(emailHash);
      if (existente) {
        const dono = await tx.servidorDoUsuario(existente);
        if (dono && dono !== id) avisos.push("usuário já ligado a outro servidor");
        else { usuarioId = existente; usuarioLigado = true; }
      } else {
        try {
          usuarioId = await tx.criarUsuario({ nome: s.nome, emailEncrypted: criptografarEmail(emailReal), emailHash });
          usuarioCriado = true;
        } catch (err) {
          if (!(err instanceof ErroEmailEmUso)) throw err;
          avisos.push("e-mail já usado em outra escola; servidor gravado sem usuário");
        }
      }
      if (usuarioId) await tx.atualizarServidor(id, { usuarioId });
    } else if (usuarioId && ehEmailFicticio(await tx.emailDoUsuario(usuarioId))) {
      // O e-mail real chegou para quem entrou com e-mail pendente: troca o fictício pelo real.
      try {
        await tx.atualizarEmailUsuario(usuarioId, { emailEncrypted: criptografarEmail(emailReal), emailHash });
      } catch (err) {
        if (!(err instanceof ErroEmailEmUso)) throw err;
        avisos.push("e-mail já usado por outro usuário; mantido e-mail pendente");
      }
    }
  } else if (!usuarioId && !faltaRole && !atual?.emailHash) {
    // Sem e-mail: usuário com e-mail fictício (entra pelo código de acesso) até o real ser informado.
    const ficticio = gerarEmailFicticio();
    usuarioId = await tx.criarUsuario({ nome: s.nome, emailEncrypted: criptografarEmail(ficticio), emailHash: hashEmail(ficticio) });
    usuarioCriado = true;
    usuarioSemEmail = true;
    avisos.push("sem e-mail; usuário criado com e-mail pendente (entra pelo código de acesso)");
    await tx.atualizarServidor(id, { usuarioId });
  }
  if (usuarioId) for (const roleId of roleIds) await tx.garantirUsuarioRole(usuarioId, roleId);

  // Coordenador com usuário → cursos que coordena (coordenador_cursos); só acrescenta, nunca remove.
  let coordenacoesNovas = 0;
  if (usuarioId && (s.perfis ?? []).includes("coordenador")) {
    for (const sigla of s.cursos ?? []) {
      const cursoId = await tx.buscarCursoPorSigla(sigla);
      if (!cursoId) { avisos.push(`curso "${sigla}" não encontrado; coordenação não ligada`); continue; }
      if (await tx.garantirCoordenadorCurso(usuarioId, cursoId)) coordenacoesNovas++;
    }
  }

  return { id, usuarioId, criado: !atual, unido, usuarioCriado, usuarioLigado, usuarioSemEmail, coordenacoesNovas, avisos };
}

// ── Grade ───────────────────────────────────────────────────────────────────

type OfertaChave = { disciplinaId: string; cursoId: string; turnoId: string };

type Resolvedor = {
  turma(sigla: string): Promise<Resolvido<Turma>>;
  turno(nome: string): Promise<Resolvido<string>>;
  disciplina(chave: string): Resolvido<string>;
};

function criarResolvedor(repo: RepositorioProfessores, disciplinas: Map<string, Resolvido<string>>): Resolvedor {
  const turmas = new Map<string, Resolvido<Turma>>();
  let turnos: Map<string, string> | null = null;
  return {
    async turma(sigla) {
      const k = sigla.toLowerCase();
      const conhecida = turmas.get(k);
      if (conhecida) return conhecida;
      let res: Resolvido<Turma>;
      try {
        const achadas = await repo.buscarTurmasPorSigla(sigla);
        res = achadas.length === 1 ? { ok: achadas[0] }
          : { erro: achadas.length === 0 ? `turma "${sigla}" não encontrada (importe a base de alunos antes)` : `turma "${sigla}" ambígua` };
      } catch {
        res = { erro: `turma "${sigla}": erro ao consultar` };
      }
      turmas.set(k, res);
      return res;
    },
    async turno(nome) {
      if (!turnos) turnos = new Map((await repo.listarTurnos()).map((t) => [normalizar(t.nome), t.id]));
      const id = turnos.get(normalizar(nome));
      return id ? { ok: id } : { erro: `turno "${nome}" não encontrado` };
    },
    disciplina(chave) {
      return disciplinas.get(normalizar(chave)) ?? { erro: `disciplina "${chave}" não encontrada` };
    },
  };
}

type PlanoGrade = {
  vinculos: { turmaId: string; ofertaChave: string; oferta: OfertaChave; turmaArquivoEmails: string | null }[];
  aulas: { aula: Omit<GradeServidor["aulas"][number], "ofertaId">; ofertaChave: string; oferta: OfertaChave }[];
  jornada: GradeServidor["jornada"];
};

async function resolverGrade(
  rs: Resolvedor, vinculos: VinculoJson[], aulas: AulaJson[], jornada: JornadaJson[],
): Promise<PlanoGrade | { erros: string[] }> {
  const erros: string[] = [];
  const plano: PlanoGrade = { vinculos: [], aulas: [], jornada: [] };
  const porVinculo = new Map<string, { turmaId: string; ofertaChave: string; oferta: OfertaChave }>();
  const chaveVinculo = (turma: string, disciplina: string) => `${turma.toLowerCase()}|${normalizar(disciplina)}`;

  for (const v of vinculos) {
    const turma = await rs.turma(v.turma);
    const turno = await rs.turno(v.turno);
    const disciplina = rs.disciplina(v.disciplina);
    const falhas = [turma, turno, disciplina].filter((x): x is { erro: string } => "erro" in x).map((x) => x.erro);
    if (falhas.length || !("ok" in turma) || !("ok" in turno) || !("ok" in disciplina)) { erros.push(...falhas); continue; }
    const oferta = { disciplinaId: disciplina.ok, cursoId: turma.ok.cursoId, turnoId: turno.ok };
    const ofertaChave = `${oferta.disciplinaId}|${oferta.cursoId}|${oferta.turnoId}`;
    const item = { turmaId: turma.ok.id, ofertaChave, oferta };
    porVinculo.set(chaveVinculo(v.turma, v.disciplina), item);
    plano.vinculos.push({ ...item, turmaArquivoEmails: v.turma_arquivo_emails });
  }

  for (const a of aulas) {
    const v = porVinculo.get(chaveVinculo(a.turma, a.disciplina));
    if (!v) {
      const turma = await rs.turma(a.turma);
      erros.push("erro" in turma ? turma.erro : `aula em "${a.turma}" sem vínculo correspondente`);
      continue;
    }
    plano.aulas.push({
      aula: { turmaId: v.turmaId, diaSemana: a.dia_semana, horaInicio: a.hora_inicio, horaFim: a.hora_fim },
      ofertaChave: v.ofertaChave, oferta: v.oferta,
    });
  }

  if (erros.length) return { erros: [...new Set(erros)] };

  plano.vinculos = semRepetidos(plano.vinculos, (v) => `${v.turmaId}|${v.ofertaChave}`);
  plano.aulas = semRepetidos(plano.aulas, (a) => `${a.aula.turmaId}|${a.aula.diaSemana}|${a.aula.horaInicio}`);
  plano.jornada = semRepetidos(
    jornada.map((j) => ({ diaSemana: j.dia_semana, horaInicio: j.hora_inicio, horaFim: j.hora_fim, atividade: j.atividade, texto: j.texto })),
    (j) => JSON.stringify(j),
  );
  return plano;
}
