/**
 * Cobertura do esquema pela limpeza da importação de alunos: toda FK que aponta para
 * `estudantes` ou `turmas` precisa ter um tratamento decidido em TRATAMENTO_FK. Se surgir
 * uma tabela nova com FK para aluno ou turma, este teste quebra até alguém decidir.
 */
import { describe, it, expect } from "vitest";
import * as esquema from "@workspace/db";
import { TRATAMENTO_FK } from "../lib/limpar-importacao-alunos/repositorio-drizzle.js";

const { is, PgTable, getTableConfig } = esquema;

type Fk = { chave: string; destino: string; onDelete: string };

function todasAsFks(): Fk[] {
  const fks: Fk[] = [];
  for (const valor of Object.values(esquema)) {
    if (!is(valor, PgTable)) continue;
    const cfg = getTableConfig(valor);
    for (const fk of cfg.foreignKeys) {
      const ref = fk.reference();
      const destino = getTableConfig(ref.foreignTable).name;
      for (const col of ref.columns) {
        fks.push({ chave: `${cfg.name}.${col.name}`, destino, onDelete: fk.onDelete ?? "no action" });
      }
    }
  }
  return fks;
}

const fksPara = (destinos: string[]) => todasAsFks().filter((f) => destinos.includes(f.destino));

describe("limpeza da importação: cobertura das FKs", () => {
  it("encontra as FKs conhecidas (sanidade do levantamento)", () => {
    const chaves = fksPara(["estudantes", "turmas"]).map((f) => f.chave);
    expect(chaves).toEqual(expect.arrayContaining([
      "estudantes.turma_id", "estudante_turmas.estudante_id", "estudante_turmas.turma_id",
      "ocorrencias.estudante_id", "requerimentos.estudante_id", "atestados_medicos.estudante_id",
      "matriculas.turma_id", "avisos.turma_id", "horarios_aulas.turma_id", "servidor_vinculos.turma_id",
      "turma_turnos.turma_id", "responsaveis_estudantes.estudante_id", "responsavel_estudantes.estudante_id",
    ]));
  });

  it("toda FK para estudantes/turmas tem tratamento definido", () => {
    const faltando = fksPara(["estudantes", "turmas"]).map((f) => f.chave).filter((k) => !(k in TRATAMENTO_FK));
    expect(faltando).toEqual([]);
  });

  it("as FKs de estudantes para fotos e usuarios também têm tratamento (bloqueio)", () => {
    const doAluno = todasAsFks().filter((f) => f.chave.startsWith("estudantes.") && ["fotos", "usuarios"].includes(f.destino));
    expect(doAluno.map((f) => f.chave).sort()).toEqual(["estudantes.foto_id", "estudantes.usuario_id"]);
    for (const f of doAluno) expect(TRATAMENTO_FK[f.chave]).toBe("bloqueio");
  });

  it("FKs com RESTRICT ou SET NULL não são 'cascata'", () => {
    const porChave = new Map(todasAsFks().map((f) => [f.chave, f]));
    const errados = Object.entries(TRATAMENTO_FK)
      .filter(([chave, t]) => t === "cascata" && ["restrict", "set null", "no action"].includes(porChave.get(chave)?.onDelete ?? ""))
      .map(([chave]) => chave);
    expect(errados).toEqual([]);
  });

  it("FKs marcadas 'cascata' são de fato ON DELETE CASCADE", () => {
    const porChave = new Map(todasAsFks().map((f) => [f.chave, f]));
    const cascatas = Object.entries(TRATAMENTO_FK).filter(([, t]) => t === "cascata").map(([k]) => k);
    expect(cascatas.length).toBeGreaterThan(0);
    for (const k of cascatas) expect(porChave.get(k)?.onDelete, k).toBe("cascade");
  });

  it("TRATAMENTO_FK não tem entrada que não seja FK real (nada obsoleto)", () => {
    const reais = new Set(todasAsFks().map((f) => f.chave));
    expect(Object.keys(TRATAMENTO_FK).filter((k) => !reais.has(k))).toEqual([]);
  });
});
