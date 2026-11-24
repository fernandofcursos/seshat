// Teste ponta a ponta da importação de professores e grade contra um Postgres real.
// Uso (banco de DESENVOLVIMENTO com o schema aplicado e a base de alunos já importada):
//   DATABASE_URL=... ESCOLA_ID=<uuid> JSON_IMPORTACAO=<arquivo.json> npx tsx src/scripts/e2e-importar-professores-seshat.ts
// Importa duas vezes e imprime só contagens e tempos (nenhum nome ou e-mail).
import { readFileSync } from "fs";
import { contratoProfessoresV1Schema } from "../lib/importar-professores-seshat/contrato.js";
import { importarProfessoresSeshat } from "../lib/importar-professores-seshat/importar.js";
import { criarRepositorioProfessoresDrizzle } from "../lib/importar-professores-seshat/repositorio-drizzle.js";
import { pool } from "@workspace/db";

const TABELAS = [
  "servidores", "servidor_vinculos", "servidor_jornada", "horarios_aulas", "usuarios", "usuarios_roles",
  "disciplinas", "disciplina_ofertas", "usuario_disciplinas", "coordenador_cursos",
];

async function contagens(escolaId: string): Promise<Record<string, number>> {
  const r: Record<string, number> = {};
  for (const t of TABELAS) {
    const q = await pool.query(`SELECT count(*)::int AS n FROM ${t} WHERE escola_id = $1`, [escolaId]);
    r[t] = q.rows[0].n;
  }
  const manuais = await pool.query(
    `SELECT count(*)::int AS n FROM horarios_aulas h JOIN turmas t ON t.id = h.turma_id
      WHERE t.escola_id = $1 AND h.servidor_id IS NULL`, [escolaId]);
  r.horarios_sem_professor = manuais.rows[0].n;
  return r;
}

async function main() {
  const escolaId = process.env.ESCOLA_ID;
  const arquivo = process.env.JSON_IMPORTACAO;
  if (!escolaId || !arquivo) throw new Error("Defina ESCOLA_ID e JSON_IMPORTACAO");
  const contrato = contratoProfessoresV1Schema.parse(JSON.parse(readFileSync(arquivo, "utf8")));
  const repo = criarRepositorioProfessoresDrizzle(escolaId);

  let anterior: string | null = null;
  for (const rodada of [1, 2]) {
    const inicio = Date.now();
    const r = await importarProfessoresSeshat(repo, contrato);
    const banco = await contagens(escolaId);
    console.log(JSON.stringify({
      rodada, segundos: Math.round((Date.now() - inicio) / 100) / 10,
      servidores: r.servidores, usuarios: r.usuarios, disciplinas: r.disciplinas, ofertas: r.ofertas,
      grade: r.grade, erros: r.erros.length, banco,
    }));
    const atual = JSON.stringify(banco);
    if (anterior !== null) console.log(atual === anterior ? "OK: contagens iguais após a segunda rodada" : "DIFERENÇA nas contagens após a segunda rodada");
    anterior = atual;
  }
  await pool.end();
}

main().catch((err) => {
  console.error("falhou:", (err as { cause?: { code?: string } })?.cause?.code ?? (err instanceof Error ? err.name : "erro"));
  process.exit(1);
});
