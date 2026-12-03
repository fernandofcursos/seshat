// Implementação real do RepositorioLimpeza: SQL (Drizzle) + withTenant, mesmo padrão de
// importar-base-alunos/repositorio-drizzle.ts. Espelha o oráculo em memória
// (tests/helpers/repositorio-limpeza-memoria.ts): mesmos alvos, cascatas, turmas mantidas
// e bloqueios.
//
// Escola: os alvos (estudantes, responsáveis, turmas, vínculos e horários do professor)
// são sempre selecionados com `<tabela>.escola_id = $escola`, montado só por `daEscola`, que
// exige o escolaId validado no construtor. Cascatas e bloqueios são contados pela ligação
// com esses alvos (não pelo escola_id da própria linha), para contar exatamente o que o
// ON DELETE CASCADE apaga e bloquear de forma conservadora.
import { sql, auditoriaLogsTable } from "@workspace/db";
import { withTenant } from "../../middleware/tenant.js";
import { conferirApagadas } from "./plano.js";
import {
  montarBloqueios, normalizarSigla,
  type Contagens, type Levantamento, type ParametrosLimpeza, type RepositorioLimpeza, type RepositorioLimpezaTx,
} from "./repositorio.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;
type SQL = ReturnType<typeof sql>;

/**
 * Como a limpeza trata cada FK que aponta para `estudantes` ou `turmas` (e as FKs de
 * `estudantes` para `fotos`/`usuarios`). Conferido contra lib/db/src/schema pelo teste
 * limpar-importacao-alunos-esquema.test.ts.
 *  - alvo: a linha é apagada ou decide a seleção dos alvos (turma com aluno manual fica);
 *  - cascata: some com o ON DELETE CASCADE e é contada (ou é dado da própria importação);
 *  - bloqueio: se existir ligada a um alvo, a limpeza para sem apagar;
 *  - fora: não é afetada.
 * FKs de outras tabelas para `usuarios` (carteiras, eeaa, sala de recursos, SOE…) só
 * alcançariam um aluno com conta, e aluno com `usuario_id` já bloqueia (contaDoAluno).
 */
export const TRATAMENTO_FK: Record<string, "alvo" | "cascata" | "bloqueio" | "fora"> = {
  // estudantes → turmas (RESTRICT): aluno alvo sai antes; turma com aluno manual é mantida
  "estudantes.turma_id": "alvo",
  // estudante_turmas → turmas (RESTRICT): idem, vínculo de aluno manual mantém a turma
  "estudante_turmas.turma_id": "alvo",
  "estudante_turmas.estudante_id": "cascata",
  "responsavel_estudantes.estudante_id": "cascata",
  "estudante_emails.estudante_id": "cascata",
  "turma_turnos.turma_id": "cascata",
  // professor: do semestre = alvo do passo 1; de outros semestres = cascata contada
  "servidor_vinculos.turma_id": "cascata",
  // professor: idem; sem servidor_id (horário manual) = bloqueio horarioManual
  "horarios_aulas.turma_id": "cascata",
  "responsaveis_estudantes.estudante_id": "bloqueio", // vinculoPortal
  "estudante_necessidades_especiais.estudante_id": "bloqueio", // necessidadesEspeciais (dado de saúde)
  "ocorrencias.estudante_id": "bloqueio",
  "cartoes_saida.estudante_id": "bloqueio",
  "atestados_medicos.estudante_id": "bloqueio",
  "requerimentos.estudante_id": "bloqueio",
  "matriculas.turma_id": "bloqueio",
  "avisos.turma_id": "bloqueio", // avisoDaTurma (SET NULL perderia o destino do aviso)
  "estudantes.foto_id": "bloqueio",
  "estudantes.usuario_id": "bloqueio", // contaDoAluno
  // via usuário do aluno (que já bloqueia): matrículas e carteiras
  "matriculas.usuario_id": "bloqueio",
  "carteiras.usuario_id": "bloqueio",
  "carteiras.matricula_id": "bloqueio",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type IdsAlvo = { estudantes: string[]; responsaveis: string[]; turmas: string[] };

/** Lista JSON de uuids para usar como `IN (SELECT ...)` sem montar array no SQL. */
const listaIds = (ids: string[]) => sql`(SELECT x::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) AS x)`;

function operacoes(tx: Tx, escolaId: string): RepositorioLimpezaTx {
  // Único jeito de filtrar por escola: o escolaId já validado no construtor.
  const daEscola = (coluna: string): SQL => sql`${sql.raw(coluna)} = ${escolaId}::uuid`;
  const doSemestre = (p: ParametrosLimpeza, alias: string): SQL =>
    sql`${sql.raw(alias)}.ano = ${p.ano} AND ${sql.raw(alias)}.semestre = ${p.semestre}`;

  // Alvos: e (estudantes), r (responsáveis), c (turmas candidatas da lista), t (turmas alvo).
  const alvos = (p: ParametrosLimpeza): SQL => {
    const siglas = JSON.stringify(p.siglasImportadas.map(normalizarSigla));
    return sql`
      e AS (
        SELECT es.id, es.usuario_id, es.foto_id FROM estudantes es
        WHERE ${daEscola("es.escola_id")} AND es.chave_importacao IS NOT NULL
      ),
      r AS (
        SELECT rp.id FROM responsaveis rp
        WHERE ${daEscola("rp.escola_id")} AND rp.usuario_id IS NULL
          AND EXISTS (SELECT 1 FROM responsavel_estudantes v WHERE v.responsavel_id = rp.id AND v.estudante_id IN (SELECT id FROM e))
          AND NOT EXISTS (SELECT 1 FROM responsavel_estudantes v WHERE v.responsavel_id = rp.id AND v.estudante_id NOT IN (SELECT id FROM e))
      ),
      c AS (
        SELECT tu.id, tu.curso_id FROM turmas tu
        WHERE ${daEscola("tu.escola_id")}
          AND lower(trim(tu.sigla)) IN (SELECT lower(trim(s)) FROM jsonb_array_elements_text(${siglas}::jsonb) AS s)
      ),
      t AS (
        SELECT c.id, c.curso_id FROM c
        WHERE NOT EXISTS (SELECT 1 FROM estudantes x WHERE x.turma_id = c.id AND x.id NOT IN (SELECT id FROM e))
          AND NOT EXISTS (SELECT 1 FROM estudante_turmas v WHERE v.turma_id = c.id AND v.estudante_id NOT IN (SELECT id FROM e))
      )`;
  };

  async function idsAlvo(p: ParametrosLimpeza): Promise<IdsAlvo> {
    const res = await tx.execute(sql`WITH ${alvos(p)}
      SELECT 'e' AS k, id FROM e UNION ALL SELECT 'r', id FROM r UNION ALL SELECT 't', id FROM t`);
    const ids: IdsAlvo = { estudantes: [], responsaveis: [], turmas: [] };
    for (const { k, id } of res.rows as { k: string; id: string }[]) {
      if (k === "e") ids.estudantes.push(id);
      else if (k === "r") ids.responsaveis.push(id);
      else if (k === "t") ids.turmas.push(id);
    }
    return ids;
  }

  return {
    async levantar(p): Promise<Levantamento> {
      const res = await tx.execute(sql`WITH ${alvos(p)},
        u AS (SELECT DISTINCT usuario_id FROM e WHERE usuario_id IS NOT NULL),
        m AS (SELECT id FROM matriculas WHERE turma_id IN (SELECT id FROM t) OR usuario_id IN (SELECT usuario_id FROM u))
        SELECT
          (SELECT count(*) FROM servidor_vinculos sv WHERE ${daEscola("sv.escola_id")} AND sv.servidor_id IS NOT NULL AND ${doSemestre(p, "sv")}) AS vinculos_professor,
          (SELECT count(*) FROM horarios_aulas h WHERE ${daEscola("h.escola_id")} AND h.servidor_id IS NOT NULL AND ${doSemestre(p, "h")}) AS horarios_professor,
          (SELECT count(*) FROM e) AS estudantes,
          (SELECT count(*) FROM estudante_turmas v WHERE v.estudante_id IN (SELECT id FROM e)) AS estudante_turmas,
          (SELECT count(*) FROM responsavel_estudantes v WHERE v.estudante_id IN (SELECT id FROM e)) AS responsavel_vinculos,
          (SELECT count(*) FROM r) AS responsaveis,
          (SELECT count(*) FROM t) AS turmas,
          (SELECT count(*) FROM c) AS candidatas,
          (SELECT count(*) FROM turma_turnos v WHERE v.turma_id IN (SELECT id FROM t)) AS turma_turnos,
          (SELECT count(*) FROM servidor_vinculos sv WHERE sv.turma_id IN (SELECT id FROM t) AND NOT (${doSemestre(p, "sv")})) AS vinculos_outros,
          (SELECT count(*) FROM horarios_aulas h WHERE h.turma_id IN (SELECT id FROM t) AND h.servidor_id IS NOT NULL AND NOT (${doSemestre(p, "h")})) AS horarios_outros,
          (SELECT count(*) FROM ocorrencias x WHERE x.estudante_id IN (SELECT id FROM e)) AS ocorrencias,
          (SELECT count(*) FROM cartoes_saida x WHERE x.estudante_id IN (SELECT id FROM e)) AS cartoes_saida,
          (SELECT count(*) FROM atestados_medicos x WHERE x.estudante_id IN (SELECT id FROM e)) AS atestados,
          (SELECT count(*) FROM requerimentos x WHERE x.estudante_id IN (SELECT id FROM e)) AS requerimentos,
          (SELECT count(*) FROM m) AS matriculas,
          (SELECT count(*) FROM carteiras x WHERE x.usuario_id IN (SELECT usuario_id FROM u) OR x.matricula_id IN (SELECT id FROM m)) AS carteiras,
          (SELECT count(*) FROM avisos x WHERE x.turma_id IN (SELECT id FROM t)) AS aviso_da_turma,
          (SELECT count(*) FROM horarios_aulas h WHERE h.servidor_id IS NULL AND h.turma_id IN (SELECT id FROM t)) AS horario_manual,
          (SELECT count(*) FROM responsaveis rp WHERE rp.usuario_id IS NOT NULL
             AND rp.id IN (SELECT v.responsavel_id FROM responsavel_estudantes v WHERE v.estudante_id IN (SELECT id FROM e))) AS responsavel_com_conta,
          (SELECT count(*) FROM e WHERE foto_id IS NOT NULL) AS foto_do_aluno,
          (SELECT count(*) FROM u) AS conta_do_aluno,
          (SELECT count(*) FROM responsaveis_estudantes x WHERE x.estudante_id IN (SELECT id FROM e)) AS vinculo_portal,
          (SELECT count(*) FROM estudante_necessidades_especiais x WHERE x.estudante_id IN (SELECT id FROM e)) AS necessidades_especiais`);
      const row = (res.rows?.[0] ?? {}) as Record<string, unknown>;
      const n = (k: string) => Number(row[k] ?? 0);

      const contagens: Contagens = {
        vinculosProfessor: n("vinculos_professor"), horariosProfessor: n("horarios_professor"),
        estudantes: n("estudantes"), estudanteTurmas: n("estudante_turmas"),
        responsavelVinculos: n("responsavel_vinculos"), responsaveis: n("responsaveis"),
        turmas: n("turmas"), turmaTurnos: n("turma_turnos"),
        vinculosOutrosSemestres: n("vinculos_outros"), horariosOutrosSemestres: n("horarios_outros"),
      };
      const bloqueios = montarBloqueios({
        atestados: n("atestados"), avisoDaTurma: n("aviso_da_turma"), carteiras: n("carteiras"),
        cartoesSaida: n("cartoes_saida"), contaDoAluno: n("conta_do_aluno"), fotoDoAluno: n("foto_do_aluno"),
        horarioManual: n("horario_manual"), matriculas: n("matriculas"), ocorrencias: n("ocorrencias"),
        requerimentos: n("requerimentos"), responsavelComConta: n("responsavel_com_conta"), vinculoPortal: n("vinculo_portal"),
        necessidadesEspeciais: n("necessidades_especiais"),
      });

      // Cursos que tinham turma alvo e ficariam sem nenhuma turma ativa.
      const cursos = await tx.execute(sql`WITH ${alvos(p)}
        SELECT cu.nome FROM cursos cu
        WHERE ${daEscola("cu.escola_id")} AND cu.id IN (SELECT curso_id FROM t)
          AND NOT EXISTS (SELECT 1 FROM turmas t2 WHERE t2.curso_id = cu.id AND t2.id NOT IN (SELECT id FROM t)
                          AND t2.ativo AND t2.deletado_em IS NULL)`);
      const cursosSemTurma = ((cursos.rows ?? []) as { nome: string }[])
        .map((c) => c.nome)
        .sort((x, y) => x.localeCompare(y));

      return { contagens, bloqueios, turmasMantidas: n("candidatas") - n("turmas"), cursosSemTurma };
    },

    async apagar(p, esperadas) {
      // Linhas apagadas por cada DELETE direto (rowCount do node-postgres).
      const apagou = async (q: SQL): Promise<number> => Number((await tx.execute(q))?.rowCount ?? 0);

      // 1. vínculos e horários do professor no semestre
      const vinculosProfessor = await apagou(sql`DELETE FROM servidor_vinculos sv
        WHERE ${daEscola("sv.escola_id")} AND sv.servidor_id IS NOT NULL AND ${doSemestre(p, "sv")}`);
      const horariosProfessor = await apagou(sql`DELETE FROM horarios_aulas h
        WHERE ${daEscola("h.escola_id")} AND h.servidor_id IS NOT NULL AND ${doSemestre(p, "h")}`);

      // Alvos calculados antes de apagar os estudantes (os responsáveis dependem dos vínculos).
      const ids = await idsAlvo(p);

      // 2. estudantes importados (cascatas: estudante_turmas, responsavel_estudantes, e-mails…)
      const estudantes = ids.estudantes.length === 0 ? 0 : await apagou(sql`DELETE FROM estudantes es
        WHERE ${daEscola("es.escola_id")} AND es.chave_importacao IS NOT NULL AND es.id IN ${listaIds(ids.estudantes)}`);
      // 3. contatos sem estudante restante e sem conta
      const responsaveis = ids.responsaveis.length === 0 ? 0 : await apagou(sql`DELETE FROM responsaveis rp
        WHERE ${daEscola("rp.escola_id")} AND rp.usuario_id IS NULL AND rp.id IN ${listaIds(ids.responsaveis)}`);
      // 4. turmas da lista que ficaram sem estudante (cascatas: turma_turnos, vínculos, horários)
      const turmas = ids.turmas.length === 0 ? 0 : await apagou(sql`DELETE FROM turmas tu
        WHERE ${daEscola("tu.escola_id")} AND tu.id IN ${listaIds(ids.turmas)}`);

      // Diverge do que foi contado nesta mesma transação → ErroLimpeza e rollback.
      conferirApagadas(esperadas, { vinculosProfessor, horariosProfessor, estudantes, responsaveis, turmas });
    },

    async registrarAuditoria(contagens) {
      // Só contagens: nunca nomes, CPF ou e-mail. Grava pela própria transação da limpeza
      // (mesmos campos de lib/audit.ts), e uma falha aqui desfaz a limpeza inteira.
      await tx.insert(auditoriaLogsTable).values({
        tabela: "estudantes",
        operacao: "DELETE",
        dadosDepois: { acao: "limpeza_importacao", escolaId, contagens: { ...contagens } },
        ambiente: process.env.NODE_ENV ?? "development",
        versaoApp: process.env.npm_package_version ?? "0.0.0",
      });
    },
  };
}

export function criarRepositorioLimpezaDrizzle(escolaId: string): RepositorioLimpeza {
  if (typeof escolaId !== "string" || !UUID.test(escolaId)) {
    throw new Error("escolaId inválido para a limpeza da importação");
  }
  return {
    escolaId,
    // Fora da transação só se levanta (conta); apagar e auditar só existem em `transacao`.
    levantar: (p) => withTenant(escolaId, (tx) => operacoes(tx, escolaId).levantar(p)),
    // REPEATABLE READ: levantar e apagar enxergam o mesmo retrato do banco; uma escrita
    // concorrente numa linha alvo faz a transação falhar em vez de apagar algo não contado.
    transacao: (fn) => withTenant(escolaId, (tx) => fn(operacoes(tx, escolaId)), { isolationLevel: "repeatable read" }),
  };
}
