/**
 * Repositório Drizzle da limpeza da importação de alunos.
 *
 * 1. Sem banco: toda consulta que o repositório emite carrega `escola_id = <escola>` (Review
 *    Focus 5), conferido capturando o SQL gerado numa transação falsa.
 * 2. Com banco (só se LIMPEZA_TEST_DATABASE_URL estiver definido, apontando para um Postgres
 *    descartável com o esquema aplicado por drizzle-kit push): cenário fictício em duas
 *    escolas, simular + executar, contagens, linhas apagadas e mantidas, bloqueio e a outra
 *    escola intacta. Nunca rode contra um banco real.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from "vitest";

// Antes de qualquer import: @workspace/db lê DATABASE_URL ao carregar. Só usa a URL de teste.
const h = vi.hoisted(() => {
  const url = process.env.LIMPEZA_TEST_DATABASE_URL;
  if (url) process.env.DATABASE_URL = url;
  return {
    url, txFalsa: null as unknown,
    /** Opções de transação recebidas por withTenant, na ordem das chamadas. */
    opcoes: [] as unknown[],
    /** Nível de isolamento visto dentro de cada transação real (SHOW transaction_isolation). */
    isolamentos: [] as string[],
  };
});

vi.mock("../middleware/tenant.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../middleware/tenant.js")>();
  return {
    ...real,
    withTenant: (escolaId: string, fn: (tx: unknown) => Promise<unknown>, opcoes?: Parameters<typeof real.withTenant>[2]) => {
      h.opcoes.push(opcoes);
      if (h.txFalsa) return fn(h.txFalsa);
      return real.withTenant(escolaId, async (tx) => {
        const { sql: s } = await import("@workspace/db");
        const r = await tx.execute(s`SHOW transaction_isolation`);
        h.isolamentos.push((r.rows[0] as { transaction_isolation: string }).transaction_isolation);
        return fn(tx);
      }, opcoes);
    },
  };
});

import { randomUUID, randomBytes } from "node:crypto";
import {
  db, pool, sql, eq,
  escolasTable, cursosTable, turnosTable, turmasTable, turmaTurnosTable, estudantesTable,
  estudanteTurmasTable, responsaveisTable, responsavelEstudantesTable, servidoresTable,
  disciplinasTable, disciplinaOfertasTable, servidorVinculosTable, horariosAulasTable, avisosTable,
  auditoriaLogsTable,
} from "@workspace/db";
import { criarRepositorioLimpezaDrizzle } from "../lib/limpar-importacao-alunos/repositorio-drizzle.js";
import { simularLimpeza, executarLimpeza, ErroLimpeza } from "../lib/limpar-importacao-alunos/plano.js";
import { TIPOS_BLOQUEIO, type Contagens, type ParametrosLimpeza } from "../lib/limpar-importacao-alunos/repositorio.js";
import { criarRepositorioLimpezaMemoria } from "./helpers/repositorio-limpeza-memoria.js";

type Consulta = { sql: string; params: unknown[] };

describe("repositório Drizzle da limpeza: escola em toda consulta (sem banco)", () => {
  const ESCOLA = "11111111-2222-4333-8444-555555555555";
  const p: ParametrosLimpeza = { siglasImportadas: ["TDS_A"], ano: 2026, semestre: 2 };
  let consultas: Consulta[] = [];

  beforeAll(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dialeto = (db as any).dialect;
    h.txFalsa = {
      async execute(q: unknown) {
        const { sql: texto, params } = dialeto.sqlToQuery(q);
        consultas.push({ sql: texto, params });
        // um id de cada alvo, para que todos os DELETE sejam emitidos; cada DELETE "apaga" 1 linha
        return { rows: ["e", "r", "t"].map((k) => ({ k, id: randomUUID(), nome: "Curso Fictício" })), rowCount: 1 };
      },
    };
  });
  afterAll(() => { h.txFalsa = null; });

  it("recusa escolaId vazio ou que não seja uuid", () => {
    expect(() => criarRepositorioLimpezaDrizzle("")).toThrow(/escolaId/);
    expect(() => criarRepositorioLimpezaDrizzle("1 OR 1=1")).toThrow(/escolaId/);
    expect(() => criarRepositorioLimpezaDrizzle(undefined as unknown as string)).toThrow(/escolaId/);
  });

  /** Contagens com 1 em cada DELETE direto (o que a transação falsa devolve). */
  const umDeCada: Contagens = {
    vinculosProfessor: 1, horariosProfessor: 1, estudantes: 1, estudanteTurmas: 0, responsavelVinculos: 0,
    responsaveis: 1, turmas: 1, turmaTurnos: 0, vinculosOutrosSemestres: 0, horariosOutrosSemestres: 0,
  };

  it("levantar e apagar só emitem consultas com escola_id = escola", async () => {
    consultas = [];
    const repo = criarRepositorioLimpezaDrizzle(ESCOLA);
    await repo.levantar(p);
    await repo.transacao((tx) => tx.apagar(p, umDeCada));
    // 2 do levantar + 2 deletes do professor + 1 de ids + 3 deletes
    expect(consultas).toHaveLength(8);
    const filtrosPorConsulta = consultas.map((c) => {
      const filtros = [...c.sql.matchAll(/(\w+)\.escola_id = \$(\d+)::uuid/g)];
      for (const m of filtros) expect(c.params[Number(m[2]) - 1], c.sql).toBe(ESCOLA);
      return filtros.map((m) => m[1]);
    });
    // Cada seleção de alvo filtra a própria tabela pela escola: estudantes (es), responsáveis (rp),
    // turmas (tu), vínculos (sv) e horários (h) do professor, cursos (cu). O resto se liga a esses.
    const alvos = ["es", "rp", "tu"];
    expect(filtrosPorConsulta).toEqual([
      [...alvos, "sv", "h"], // levantar: contagens e bloqueios
      [...alvos, "cu"],      // levantar: cursos sem turma
      ["sv"], ["h"],         // apagar: passo 1
      alvos,                 // apagar: ids dos alvos
      ["es"], ["rp"], ["tu"], // apagar: passos 2, 3 e 4
    ]);
    const deletes = consultas.filter((c) => /^\s*DELETE/i.test(c.sql));
    expect(deletes.map((c) => c.sql.match(/DELETE FROM (\w+)/)![1]))
      .toEqual(["servidor_vinculos", "horarios_aulas", "estudantes", "responsaveis", "turmas"]);
  });

  it("apagar compara o rowCount de cada DELETE direto com as contagens e lança ErroLimpeza se divergir", async () => {
    const repo = criarRepositorioLimpezaDrizzle(ESCOLA);
    for (const campo of ["vinculosProfessor", "horariosProfessor", "estudantes", "responsaveis", "turmas"] as const) {
      await expect(repo.transacao((tx) => tx.apagar(p, { ...umDeCada, [campo]: 2 })))
        .rejects.toThrow(new ErroLimpeza("contagem divergiu durante a execução; nada foi apagado"));
    }
    // campos de cascata não são conferidos pelo rowCount
    await expect(repo.transacao((tx) => tx.apagar(p, { ...umDeCada, turmaTurnos: 7 }))).resolves.toBeUndefined();
  });

  it("transação da limpeza pede REPEATABLE READ; fora dela só há levantar", async () => {
    h.opcoes = [];
    const repo = criarRepositorioLimpezaDrizzle(ESCOLA);
    await repo.transacao(async () => null);
    expect(h.opcoes).toEqual([{ isolationLevel: "repeatable read" }]);
    expect(Object.keys(repo).sort()).toEqual(["escolaId", "levantar", "transacao"]);
    // @ts-expect-error apagar não existe fora da transação
    expect(repo.apagar).toBeUndefined();
    expect(repo.escolaId).toBe(ESCOLA);
  });

  it("auditoria vai pela transação da limpeza, só com contagens, e falha propaga", async () => {
    const c = {
      vinculosProfessor: 1, horariosProfessor: 1, estudantes: 2, estudanteTurmas: 2, responsavelVinculos: 2,
      responsaveis: 1, turmas: 1, turmaTurnos: 1, vinculosOutrosSemestres: 0, horariosOutrosSemestres: 0,
    };
    const gravados: { tabela: unknown; valores: Record<string, unknown> }[] = [];
    let falhar = false;
    const anterior = h.txFalsa as Record<string, unknown>;
    h.txFalsa = {
      ...anterior,
      insert: (tabela: unknown) => ({
        values: async (valores: Record<string, unknown>) => {
          if (falhar) throw new Error("falha fictícia de auditoria");
          gravados.push({ tabela, valores });
        },
      }),
    };
    try {
      const repo = criarRepositorioLimpezaDrizzle(ESCOLA);
      await repo.transacao((tx) => tx.registrarAuditoria(c));
      expect(gravados).toHaveLength(1);
      expect(gravados[0].tabela).toBe(auditoriaLogsTable);
      expect(gravados[0].valores).toMatchObject({
        tabela: "estudantes", operacao: "DELETE",
        dadosDepois: { acao: "limpeza_importacao", escolaId: ESCOLA, contagens: c },
      });
      expect(Object.keys(gravados[0].valores.dadosDepois as object).sort()).toEqual(["acao", "contagens", "escolaId"]);
      falhar = true;
      await expect(repo.transacao((tx) => tx.registrarAuditoria(c))).rejects.toThrow("falha fictícia de auditoria");
    } finally {
      h.txFalsa = anterior;
    }
  });

  it("siglas vão como parâmetro JSON já normalizadas, e o SQL compara com lower(trim(...))", async () => {
    consultas = [];
    const repo = criarRepositorioLimpezaDrizzle(ESCOLA);
    await repo.levantar({ ...p, siglasImportadas: ["  TDS_A_Mód_1 ", "x'); DROP TABLE turmas; --"] });
    expect(consultas[0].sql).toContain("lower(trim(tu.sigla)) IN (SELECT lower(trim(s))");
    expect(consultas[0].sql).not.toContain("DROP TABLE");
    expect(consultas[0].params).toContain(JSON.stringify(["tds_a_mód_1", "x'); drop table turmas; --"]));
  });
});

/** Lê do Postgres as linhas ligadas à escola e monta o oráculo em memória com elas. */
async function oraculoDaEscola(escola: string) {
  const linhas = async <T,>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
  const turmas = sql`(SELECT id FROM turmas WHERE escola_id = ${escola}::uuid)`;
  const alunos = sql`(SELECT id FROM estudantes WHERE escola_id = ${escola}::uuid)`;
  const contasAlunos = sql`(SELECT usuario_id FROM estudantes WHERE escola_id = ${escola}::uuid AND usuario_id IS NOT NULL)`;
  const doAluno = (tabela: string) =>
    linhas(sql`SELECT id, estudante_id AS "estudanteId" FROM ${sql.raw(tabela)} WHERE estudante_id IN ${alunos}`);
  const matriculas = sql`(SELECT id FROM matriculas WHERE turma_id IN ${turmas} OR usuario_id IN ${contasAlunos})`;
  const mem = criarRepositorioLimpezaMemoria();
  Object.assign(mem.dados, {
    cursos: await linhas(sql`SELECT id, nome, sigla FROM cursos WHERE escola_id = ${escola}::uuid`),
    turmas: await linhas(sql`SELECT id, sigla, curso_id AS "cursoId", ativo, deletado_em AS "deletadoEm" FROM turmas WHERE escola_id = ${escola}::uuid`),
    turmaTurnos: await linhas(sql`SELECT turma_id AS "turmaId", turno_id AS "turnoId" FROM turma_turnos WHERE turma_id IN ${turmas}`),
    estudantes: await linhas(sql`SELECT id, turma_id AS "turmaId", chave_importacao AS "chaveImportacao", foto_id AS "fotoId", usuario_id AS "usuarioId" FROM estudantes WHERE escola_id = ${escola}::uuid`),
    estudanteTurmas: await linhas(sql`SELECT estudante_id AS "estudanteId", turma_id AS "turmaId" FROM estudante_turmas WHERE escola_id = ${escola}::uuid`),
    responsaveis: await linhas(sql`SELECT id, usuario_id AS "usuarioId" FROM responsaveis WHERE escola_id = ${escola}::uuid`),
    responsavelEstudantes: await linhas(sql`SELECT responsavel_id AS "responsavelId", estudante_id AS "estudanteId" FROM responsavel_estudantes WHERE escola_id = ${escola}::uuid`),
    vinculosPortal: await linhas(sql`SELECT usuario_id AS "usuarioId", estudante_id AS "estudanteId" FROM responsaveis_estudantes WHERE estudante_id IN ${alunos}`),
    vinculos: await linhas(sql`SELECT id, servidor_id AS "servidorId", turma_id AS "turmaId", disciplina_oferta_id AS "disciplinaOfertaId", ano, semestre FROM servidor_vinculos WHERE escola_id = ${escola}::uuid`),
    horarios: await linhas(sql`SELECT id, turma_id AS "turmaId", servidor_id AS "servidorId", ano, semestre FROM horarios_aulas WHERE escola_id = ${escola}::uuid`),
    avisos: await linhas(sql`SELECT id, turma_id AS "turmaId" FROM avisos WHERE turma_id IN ${turmas}`),
    ocorrencias: await doAluno("ocorrencias"),
    cartoesSaida: await doAluno("cartoes_saida"),
    atestados: await doAluno("atestados_medicos"),
    requerimentos: await doAluno("requerimentos"),
    necessidadesEspeciais: await doAluno("estudante_necessidades_especiais"),
    matriculas: await linhas(sql`SELECT id, usuario_id AS "usuarioId", turma_id AS "turmaId" FROM matriculas WHERE id IN ${matriculas}`),
    carteiras: await linhas(sql`SELECT id, usuario_id AS "usuarioId", matricula_id AS "matriculaId" FROM carteiras
      WHERE matricula_id IN ${matriculas} OR usuario_id IN ${contasAlunos}`),
  });
  return mem;
}

const comBanco = describe.skipIf(!h.url);

comBanco("repositório Drizzle da limpeza contra Postgres descartável", () => {
  const sufixo = randomBytes(4).toString("hex");
  const hex64 = () => randomBytes(32).toString("hex");
  const P: ParametrosLimpeza = { siglasImportadas: [" tds_a_mód_1_matutino ", "TDS_B", "INEXISTENTE"], ano: 2026, semestre: 2 };
  const ids: Record<string, string> = {};

  async function contar(tabela: string, onde: ReturnType<typeof sql>): Promise<number> {
    const r = await db.execute(sql`SELECT count(*)::int AS n FROM ${sql.raw(tabela)} WHERE ${onde}`);
    return Number((r.rows[0] as { n: number }).n);
  }

  async function retratoEscola(escolaId: string) {
    const daEscola = sql`escola_id = ${escolaId}::uuid`;
    return {
      cursos: await contar("cursos", daEscola),
      turmas: await contar("turmas", daEscola),
      estudantes: await contar("estudantes", daEscola),
      estudanteTurmas: await contar("estudante_turmas", daEscola),
      responsaveis: await contar("responsaveis", daEscola),
      responsavelEstudantes: await contar("responsavel_estudantes", daEscola),
      servidores: await contar("servidores", daEscola),
      vinculos: await contar("servidor_vinculos", daEscola),
      horarios: await contar("horarios_aulas", daEscola),
      turmaTurnos: await contar("turma_turnos", sql`turma_id IN (SELECT id FROM turmas WHERE ${daEscola})`),
    };
  }

  async function semear(escola: "A" | "B") {
    const [e] = await db.insert(escolasTable).values({ nome: `Escola Fictícia ${escola} ${sufixo}`, sigla: `EF${escola}${sufixo}` }).returning();
    const escolaId = e.id;
    ids[`escola${escola}`] = escolaId;
    const [turno] = await db.insert(turnosTable).values({ nome: `Turno Fictício ${escola} ${sufixo}` }).returning();
    const curso = async (nome: string, cod: string) => (await db.insert(cursosTable)
      .values({ escolaId, sigla: `C${escola}${cod}${sufixo}`.toUpperCase(), nome: `${nome} ${escola} ${sufixo}` }).returning())[0].id;
    const cursoSemTurma = await curso("Curso Fictício Sem Turma", "S");
    const cursoMantido = await curso("Curso Fictício Mantido", "M");
    ids[`cursoSemTurma${escola}`] = cursoSemTurma;
    const turma = async (sigla: string, cursoId: string) =>
      (await db.insert(turmasTable).values({ escolaId, sigla, descricao: "Turma fictícia", cursoId }).returning())[0].id;
    // Alvo com caixa/acento diferente da lista; mantida (tem aluno manual); fora da lista.
    const tAlvo = await turma("TDS_A_Mód_1_Matutino", cursoSemTurma);
    const tMantida = await turma("TDS_B", cursoMantido);
    const tFora = await turma("OUTRA", cursoMantido);
    Object.assign(ids, { [`tAlvo${escola}`]: tAlvo, [`tMantida${escola}`]: tMantida, [`tFora${escola}`]: tFora });
    await db.insert(turmaTurnosTable).values([{ turmaId: tAlvo, turnoId: turno.id }, { turmaId: tMantida, turnoId: turno.id }]);

    const aluno = async (rotulo: string, turmaId: string, importado: boolean) => (await db.insert(estudantesTable).values({
      escolaId, nome: `Aluno Fictício ${rotulo}`, registro: `R${escola}${rotulo}${sufixo}`, turmaId,
      chaveImportacao: importado ? `chave-${escola}-${rotulo}-${sufixo}` : null,
    }).returning())[0].id;
    const imp1 = await aluno("imp1", tAlvo, true);
    const imp2 = await aluno("imp2", tMantida, true);
    const manual = await aluno("manual", tMantida, false);
    ids[`manual${escola}`] = manual;
    await db.insert(estudanteTurmasTable).values([
      { escolaId, estudanteId: imp1, turmaId: tAlvo }, { escolaId, estudanteId: imp2, turmaId: tAlvo },
    ]);

    const resp = async () => (await db.insert(responsaveisTable).values({ escolaId, chaveHash: hex64() }).returning())[0].id;
    const rSo = await resp();       // só do aluno importado → apagado
    const rMisto = await resp();    // também de aluno manual → mantido
    ids[`rMisto${escola}`] = rMisto;
    await db.insert(responsavelEstudantesTable).values([
      { escolaId, responsavelId: rSo, estudanteId: imp1 },
      { escolaId, responsavelId: rMisto, estudanteId: imp2 },
      { escolaId, responsavelId: rMisto, estudanteId: manual },
    ]);

    const [serv] = await db.insert(servidoresTable).values({ escolaId, chaveHash: hex64(), nomeHash: hex64() }).returning();
    const [disc] = await db.insert(disciplinasTable)
      .values({ escolaId, nome: `Disciplina Fictícia ${escola} ${sufixo}`, sigla: `D${escola}${sufixo}`, codigoModulacao: "X" }).returning();
    const [oferta] = await db.insert(disciplinaOfertasTable)
      .values({ escolaId, disciplinaId: disc.id, cursoId: cursoSemTurma, turnoId: turno.id }).returning();
    const vinc = (turmaId: string, ano: number, semestre: number) =>
      ({ escolaId, servidorId: serv.id, turmaId, disciplinaOfertaId: oferta.id, ano, semestre });
    await db.insert(servidorVinculosTable).values([vinc(tAlvo, 2026, 2), vinc(tFora, 2026, 2), vinc(tAlvo, 2026, 1)]);
    const hor = (turmaId: string, servidorId: string | null, ano: number, semestre: number) =>
      ({ escolaId, turmaId, servidorId, ano, semestre, diaSemana: 1, horaInicio: "07:30", horaFim: "08:20" });
    await db.insert(horariosAulasTable).values([
      hor(tAlvo, serv.id, 2026, 2), hor(tAlvo, serv.id, 2025, 2), hor(tFora, null, 2026, 2),
    ]);
  }

  beforeAll(async () => {
    // Garante que o cliente de @workspace/db aponta só para a URL de teste.
    expect((pool as unknown as { options: { connectionString: string } }).options.connectionString).toBe(h.url);
    await semear("A");
    await semear("B");
  });
  afterAll(async () => { await pool.end(); });

  const esperadas = {
    vinculosProfessor: 2, horariosProfessor: 1, estudantes: 2, estudanteTurmas: 2, responsavelVinculos: 2,
    responsaveis: 1, turmas: 1, turmaTurnos: 1, vinculosOutrosSemestres: 1, horariosOutrosSemestres: 1,
  };

  it("simular conta só a escola A, com turma mantida e curso sem turma", async () => {
    const s = await simularLimpeza(criarRepositorioLimpezaDrizzle(ids.escolaA), P);
    expect(s.contagens).toEqual(esperadas);
    expect(s.bloqueios).toEqual([]);
    expect(s.turmasMantidas).toBe(1);
    expect(s.cursosSemTurma).toEqual([`Curso Fictício Sem Turma A ${sufixo}`]);
    expect(s.codigo).toMatch(/^[0-9a-f]{8}$/);
  });

  it("dá o mesmo levantamento que o oráculo em memória com as linhas da escola A", async () => {
    const real = await criarRepositorioLimpezaDrizzle(ids.escolaA).levantar(P);
    expect(real).toEqual(await (await oraculoDaEscola(ids.escolaA)).levantar(P));
  });

  it("aviso na turma alvo bloqueia e a execução não apaga nada", async () => {
    const [aviso] = await db.insert(avisosTable).values({ titulo: "Aviso fictício", conteudo: "x", turmaId: ids.tAlvoA }).returning();
    const repo = criarRepositorioLimpezaDrizzle(ids.escolaA);
    const s = await simularLimpeza(repo, P);
    expect(s.bloqueios).toEqual([{ tipo: "avisoDaTurma", quantidade: 1 }]);
    const antes = await retratoEscola(ids.escolaA);
    await expect(executarLimpeza(repo, P, s.codigo)).rejects.toBeInstanceOf(ErroLimpeza);
    expect(await retratoEscola(ids.escolaA)).toEqual(antes);
    await db.delete(avisosTable).where(eq(avisosTable.id, aviso.id));
  });

  it("executar apaga os alvos de A, mantém o resto e não toca a escola B", async () => {
    const repo = criarRepositorioLimpezaDrizzle(ids.escolaA);
    const antesB = await retratoEscola(ids.escolaB);
    const s = await simularLimpeza(repo, P);
    const feitas = await executarLimpeza(repo, P, s.codigo);
    expect(feitas).toEqual(esperadas);

    const a = await retratoEscola(ids.escolaA);
    expect(a).toEqual({
      cursos: 2, turmas: 2, estudantes: 1, estudanteTurmas: 0, responsaveis: 1, responsavelEstudantes: 1,
      servidores: 1, vinculos: 0, horarios: 1, turmaTurnos: 1,
    });
    const turmas = await db.select({ id: turmasTable.id }).from(turmasTable).where(eq(turmasTable.escolaId, ids.escolaA));
    expect(turmas.map((t) => t.id).sort()).toEqual([ids.tMantidaA, ids.tForaA].sort());
    const [manual] = await db.select({ id: estudantesTable.id }).from(estudantesTable).where(eq(estudantesTable.escolaId, ids.escolaA));
    expect(manual.id).toBe(ids.manualA);
    const [resp] = await db.select({ id: responsaveisTable.id }).from(responsaveisTable).where(eq(responsaveisTable.escolaId, ids.escolaA));
    expect(resp.id).toBe(ids.rMistoA);

    // Escola B intacta (mesma sigla de turma alvo, também com alunos importados).
    expect(await retratoEscola(ids.escolaB)).toEqual(antesB);
    expect(antesB.estudantes).toBe(3);

    // Auditoria só com contagens.
    const log = await db.execute(sql`SELECT tabela, operacao, dados_depois FROM auditoria_logs
      WHERE dados_depois->>'escolaId' = ${ids.escolaA} AND dados_depois->>'acao' = 'limpeza_importacao'`);
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0]).toMatchObject({ tabela: "estudantes", operacao: "DELETE" });
    expect((log.rows[0] as { dados_depois: { contagens: unknown } }).dados_depois.contagens).toEqual(esperadas);

    // Depois de apagar, nova simulação não encontra mais nada de A.
    const depois = await simularLimpeza(repo, P);
    expect(depois.contagens).toEqual({ ...esperadas, ...Object.fromEntries(Object.keys(esperadas).map((k) => [k, 0])) });
    expect(depois.turmasMantidas).toBe(1);
  });
  it("a execução roda em REPEATABLE READ no Postgres", async () => {
    h.isolamentos = [];
    await criarRepositorioLimpezaDrizzle(ids.escolaA).transacao(async (tx) => tx.levantar(P));
    expect(h.isolamentos).toEqual(["repeatable read"]);
  });

  it("rowCount diferente da contagem desfaz os DELETE já feitos no Postgres", async () => {
    // Escola nova com 1 aluno importado em turma alvo (o resto da suíte já apagou a escola A).
    const id = async (q: ReturnType<typeof sql>) => ((await db.execute(q)).rows[0] as { id: string }).id;
    const [e] = await db.insert(escolasTable).values({ nome: `Escola Fictícia D ${sufixo}`, sigla: `EFD${sufixo}` }).returning();
    const D = e.id;
    const curso = await id(sql`INSERT INTO cursos (escola_id, sigla, nome) VALUES (${D}, ${`CD${sufixo}`.toUpperCase()}, ${`Curso Fictício D ${sufixo}`}) RETURNING id`);
    const turma = await id(sql`INSERT INTO turmas (escola_id, sigla, descricao, curso_id) VALUES (${D}, 'TDS_B', 'Turma fictícia', ${curso}) RETURNING id`);
    await db.execute(sql`INSERT INTO estudantes (escola_id, nome, registro, turma_id, chave_importacao)
      VALUES (${D}, 'Aluno Fictício D', ${`RD${sufixo}`}, ${turma}, ${`chave-D-${sufixo}`})`);

    const repo = criarRepositorioLimpezaDrizzle(D);
    const s = await simularLimpeza(repo, P);
    expect(s.contagens).toMatchObject({ estudantes: 1, turmas: 1 });
    const antes = await retratoEscola(D);
    // Contagem "esperada" adulterada: os DELETE de estudantes e turmas rodam, a conferência falha.
    await expect(repo.transacao(async (tx) => {
      const { contagens } = await tx.levantar(P);
      await tx.apagar(P, { ...contagens, turmas: contagens.turmas + 1 });
    })).rejects.toThrow(new ErroLimpeza("contagem divergiu durante a execução; nada foi apagado"));
    expect(await retratoEscola(D)).toEqual(antes);
    expect(antes).toMatchObject({ estudantes: 1, turmas: 1 });

    // Com as contagens certas, a execução apaga.
    await executarLimpeza(repo, P, s.codigo);
    expect(await retratoEscola(D)).toMatchObject({ estudantes: 0, turmas: 0 });
  });

  it("cada um dos 13 tipos de bloqueio, no Postgres, bate com o oráculo e impede a execução", async () => {
    const id = async (q: ReturnType<typeof sql>) => ((await db.execute(q)).rows[0] as { id: string }).id;
    const u = (rotulo: string) => id(sql`INSERT INTO usuarios (email_encrypted, email_hash, senha_hash, codigo_acesso)
      VALUES (decode('00', 'hex'), ${hex64()}, 'x', ${`cod-${rotulo}-${sufixo}`}) RETURNING id`);
    const [e] = await db.insert(escolasTable).values({ nome: `Escola Fictícia C ${sufixo}`, sigla: `EFC${sufixo}` }).returning();
    const C = e.id;
    const curso = await id(sql`INSERT INTO cursos (escola_id, sigla, nome) VALUES (${C}, ${`CC${sufixo}`.toUpperCase()}, ${`Curso Fictício C ${sufixo}`}) RETURNING id`);
    const turma = await id(sql`INSERT INTO turmas (escola_id, sigla, descricao, curso_id) VALUES (${C}, 'TDS_A_Mód_1_Matutino', 'Turma fictícia', ${curso}) RETURNING id`);
    const aluno = (r: string) => id(sql`INSERT INTO estudantes (escola_id, nome, registro, turma_id, chave_importacao)
      VALUES (${C}, ${`Aluno Fictício ${r}`}, ${`RC${r}${sufixo}`}, ${turma}, ${`chave-C-${r}-${sufixo}`}) RETURNING id`);
    const e1 = await aluno("1");
    const e2 = await aluno("2");
    const [uPai, uOutro, uResp, uAluno, uStaff] = [await u("pai"), await u("outro"), await u("resp"), await u("aluno"), await u("staff")];

    const tipoOc = await id(sql`INSERT INTO tipos_ocorrencias (descricao) VALUES (${`Tipo fictício ${sufixo}`}) RETURNING id`);
    await db.execute(sql`INSERT INTO ocorrencias (escola_id, estudante_id, tipo_ocorrencia_id, data_ocorrencia) VALUES (${C}, ${e1}, ${tipoOc}, '2026-03-01')`);
    await db.execute(sql`INSERT INTO cartoes_saida (estudante_id, responsavel_id, data_saida) VALUES (${e2}, ${uPai}, '2026-03-02')`);
    await db.execute(sql`INSERT INTO atestados_medicos (estudante_id, responsavel_id, data_inicio, nome_arquivo, tamanho_bytes, iv, hash_integridade, dados)
      VALUES (${e1}, ${uPai}, '2026-03-03', 'ficticio.pdf', 1, ${"0".repeat(24)}, ${hex64()}, decode('00', 'hex'))`);
    const tipoRq = await id(sql`INSERT INTO requerimento_tipos (nome) VALUES ('Tipo fictício') RETURNING id`);
    const assunto = await id(sql`INSERT INTO requerimento_assuntos (tipo_id, nome) VALUES (${tipoRq}, 'Assunto fictício') RETURNING id`);
    await db.execute(sql`INSERT INTO requerimentos (numero, estudante_id, requerente_id, tipo_requerente, assunto_id)
      VALUES (${`REQ-${sufixo}`}, ${e1}, ${uPai}, 'pai_responsavel', ${assunto})`);
    const mat = await id(sql`INSERT INTO matriculas (escola_id, usuario_id, turma_id, registro, ano, semestre)
      VALUES (${C}, ${uOutro}, ${turma}, ${`M${sufixo}`}, 2026, 2) RETURNING id`);
    await db.execute(sql`INSERT INTO carteiras (usuario_id, matricula_id, ano, semestre, token) VALUES (${uOutro}, ${mat}, 2026, 2, 'token-ficticio')`);
    await db.insert(avisosTable).values({ titulo: "Aviso fictício", conteudo: "x", turmaId: turma });
    await db.execute(sql`INSERT INTO horarios_aulas (escola_id, turma_id, dia_semana, hora_inicio, hora_fim, ano, semestre)
      VALUES (${C}, ${turma}, 2, '07:30', '08:20', 2025, 1)`);
    const resp = await id(sql`INSERT INTO responsaveis (escola_id, chave_hash, usuario_id) VALUES (${C}, ${hex64()}, ${uResp}) RETURNING id`);
    await db.execute(sql`INSERT INTO responsavel_estudantes (escola_id, responsavel_id, estudante_id) VALUES (${C}, ${resp}, ${e2})`);
    const foto = await id(sql`INSERT INTO fotos (entidade_tipo, entidade_id, tamanho_bytes, iv, hash_integridade, dados)
      VALUES ('estudante', ${e1}, 1, ${"0".repeat(24)}, ${hex64()}, decode('00', 'hex')) RETURNING id`);
    await db.execute(sql`UPDATE estudantes SET foto_id = ${foto} WHERE id = ${e1}`);
    await db.execute(sql`UPDATE estudantes SET usuario_id = ${uAluno} WHERE id = ${e2}`);
    await db.execute(sql`INSERT INTO responsaveis_estudantes (usuario_id, estudante_id) VALUES (${uPai}, ${e1})`);
    await db.execute(sql`INSERT INTO estudante_necessidades_especiais (estudante_id, tipo, registrado_por) VALUES (${e2}, 'tipo fictício', ${uStaff})`);

    const repo = criarRepositorioLimpezaDrizzle(C);
    const s = await simularLimpeza(repo, P);
    expect(s.bloqueios).toEqual(TIPOS_BLOQUEIO.map((tipo) => ({ tipo, quantidade: 1 })));
    expect(s.bloqueios).toEqual((await (await oraculoDaEscola(C)).levantar(P)).bloqueios);

    const antes = await retratoEscola(C);
    const blocos = sql`SELECT
      (SELECT count(*) FROM ocorrencias WHERE estudante_id IN (${e1}, ${e2}))
      + (SELECT count(*) FROM estudante_necessidades_especiais WHERE estudante_id IN (${e1}, ${e2}))
      + (SELECT count(*) FROM responsaveis_estudantes WHERE estudante_id IN (${e1}, ${e2})) AS n`;
    const nAntes = Number(((await db.execute(blocos)).rows[0] as { n: string }).n);
    await expect(executarLimpeza(repo, P, s.codigo)).rejects.toBeInstanceOf(ErroLimpeza);
    expect(await retratoEscola(C)).toEqual(antes);
    expect(Number(((await db.execute(blocos)).rows[0] as { n: string }).n)).toBe(nAntes);
    expect(nAntes).toBe(3);
  });
});
