// Teste ponta a ponta da importação da base de alunos contra um Postgres real.
// Uso (banco de DESENVOLVIMENTO com o schema aplicado):
//   DATABASE_URL=... ESCOLA_ID=<uuid> JSON_IMPORTACAO=<arquivo.json> npx tsx src/scripts/e2e-importar-base-alunos.ts
// Importa duas vezes e imprime só contagens e tempos (nenhum dado pessoal).
import { readFileSync } from "fs";
import { contratoV1Schema } from "../lib/importar-base-alunos/contrato.js";
import { importarBaseAlunos } from "../lib/importar-base-alunos/importar.js";
import { criarRepositorioDrizzle } from "../lib/importar-base-alunos/repositorio-drizzle.js";
import { pool } from "@workspace/db";

async function main() {
  const escolaId = process.env.ESCOLA_ID;
  const arquivo = process.env.JSON_IMPORTACAO;
  if (!escolaId || !arquivo) throw new Error("Defina ESCOLA_ID e JSON_IMPORTACAO");
  const contrato = contratoV1Schema.parse(JSON.parse(readFileSync(arquivo, "utf8")));
  const repo = criarRepositorioDrizzle(escolaId);

  for (const rodada of [1, 2]) {
    const inicio = Date.now();
    const r = await importarBaseAlunos(repo, contrato);
    console.log(JSON.stringify({
      rodada, segundos: Math.round((Date.now() - inicio) / 100) / 10,
      estudantes: r.estudantes, responsaveis: r.responsaveis, turmas: r.turmas,
      cursos: r.cursos, turnos: r.turnos, erros: r.erros.length,
    }));
  }
  await pool.end();
}

main().catch((err) => {
  console.error("falhou:", (err as { cause?: { code?: string } })?.cause?.code ?? (err instanceof Error ? err.name : "erro"));
  process.exit(1);
});
