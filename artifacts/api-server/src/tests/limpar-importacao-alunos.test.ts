/**
 * Limpeza do que a importação de alunos e professores gravou (simular/executar)
 * sobre o repositório em memória. Dados 100% fictícios.
 */
import { describe, it, expect } from "vitest";
import { criarRepositorioLimpezaMemoria, ESCOLA_MEMORIA } from "./helpers/repositorio-limpeza-memoria.js";
import {
  codigoConfirmacao, conferirApagadas, ErroLimpeza, executarLimpeza, simularLimpeza,
} from "../lib/limpar-importacao-alunos/plano.js";
import type { Contagens, ParametrosLimpeza, RepositorioLimpeza } from "../lib/limpar-importacao-alunos/repositorio.js";

const SIGLA = "TDS_A_Mód_1_Matutino";
const P: ParametrosLimpeza = { siglasImportadas: [SIGLA], ano: 2026, semestre: 2 };

/** 2 alunos importados em SIGLA, 1 vínculo e 1 horário de professor em 2026/2. */
function memoriaComCenarioBasico() {
  const repo = criarRepositorioLimpezaMemoria();
  const d = repo.dados;
  d.cursos.push({ id: "c-tds", nome: "Curso Fictício TDS", sigla: "TDS" }, { id: "c-outro", nome: "Curso Fictício Outro", sigla: "OUT" });
  d.turnos.push({ id: "tn-mat", nome: "Matutino" });
  d.turmas.push(
    { id: "t-alvo", sigla: SIGLA, cursoId: "c-tds", ativo: true, deletadoEm: null },
    { id: "t-manual", sigla: "TURMA_FEITA_A_MAO", cursoId: "c-outro", ativo: true, deletadoEm: null },
  );
  d.turmaTurnos.push({ turmaId: "t-alvo", turnoId: "tn-mat" }, { turmaId: "t-manual", turnoId: "tn-mat" });
  d.estudantes.push(
    { id: "e-1", turmaId: "t-alvo", chaveImportacao: "FULANO A|2008-01-01|MAE A", fotoId: null, usuarioId: null },
    { id: "e-2", turmaId: "t-alvo", chaveImportacao: "FULANO B|2009-02-02|MAE B", fotoId: null, usuarioId: null },
    { id: "e-manual", turmaId: "t-manual", chaveImportacao: null, fotoId: null, usuarioId: null },
  );
  d.estudanteTurmas.push(
    { estudanteId: "e-1", turmaId: "t-alvo" },
    { estudanteId: "e-2", turmaId: "t-alvo" },
    { estudanteId: "e-manual", turmaId: "t-manual" },
  );
  d.responsaveis.push({ id: "r-1", usuarioId: null });
  d.responsavelEstudantes.push({ responsavelId: "r-1", estudanteId: "e-1" }, { responsavelId: "r-1", estudanteId: "e-2" });
  d.servidores.push({ id: "s-1", usuarioId: "u-prof" });
  d.usuarios.push({ id: "u-prof" });
  d.disciplinaOfertas.push({ id: "of-1" });
  d.vinculos.push(
    { id: "v-1", servidorId: "s-1", turmaId: "t-alvo", disciplinaOfertaId: "of-1", ano: 2026, semestre: 2 },
    { id: "v-antigo", servidorId: "s-1", turmaId: "t-manual", disciplinaOfertaId: "of-1", ano: 2026, semestre: 1 },
  );
  d.horarios.push(
    { id: "h-1", turmaId: "t-alvo", servidorId: "s-1", ano: 2026, semestre: 2 },
    { id: "h-manual", turmaId: "t-manual", servidorId: null, ano: 2026, semestre: 2 },
  );
  d.avisos.push({ id: "a-todos", turmaId: null });
  return repo;
}

type Repo = ReturnType<typeof memoriaComCenarioBasico>;

function totalLinhas(repo: Repo): number {
  return Object.values(repo.dados).reduce((s, v) => s + (Array.isArray(v) ? v.length : 0), 0);
}

describe("limpeza da importação de alunos", () => {
  it("simula sem apagar e devolve contagens e código", async () => {
    const repo = memoriaComCenarioBasico();
    const antes = structuredClone(repo.dados);
    const s = await simularLimpeza(repo, P);
    expect(s.contagens).toMatchObject({ estudantes: 2, turmas: 1, vinculosProfessor: 1, horariosProfessor: 1 });
    expect(s.contagens).toEqual({
      vinculosProfessor: 1, horariosProfessor: 1, estudantes: 2, estudanteTurmas: 2,
      responsavelVinculos: 2, responsaveis: 1, turmas: 1, turmaTurnos: 1,
      vinculosOutrosSemestres: 0, horariosOutrosSemestres: 0,
    });
    expect(s.bloqueios).toEqual([]);
    expect(s.turmasMantidas).toBe(0);
    expect(s.codigo).toMatch(/^[0-9a-f]{8}$/);
    expect(s.codigo).toBe(codigoConfirmacao(s.contagens, { ...P, escolaId: ESCOLA_MEMORIA }));
    expect(repo.dados.estudantes).toHaveLength(3);
    expect(repo.dados.estudantes.filter((e) => e.chaveImportacao)).toHaveLength(2);
    expect(repo.dados).toEqual(antes);
    expect(repo.dados.auditoria).toEqual([]);
  });

  it("código não depende da ordem das chaves e muda com as contagens", () => {
    const c: Contagens = {
      vinculosProfessor: 1, horariosProfessor: 1, estudantes: 2, estudanteTurmas: 2,
      responsavelVinculos: 2, responsaveis: 1, turmas: 1, turmaTurnos: 1,
      vinculosOutrosSemestres: 0, horariosOutrosSemestres: 0,
    };
    const alvo = { ...P, escolaId: ESCOLA_MEMORIA };
    const invertida = Object.fromEntries(Object.entries(c).reverse()) as Contagens;
    expect(codigoConfirmacao(invertida, alvo)).toBe(codigoConfirmacao(c, alvo));
    expect(codigoConfirmacao({ ...c, estudantes: 3 }, alvo)).not.toBe(codigoConfirmacao(c, alvo));
  });

  it("código amarra escola, ano, semestre e a lista de siglas (normalizada, sem ordem nem repetição)", () => {
    const c: Contagens = {
      vinculosProfessor: 1, horariosProfessor: 1, estudantes: 2, estudanteTurmas: 2,
      responsavelVinculos: 2, responsaveis: 1, turmas: 1, turmaTurnos: 1,
      vinculosOutrosSemestres: 0, horariosOutrosSemestres: 0,
    };
    const alvo = { siglasImportadas: ["TDS_A", "ADM_B"], ano: 2026, semestre: 2, escolaId: ESCOLA_MEMORIA };
    const base = codigoConfirmacao(c, alvo);
    expect(base).toMatch(/^[0-9a-f]{8}$/);
    // mesma lista: outra ordem, caixa, espaços e repetição → mesmo código
    expect(codigoConfirmacao(c, { ...alvo, siglasImportadas: [" adm_b", "tds_a ", "TDS_A"] })).toBe(base);
    expect(codigoConfirmacao(c, { ...alvo, escolaId: ESCOLA_MEMORIA.toUpperCase() })).toBe(base);
    // qualquer parâmetro diferente → outro código
    expect(codigoConfirmacao(c, { ...alvo, escolaId: "00000000-0000-4000-8000-000000000002" })).not.toBe(base);
    expect(codigoConfirmacao(c, { ...alvo, ano: 2025 })).not.toBe(base);
    expect(codigoConfirmacao(c, { ...alvo, semestre: 1 })).not.toBe(base);
    expect(codigoConfirmacao(c, { ...alvo, siglasImportadas: ["TDS_A"] })).not.toBe(base);
    expect(codigoConfirmacao(c, { ...alvo, siglasImportadas: ["TDS_A", "ADM_B", "ENF_C"] })).not.toBe(base);
  });

  it("código da simulação numa escola não serve para outra escola nem para outra lista de siglas", async () => {
    const s = await simularLimpeza(memoriaComCenarioBasico(), P);
    const outraEscola = criarRepositorioLimpezaMemoria("00000000-0000-4000-8000-000000000002");
    Object.assign(outraEscola.dados, structuredClone(memoriaComCenarioBasico().dados));
    const antes = structuredClone(outraEscola.dados);
    await expect(executarLimpeza(outraEscola, P, s.codigo)).rejects.toThrow("código não confere; simule de novo");
    expect(outraEscola.dados).toEqual(antes);

    // Sigla extra que não casa com nada: contagens iguais, mas o código muda.
    const repo = memoriaComCenarioBasico();
    const p2 = { ...P, siglasImportadas: [SIGLA, "SIGLA_SEM_TURMA"] };
    expect((await simularLimpeza(repo, p2)).contagens).toEqual(s.contagens);
    await expect(executarLimpeza(repo, p2, s.codigo)).rejects.toThrow("código não confere; simule de novo");
  });

  it("apagar só existe dentro da transação", async () => {
    const repo = memoriaComCenarioBasico();
    // @ts-expect-error apagar não faz parte do repositório fora da transação
    expect(repo.apagar).toBeUndefined();
    // @ts-expect-error registrarAuditoria também não
    expect(repo.registrarAuditoria).toBeUndefined();
    await repo.transacao(async (tx) => { expect(typeof tx.apagar).toBe("function"); });
  });

  it("dados que mudam entre o levantar e o apagar da execução fazem a execução falhar e desfazer tudo", async () => {
    const repo = memoriaComCenarioBasico();
    const s = await simularLimpeza(repo, P);
    const antes = structuredClone(repo.dados);
    // Dentro da transação, logo depois do levantar, surge mais um aluno importado.
    const comCorrida: RepositorioLimpeza = {
      escolaId: repo.escolaId,
      levantar: repo.levantar,
      transacao: (fn) => repo.transacao((tx) => fn({
        ...tx,
        async levantar(p) {
          const l = await tx.levantar(p);
          repo.dados.estudantes.push({ id: "e-intruso", turmaId: "t-alvo", chaveImportacao: "FICTICIO|2010-01-01|X", fotoId: null, usuarioId: null });
          return l;
        },
      })),
    };
    await expect(executarLimpeza(comCorrida, P, s.codigo))
      .rejects.toThrow(new ErroLimpeza("contagem divergiu durante a execução; nada foi apagado"));
    await expect(executarLimpeza(comCorrida, P, s.codigo)).rejects.toBeInstanceOf(ErroLimpeza);
    expect(repo.dados).toEqual(antes);
    expect(repo.dados.auditoria).toEqual([]);
  });

  it("conferirApagadas compara cada DELETE direto com a contagem", () => {
    const c: Contagens = {
      vinculosProfessor: 1, horariosProfessor: 2, estudantes: 3, estudanteTurmas: 9,
      responsavelVinculos: 9, responsaveis: 4, turmas: 5, turmaTurnos: 9,
      vinculosOutrosSemestres: 9, horariosOutrosSemestres: 9,
    };
    const certas = { vinculosProfessor: 1, horariosProfessor: 2, estudantes: 3, responsaveis: 4, turmas: 5 };
    expect(() => conferirApagadas(c, certas)).not.toThrow();
    for (const campo of Object.keys(certas) as (keyof typeof certas)[]) {
      for (const delta of [-1, 1]) {
        expect(() => conferirApagadas(c, { ...certas, [campo]: certas[campo] + delta }))
          .toThrow(new ErroLimpeza("contagem divergiu durante a execução; nada foi apagado"));
      }
    }
  });

  it("executa com o código e preserva curso, oferta, servidor, usuário, aviso para todos e turma manual", async () => {
    const repo = memoriaComCenarioBasico();
    const { codigo, contagens } = await simularLimpeza(repo, P);
    const feitas = await executarLimpeza(repo, P, codigo);
    expect(feitas).toEqual(contagens);
    const d = repo.dados;
    expect(d.estudantes.map((e) => e.id)).toEqual(["e-manual"]);
    expect(d.estudanteTurmas).toEqual([{ estudanteId: "e-manual", turmaId: "t-manual" }]);
    expect(d.responsavelEstudantes).toEqual([]);
    expect(d.responsaveis).toEqual([]);
    expect(d.turmas.map((t) => t.id)).toEqual(["t-manual"]);
    expect(d.turmaTurnos).toEqual([{ turmaId: "t-manual", turnoId: "tn-mat" }]);
    expect(d.vinculos.map((v) => v.id)).toEqual(["v-antigo"]);
    expect(d.horarios.map((h) => h.id)).toEqual(["h-manual"]);
    // nunca apaga
    expect(d.cursos).toHaveLength(2);
    expect(d.turnos).toHaveLength(1);
    expect(d.disciplinaOfertas).toHaveLength(1);
    expect(d.servidores).toHaveLength(1);
    expect(d.usuarios).toHaveLength(1);
    expect(d.avisos).toEqual([{ id: "a-todos", turmaId: null }]);
    // auditoria só com contagens
    expect(d.auditoria).toEqual([contagens]);
  });

  type Montar = (repo: Repo) => void;
  const bloqueios: Record<string, Montar> = {
    ocorrencias: (r) => { r.dados.ocorrencias.push({ id: "o-1", estudanteId: "e-1" }); },
    cartoesSaida: (r) => { r.dados.cartoesSaida.push({ id: "cs-1", estudanteId: "e-2" }); },
    atestados: (r) => { r.dados.atestados.push({ id: "at-1", estudanteId: "e-1" }); },
    requerimentos: (r) => { r.dados.requerimentos.push({ id: "rq-1", estudanteId: "e-1" }); },
    matriculas: (r) => {
      r.dados.usuarios.push({ id: "u-outro" });
      r.dados.matriculas.push({ id: "m-1", usuarioId: "u-outro", turmaId: "t-alvo" });
    },
    carteiras: (r) => {
      r.dados.usuarios.push({ id: "u-outro" });
      r.dados.matriculas.push({ id: "m-1", usuarioId: "u-outro", turmaId: "t-alvo" });
      r.dados.carteiras.push({ id: "ca-1", usuarioId: "u-outro", matriculaId: "m-1" });
    },
    avisoDaTurma: (r) => { r.dados.avisos.push({ id: "a-turma", turmaId: "t-alvo" }); },
    horarioManual: (r) => { r.dados.horarios.push({ id: "h-manual-alvo", turmaId: "t-alvo", servidorId: null, ano: 2025, semestre: 1 }); },
    responsavelComConta: (r) => {
      r.dados.usuarios.push({ id: "u-resp" });
      r.dados.responsaveis.push({ id: "r-conta", usuarioId: "u-resp" });
      r.dados.responsavelEstudantes.push({ responsavelId: "r-conta", estudanteId: "e-2" });
    },
    fotoDoAluno: (r) => { r.dados.estudantes.find((e) => e.id === "e-1")!.fotoId = "foto-1"; },
    contaDoAluno: (r) => {
      r.dados.usuarios.push({ id: "u-aluno" });
      r.dados.estudantes.find((e) => e.id === "e-2")!.usuarioId = "u-aluno";
    },
    vinculoPortal: (r) => {
      // vínculo do portal criado à mão, sem contato (responsaveis) com conta
      r.dados.usuarios.push({ id: "u-pai" });
      r.dados.vinculosPortal.push({ usuarioId: "u-pai", estudanteId: "e-1" });
    },
    necessidadesEspeciais: (r) => { r.dados.necessidadesEspeciais.push({ id: "ne-1", estudanteId: "e-2" }); },
  };

  it.each(["ocorrencias", "cartoesSaida", "atestados", "requerimentos", "matriculas", "carteiras", "avisoDaTurma",
    "horarioManual", "responsavelComConta", "fotoDoAluno", "contaDoAluno", "vinculoPortal", "necessidadesEspeciais"])("bloqueia com %s", async (tipo) => {
    const repo = memoriaComCenarioBasico();
    bloqueios[tipo](repo);
    const s = await simularLimpeza(repo, P);
    expect(s.bloqueios).toContainEqual({ tipo, quantidade: 1 });
    expect(s.bloqueios.every((b) => b.quantidade > 0)).toBe(true);
    expect(s.bloqueios.map((b) => b.tipo)).toEqual([...s.bloqueios.map((b) => b.tipo)].sort());
    if (tipo !== "carteiras") expect(s.bloqueios).toEqual([{ tipo, quantidade: 1 }]);
    else expect(s.bloqueios).toEqual([{ tipo: "carteiras", quantidade: 1 }, { tipo: "matriculas", quantidade: 1 }]);

    const antes = structuredClone(repo.dados);
    const tipos = s.bloqueios.map((b) => b.tipo).join(", ");
    await expect(executarLimpeza(repo, P, s.codigo)).rejects.toThrow(new ErroLimpeza(`bloqueada: ${tipos}`));
    await expect(executarLimpeza(repo, P, s.codigo)).rejects.toBeInstanceOf(ErroLimpeza);
    expect(repo.dados).toEqual(antes);
  });

  it("responsável com conta bloqueia mesmo sem outros alunos e não entra nos responsáveis apagáveis", async () => {
    const repo = memoriaComCenarioBasico();
    bloqueios.responsavelComConta(repo);
    const s = await simularLimpeza(repo, P);
    expect(s.bloqueios).toEqual([{ tipo: "responsavelComConta", quantidade: 1 }]);
    expect(s.contagens.responsaveis).toBe(1);
    expect(s.contagens.responsavelVinculos).toBe(3);
  });

  it("recusa código divergente sem apagar", async () => {
    const repo = memoriaComCenarioBasico();
    const s = await simularLimpeza(repo, P);
    // dados mudaram entre a simulação e a execução
    repo.dados.estudantes.push({ id: "e-3", turmaId: "t-alvo", chaveImportacao: "FULANO C|2010-03-03|MAE C", fotoId: null, usuarioId: null });
    const antes = structuredClone(repo.dados);
    await expect(executarLimpeza(repo, P, s.codigo)).rejects.toThrow(new ErroLimpeza("código não confere; simule de novo"));
    expect(repo.dados).toEqual(antes);
    await expect(executarLimpeza(repo, P, "00000000")).rejects.toThrow("código não confere; simule de novo");
    expect(repo.dados).toEqual(antes);
  });

  it("transação desfaz tudo se algo falha depois de apagar", async () => {
    const repo = memoriaComCenarioBasico();
    const antes = structuredClone(repo.dados);
    await expect(repo.transacao(async (tx) => {
      await tx.apagar(P, (await tx.levantar(P)).contagens);
      throw new Error("falha simulada");
    })).rejects.toThrow("falha simulada");
    expect(repo.dados).toEqual(antes);
  });

  it("sigla com espaço e caixa diferente casa", async () => {
    const repo = memoriaComCenarioBasico();
    const p = { ...P, siglasImportadas: [" tds_a_mód_1_matutino "] };
    const s = await simularLimpeza(repo, p);
    expect(s.contagens.turmas).toBe(1);
    expect(s.contagens.turmaTurnos).toBe(1);
    await executarLimpeza(repo, p, s.codigo);
    expect(repo.dados.turmas.map((t) => t.id)).toEqual(["t-manual"]);
  });

  it("sigla fora da lista não é apagada", async () => {
    const repo = memoriaComCenarioBasico();
    const p = { ...P, siglasImportadas: ["OUTRA_SIGLA"] };
    const s = await simularLimpeza(repo, p);
    expect(s.contagens.turmas).toBe(0);
    expect(s.contagens.estudantes).toBe(2);
    await executarLimpeza(repo, p, s.codigo);
    expect(repo.dados.turmas.map((t) => t.id)).toEqual(["t-alvo", "t-manual"]);
    expect(repo.dados.estudantes.map((e) => e.id)).toEqual(["e-manual"]);
  });

  it("turma com aluno manual é mantida e contada", async () => {
    const repo = memoriaComCenarioBasico();
    // aluno manual cuja turma principal é outra, mas que também está na turma alvo
    repo.dados.estudanteTurmas.push({ estudanteId: "e-manual", turmaId: "t-alvo" });
    // horário manual na turma mantida não bloqueia (ela não será apagada)
    repo.dados.horarios.push({ id: "h-manual-mantida", turmaId: "t-alvo", servidorId: null, ano: 2026, semestre: 2 });
    const s = await simularLimpeza(repo, P);
    expect(s.turmasMantidas).toBe(1);
    expect(s.contagens.turmas).toBe(0);
    expect(s.contagens.turmaTurnos).toBe(0);
    expect(s.contagens.estudantes).toBe(2);
    expect(s.bloqueios).toEqual([]);
    await executarLimpeza(repo, P, s.codigo);
    expect(repo.dados.turmas.map((t) => t.id)).toEqual(["t-alvo", "t-manual"]);
    expect(repo.dados.estudantes.map((e) => e.id)).toEqual(["e-manual"]);
    expect(repo.dados.estudanteTurmas).toHaveLength(2);
    expect(repo.dados.horarios.map((h) => h.id)).toEqual(["h-manual", "h-manual-mantida"]);
  });

  it("turma com aluno manual como turma principal também é mantida", async () => {
    const repo = memoriaComCenarioBasico();
    repo.dados.estudantes.push({ id: "e-manual-2", turmaId: "t-alvo", chaveImportacao: null, fotoId: null, usuarioId: null });
    const s = await simularLimpeza(repo, P);
    expect(s.turmasMantidas).toBe(1);
    expect(s.contagens.turmas).toBe(0);
  });

  it("lista cursos que ficariam sem turma", async () => {
    const repo = memoriaComCenarioBasico();
    // curso com turma alvo e outra turma ativa: não fica sem turma
    repo.dados.cursos.push({ id: "c-libras", nome: "Curso Fictício Libras", sigla: "LIB" });
    repo.dados.turmas.push(
      { id: "t-lib-alvo", sigla: "LIB_A", cursoId: "c-libras", ativo: true, deletadoEm: null },
      { id: "t-lib-outra", sigla: "LIB_B", cursoId: "c-libras", ativo: true, deletadoEm: null },
    );
    // curso cuja única outra turma está inativa: fica sem turma ativa
    repo.dados.cursos.push({ id: "c-fic", nome: "Curso Fictício FIC", sigla: "FIC" });
    repo.dados.turmas.push(
      { id: "t-fic-alvo", sigla: "FIC_A", cursoId: "c-fic", ativo: true, deletadoEm: null },
      { id: "t-fic-velha", sigla: "FIC_VELHA", cursoId: "c-fic", ativo: false, deletadoEm: null },
    );
    const p = { ...P, siglasImportadas: [SIGLA, "LIB_A", "FIC_A"] };
    const s = await simularLimpeza(repo, p);
    expect(s.contagens.turmas).toBe(3);
    expect(s.cursosSemTurma).toEqual(["Curso Fictício FIC", "Curso Fictício TDS"]);
    await executarLimpeza(repo, p, s.codigo);
    expect(repo.dados.cursos).toHaveLength(4);
  });

  it("conta e apaga vínculos e horários de professor de outro semestre na turma apagada", async () => {
    const repo = memoriaComCenarioBasico();
    repo.dados.vinculos.push({ id: "v-alvo-2025", servidorId: "s-1", turmaId: "t-alvo", disciplinaOfertaId: "of-1", ano: 2025, semestre: 2 });
    repo.dados.horarios.push({ id: "h-alvo-2026-1", turmaId: "t-alvo", servidorId: "s-1", ano: 2026, semestre: 1 });
    const s = await simularLimpeza(repo, P);
    expect(s.bloqueios).toEqual([]);
    expect(s.contagens).toMatchObject({
      vinculosProfessor: 1, horariosProfessor: 1, vinculosOutrosSemestres: 1, horariosOutrosSemestres: 1,
    });
    await executarLimpeza(repo, P, s.codigo);
    expect(repo.dados.vinculos.map((v) => v.id)).toEqual(["v-antigo"]);
    expect(repo.dados.horarios.map((h) => h.id)).toEqual(["h-manual"]);
  });

  it("outros semestres em turma mantida ou fora da lista não contam nem saem", async () => {
    const repo = memoriaComCenarioBasico();
    // v-antigo (2026/1) já está em t-manual, fora da lista
    repo.dados.horarios.push({ id: "h-manual-2026-1", turmaId: "t-manual", servidorId: "s-1", ano: 2026, semestre: 1 });
    const s = await simularLimpeza(repo, P);
    expect(s.contagens.vinculosOutrosSemestres).toBe(0);
    expect(s.contagens.horariosOutrosSemestres).toBe(0);
    await executarLimpeza(repo, P, s.codigo);
    expect(repo.dados.vinculos.map((v) => v.id)).toEqual(["v-antigo"]);
    expect(repo.dados.horarios.map((h) => h.id)).toEqual(["h-manual", "h-manual-2026-1"]);
  });

  it("vínculos e horários de professor de outro semestre ficam", async () => {
    const repo = memoriaComCenarioBasico();
    const s = await simularLimpeza(repo, { ...P, semestre: 1 });
    expect(s.contagens.vinculosProfessor).toBe(1);
    expect(s.contagens.horariosProfessor).toBe(0);
  });
});
