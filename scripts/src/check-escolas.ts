import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  try {
    const rows = await db.execute(sql`SELECT id, nome, sigla, plano, ativo FROM escolas ORDER BY criado_em`);
    if (rows.rows.length === 0) {
      console.log("⚠️  Tabela escolas existe mas está vazia.");
    } else {
      console.log(`✅  ${rows.rows.length} escola(s) encontrada(s):`);
      for (const r of rows.rows) console.log(`   ${r.sigla} — ${r.nome} (${r.id})`);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("escolas") && msg.includes("does not exist")) {
      console.log("❌  Tabela escolas não existe — migração não foi aplicada.");
    } else {
      console.error("Erro:", msg);
    }
  }
  process.exit(0);
}
main().catch(e => { console.error(e); process.exit(1); });
