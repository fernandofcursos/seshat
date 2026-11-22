// Orquestra a importação do JSON v1: turmas → alunos → responsáveis.
// Regras: upsert pela chave; nunca apaga; null não sobrescreve; listas aditivas.
// Mensagens de erro identificam o aluno pelo nome — nunca CPF, telefone ou chave.
import { criptografarEmail, descriptografarEmail } from "../crypto.js";
import type { ContratoV1, EstudanteJson, ResponsavelJson, TurmaJson } from "./contrato.js";
import { ErroRegistroDuplicado, type EstudanteRegistro, type NovoEstudante, type RepositorioImportacao } from "./repositorio.js";
import { hashCpf, mapearModulo, mesclar, registroCandidato, sha256, unirTelefones } from "./regras.js";

export type ResultadoImportacao = {
  estudantes: { criados: number; atualizados: number };
  responsaveis: { criados: number; atualizados: number };
  turmas: { criadas: number; existentes: number };
  cursos: { criados: number };
  turnos: { criados: number };
  erros: string[];
  imported: number;
};

const MAX_TENTATIVAS_REGISTRO = 20;

type Resolucao = { id: string } | { erro: string };

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : "erro";
}

function cpfMudou(cpfEncryptedAtual: string | null, cpfNovo: string): boolean {
  if (!cpfEncryptedAtual) return true;
  try {
    return descriptografarEmail(cpfEncryptedAtual) !== cpfNovo;
  } catch {
    return true;
  }
}

export async function importarBaseAlunos(repo: RepositorioImportacao, c: ContratoV1): Promise<ResultadoImportacao> {
  const r: ResultadoImportacao = {
    estudantes: { criados: 0, atualizados: 0 },
    responsaveis: { criados: 0, atualizados: 0 },
    turmas: { criadas: 0, existentes: 0 },
    cursos: { criados: 0 },
    turnos: { criados: 0 },
    erros: [],
    imported: 0,
  };

  // ── Passo 1: turmas usadas por algum aluno ────────────────────────────────
  const usadas = new Set(c.estudantes.flatMap((e) => e.turmas.map((s) => s.toLowerCase())));
  const turmas = new Map<string, Resolucao>();
  for (const t of c.turmas) {
    const k = t.sigla.toLowerCase();
    if (!usadas.has(k) || turmas.has(k)) continue;
    try {
      const id = await repo.transacao((tx) => resolverTurma(tx, t, r));
      turmas.set(k, { id });
    } catch (err) {
      turmas.set(k, { erro: mensagem(err) });
      r.erros.push(`Turma "${t.sigla}": ${mensagem(err)}`);
    }
  }

  // Turma citada pelo aluno mas ausente de turmas[]: procurar a já cadastrada.
  async function turmaDoAluno(sigla: string): Promise<Resolucao> {
    const k = sigla.toLowerCase();
    const conhecida = turmas.get(k);
    if (conhecida) return conhecida;
    const achadas = await repo.buscarTurmasPorSigla(sigla);
    const res: Resolucao = achadas.length === 1 ? { id: achadas[0].id }
      : { erro: achadas.length === 0 ? "não encontrada" : "ambígua" };
    turmas.set(k, res);
    return res;
  }

  // ── Passo 2: alunos (cada um em sua transação) ────────────────────────────
  const responsaveisVistos = new Set<string>();
  for (const e of c.estudantes) {
    const turmaIds: string[] = [];
    const errosTurma: string[] = [];
    for (const sigla of e.turmas) {
      const res = await turmaDoAluno(sigla);
      if ("id" in res) { if (!turmaIds.includes(res.id)) turmaIds.push(res.id); }
      else errosTurma.push(`Aluno "${e.nome}": turma "${sigla}" ${res.erro}`);
    }
    try {
      const status = await repo.transacao((tx) => gravarAluno(tx, e, turmaIds, responsaveisVistos, r));
      if (status === "sem-turma") {
        r.erros.push(...errosTurma, ...(errosTurma.length ? [] : [`Aluno "${e.nome}": nenhuma turma válida`]));
        continue;
      }
      r.estudantes[status === "criado" ? "criados" : "atualizados"]++;
      r.erros.push(...errosTurma);
    } catch (err) {
      r.erros.push(...errosTurma, `Aluno "${e.nome}": ${mensagem(err)}`);
    }
  }

  r.imported = r.estudantes.criados + r.estudantes.atualizados;
  return r;
}

async function resolverTurma(tx: RepositorioImportacao, t: TurmaJson, r: ResultadoImportacao): Promise<string> {
  let turnoId: string | null = null;
  if (t.turno) {
    turnoId = await tx.buscarTurno(t.turno);
    if (!turnoId) { turnoId = await tx.criarTurno(t.turno); r.turnos.criados++; }
  }
  const modulo = mapearModulo(t.modulo, t.periodo);
  const achadas = await tx.buscarTurmasPorSigla(t.sigla);
  if (achadas.length > 1) throw new Error("sigla ambígua");

  let turmaId: string;
  if (achadas.length === 1) {
    turmaId = achadas[0].id;
    if (!achadas[0].modulo && modulo) await tx.definirModuloTurma(turmaId, modulo);
    r.turmas.existentes++;
  } else {
    const siglaCurso = t.sigla_curso ?? t.curso;
    const nomeCurso = t.curso ?? t.sigla_curso;
    if (!siglaCurso || !nomeCurso) throw new Error("curso não informado");
    let cursoId = await tx.buscarCurso(siglaCurso, nomeCurso);
    if (!cursoId) { cursoId = await tx.criarCurso({ sigla: siglaCurso, nome: nomeCurso }); r.cursos.criados++; }
    turmaId = await tx.criarTurma({ sigla: t.sigla, descricao: t.sigla, cursoId, modulo });
    r.turmas.criadas++;
  }
  if (turnoId) await tx.garantirTurmaTurno(turmaId, turnoId);
  return turmaId;
}

function camposPessoais(e: EstudanteJson): Partial<Omit<EstudanteRegistro, "id" | "cpfEncrypted" | "cpfHash" | "telefones">> {
  return {
    nome: e.nome,
    dataNascimento: e.data_nascimento,
    sexo: e.sexo,
    nomeMae: e.filiacao_1,
    filiacao2: e.filiacao_2,
    anee: e.anee,
    dataMatricula: e.data_matricula,
    idBancoGeral: e.id_banco_geral,
  };
}

async function gravarAluno(
  tx: RepositorioImportacao, e: EstudanteJson, turmaIds: string[],
  responsaveisVistos: Set<string>, r: ResultadoImportacao,
): Promise<"criado" | "atualizado" | "sem-turma"> {
  const atual = await tx.buscarEstudantePorChave(e.chave);
  let estudanteId: string;
  let status: "criado" | "atualizado";

  if (atual) {
    const patch: Partial<Omit<EstudanteRegistro, "id">> = mesclar(atual, camposPessoais(e));
    if (e.cpf && cpfMudou(atual.cpfEncrypted, e.cpf)) {
      patch.cpfEncrypted = criptografarEmail(e.cpf);
      patch.cpfHash = hashCpf(e.cpf);
    }
    const telefones = unirTelefones(atual.telefones, e.telefones);
    if (telefones.length !== (atual.telefones ?? []).length) patch.telefones = telefones;
    if (Object.keys(patch).length) await tx.atualizarEstudante(atual.id, patch);
    estudanteId = atual.id;
    status = "atualizado";
  } else {
    if (!turmaIds.length) return "sem-turma";
    const p = camposPessoais(e);
    const dados = {
      nome: e.nome,
      dataNascimento: p.dataNascimento ?? null, sexo: p.sexo ?? null, nomeMae: p.nomeMae ?? null,
      filiacao2: p.filiacao2 ?? null, anee: p.anee ?? null, dataMatricula: p.dataMatricula ?? null,
      idBancoGeral: p.idBancoGeral ?? null,
      cpfEncrypted: e.cpf ? criptografarEmail(e.cpf) : null,
      cpfHash: hashCpf(e.cpf),
      telefones: e.telefones ? unirTelefones(null, e.telefones) : null,
      chaveImportacao: e.chave,
      turmaId: turmaIds[0],
    };
    estudanteId = await criarComRegistroLivre(tx, e, dados);
    status = "criado";
  }

  for (const turmaId of turmaIds) await tx.garantirEstudanteTurma(estudanteId, turmaId);

  if (e.email) {
    const emails = await tx.listarEmailsProprios(estudanteId);
    if (!emails.some((m) => m.toLowerCase() === e.email!.toLowerCase())) await tx.adicionarEmailProprio(estudanteId, e.email);
  }

  for (const resp of e.responsaveis ?? []) await gravarResponsavel(tx, resp, estudanteId, responsaveisVistos, r);
  return status;
}

async function criarComRegistroLivre(
  tx: RepositorioImportacao, e: EstudanteJson,
  dados: Omit<NovoEstudante, "registro">,
): Promise<string> {
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_REGISTRO; tentativa++) {
    const registro = registroCandidato(e.id_banco_geral, e.chave, tentativa);
    if (await tx.registroEmUso(registro)) continue;
    try {
      return await tx.criarEstudante({ ...dados, registro });
    } catch (err) {
      if (err instanceof ErroRegistroDuplicado) continue;
      throw err;
    }
  }
  throw new Error("não foi possível gerar um registro livre");
}

async function gravarResponsavel(
  tx: RepositorioImportacao, resp: ResponsavelJson, estudanteId: string,
  vistos: Set<string>, r: ResultadoImportacao,
): Promise<void> {
  const chaveHash = sha256(resp.chave);
  const emailHash = resp.email ? sha256(resp.email.toLowerCase()) : null;
  const atual = await tx.buscarResponsavel(chaveHash);
  let id: string;
  let usuarioId: string | null;

  if (atual) {
    const patch: Parameters<RepositorioImportacao["atualizarResponsavel"]>[1] = mesclar(atual, { nome: resp.nome });
    if (resp.cpf && cpfMudou(atual.cpfEncrypted, resp.cpf)) {
      patch.cpfEncrypted = criptografarEmail(resp.cpf);
      patch.cpfHash = hashCpf(resp.cpf);
    }
    if (resp.email && emailHash !== atual.emailHash) {
      patch.emailEncrypted = criptografarEmail(resp.email);
      patch.emailHash = emailHash;
    }
    const telefones = unirTelefones(atual.telefones, resp.telefones);
    if (telefones.length !== (atual.telefones ?? []).length) patch.telefones = telefones;
    usuarioId = atual.usuarioId;
    if (!usuarioId && emailHash) {
      usuarioId = await tx.buscarUsuarioPorEmailHash(emailHash);
      if (usuarioId) patch.usuarioId = usuarioId;
    }
    if (Object.keys(patch).length) await tx.atualizarResponsavel(atual.id, patch);
    id = atual.id;
    if (!vistos.has(id)) r.responsaveis.atualizados++;
  } else {
    usuarioId = emailHash ? await tx.buscarUsuarioPorEmailHash(emailHash) : null;
    id = await tx.criarResponsavel({
      chaveHash,
      nome: resp.nome,
      cpfEncrypted: resp.cpf ? criptografarEmail(resp.cpf) : null,
      cpfHash: hashCpf(resp.cpf),
      emailEncrypted: resp.email ? criptografarEmail(resp.email) : null,
      emailHash,
      telefones: resp.telefones ? unirTelefones(null, resp.telefones) : null,
      usuarioId,
    });
    r.responsaveis.criados++;
  }
  vistos.add(id);

  await tx.garantirVinculo(id, estudanteId, resp.parentesco, resp.legal);
  if (usuarioId) {
    for (const est of await tx.estudantesDoResponsavel(id)) await tx.garantirVinculoUsuario(usuarioId, est);
  }
}

// Fluxo de usuário existente: ao criar um usuário, liga os responsáveis (contato)
// com o mesmo e-mail e deriva os vínculos do portal. Retorna quantos foram ligados.
export async function ligarResponsavelAoUsuario(
  repo: RepositorioImportacao, emailHash: string, usuarioId: string,
): Promise<number> {
  return repo.transacao(async (tx) => {
    const ids = await tx.responsaveisSemUsuarioPorEmailHash(emailHash);
    // usuario_id é único: só o primeiro responsável com esse e-mail é ligado
    const id = ids[0];
    if (!id) return 0;
    await tx.atualizarResponsavel(id, { usuarioId });
    for (const est of await tx.estudantesDoResponsavel(id)) await tx.garantirVinculoUsuario(usuarioId, est);
    return 1;
  });
}
