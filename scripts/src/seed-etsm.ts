// Insere a escola ETSM com UUID fixo (idempotente)
import { db } from "@workspace/db";
import { escolasTable } from "@workspace/db/schema";
import { sql } from "drizzle-orm";

const ETSM_ID = "00000000-0000-0000-0000-000000000001";

async function main() {
  await db.execute(sql`
    INSERT INTO escolas (id, nome, sigla, cidade, uf, plano)
    VALUES (
      ${ETSM_ID},
      'Centro de Educação Profissional — Escola Técnica de Santa Maria',
      'ETSM',
      'Santa Maria',
      'DF',
      'pro'
    )
    ON CONFLICT (id) DO NOTHING
  `);

  console.log("✅  Escola ETSM garantida (id: " + ETSM_ID + ").");
  process.exit(0);
}
main().catch(e => { console.error(e); process.exit(1); });
