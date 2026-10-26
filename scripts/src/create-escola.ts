// scripts/src/create-escola.ts
// Uso: npx tsx scripts/src/create-escola.ts --nome "Nome da Escola" --sigla "SIG" [--cidade "..."] [--uf "DF"] [--plano basico|pro|enterprise]
import { db } from "@workspace/db";
import { escolasTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

async function main() {
  const nome   = arg("nome");
  const sigla  = arg("sigla");
  const cidade = arg("cidade") ?? "Brasília";
  const uf     = arg("uf") ?? "DF";
  const plano  = (arg("plano") ?? "basico") as "basico" | "pro" | "enterprise";
  const inep   = arg("inep");
  const cnpj   = arg("cnpj");
  const email  = arg("email");

  if (!nome || !sigla) {
    console.error("Uso: npx tsx scripts/src/create-escola.ts --nome \"Nome\" --sigla \"SIG\" [--cidade ...] [--uf DF] [--plano basico|pro|enterprise]");
    process.exit(1);
  }

  // Verificar duplicidade por sigla
  const existing = await db.select({ id: escolasTable.id }).from(escolasTable).where(eq(escolasTable.sigla, sigla));
  if (existing.length > 0) {
    console.error(`❌  Já existe uma escola com a sigla "${sigla}" (id: ${existing[0].id}).`);
    process.exit(1);
  }

  const [escola] = await db
    .insert(escolasTable)
    .values({ nome, sigla, cidade, uf, plano, ...(inep && { inep }), ...(cnpj && { cnpj }), ...(email && { email }) })
    .returning();

  console.log("");
  console.log("✅  Escola criada com sucesso!");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`   ID    : ${escola.id}`);
  console.log(`   Nome  : ${escola.nome}`);
  console.log(`   Sigla : ${escola.sigla}`);
  console.log(`   Plano : ${escola.plano}`);
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("   Próximo passo: gerar chaves de assinatura JWT via");
  console.log(`   POST /api/admin/escolas/${escola.id}/gerar-chave`);
  console.log("");

  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
