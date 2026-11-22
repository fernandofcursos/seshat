/**
 * Teste opcional com o JSON real da automação (dados pessoais — nunca versionar o arquivo).
 * Roda só com JSON_REAL=<caminho>; imprime apenas contagens.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { criarRepositorioMemoria } from "./helpers/repositorio-memoria.js";
import { importarBaseAlunos } from "../lib/importar-base-alunos/importar.js";
import { contratoV1Schema } from "../lib/importar-base-alunos/contrato.js";

const ARQUIVO = process.env.JSON_REAL;

describe("JSON real (opcional)", () => {
  it.skipIf(!ARQUIVO)("importa duas vezes sem duplicar", async () => {
    const c = contratoV1Schema.parse(JSON.parse(readFileSync(ARQUIVO!, "utf8")));
    const repo = criarRepositorioMemoria();

    const r1 = await importarBaseAlunos(repo, c);
    const r2 = await importarBaseAlunos(repo, c);
    const comErro = c.estudantes.length - r1.estudantes.criados;

    console.log(JSON.stringify({
      alunosNoJson: c.estudantes.length, turmasNoJson: c.turmas.length,
      primeira: { ...r1, erros: r1.erros.length }, segunda: { ...r2, erros: r2.erros.length },
      estudantesGravados: repo.dados.estudantes.length, responsaveisGravados: repo.dados.responsaveis.length,
      vinculos: repo.dados.vinculos.length, turmasGravadas: repo.dados.turmas.length,
      alunosSemCriar: comErro,
    }, null, 2));

    expect(r2.estudantes.criados).toBe(0);
    expect(r2.responsaveis.criados).toBe(0);
    expect(repo.dados.estudantes.length).toBe(r1.estudantes.criados);
    expect(r2.estudantes.atualizados).toBe(repo.dados.estudantes.length);
  }, 120_000);
});
