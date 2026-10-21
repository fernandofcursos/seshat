// scripts/src/gerar-chave-escola.ts
// Uso: npx tsx scripts/src/gerar-chave-escola.ts --sigla ETSM
//      npx tsx scripts/src/gerar-chave-escola.ts --id 00000000-0000-0000-0000-000000000001
import { randomBytes, createCipheriv, pbkdf2Sync } from "crypto";
import { db } from "@workspace/db";
import { escolasTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

// Replica cifrarChavePrivada de artifacts/api-server/src/lib/token.ts
function cifrarChavePrivada(privKeyB64: string, secret: string): string {
  const salt = randomBytes(16);
  const iv   = randomBytes(12);
  const key  = pbkdf2Sync(secret, salt, 100_000, 32, "sha256");
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc  = Buffer.concat([cipher.update(privKeyB64, "utf8"), cipher.final()]);
  const tag  = (cipher as ReturnType<typeof createCipheriv> & { getAuthTag(): Buffer }).getAuthTag();
  return Buffer.concat([salt, iv, tag, enc]).toString("base64");
}

async function main() {
  const sigla = arg("sigla");
  const id    = arg("id");

  if (!sigla && !id) {
    console.error("Uso: npx tsx scripts/src/gerar-chave-escola.ts --sigla ETSM");
    console.error("  ou: npx tsx scripts/src/gerar-chave-escola.ts --id <uuid>");
    process.exit(1);
  }

  const secret = process.env["SESSION_SECRET"];
  if (!secret) {
    console.error("❌  SESSION_SECRET não definido no ambiente.");
    process.exit(1);
  }

  // Buscar escola
  const [escola] = id
    ? await db.select({ id: escolasTable.id, sigla: escolasTable.sigla, signingPublicKey: escolasTable.signingPublicKey })
        .from(escolasTable).where(eq(escolasTable.id, id)).limit(1)
    : await db.select({ id: escolasTable.id, sigla: escolasTable.sigla, signingPublicKey: escolasTable.signingPublicKey })
        .from(escolasTable).where(eq(escolasTable.sigla, sigla!)).limit(1);

  if (!escola) {
    console.error(`❌  Escola não encontrada (${sigla ?? id}).`);
    process.exit(1);
  }

  if (escola.signingPublicKey) {
    console.log(`⚠️  A escola "${escola.sigla}" já possui chaves de assinatura.`);
    console.log("    Continuar vai rotacionar as chaves (a anterior fica como grace period).");
    console.log("    Pressione Ctrl+C para cancelar ou aguarde 5s para continuar...");
    await new Promise(r => setTimeout(r, 5000));
  }

  // Gerar par Ed25519
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: "Ed25519" }, true, ["sign", "verify"],
  ) as unknown as { privateKey: CryptoKey; publicKey: CryptoKey };

  const pubRaw      = Buffer.from(await crypto.subtle.exportKey("raw", publicKey)).toString("base64");
  const privRaw     = Buffer.from(await crypto.subtle.exportKey("pkcs8", privateKey)).toString("base64");
  const privCifrada = cifrarChavePrivada(privRaw, secret);

  await db.update(escolasTable).set({
    signingPublicKeyAnterior: escola.signingPublicKey ?? null,
    signingPublicKey:         pubRaw,
    signingPrivateKey:        privCifrada,
    atualizadoEm:             new Date(),
  }).where(eq(escolasTable.id, escola.id));

  console.log("");
  console.log("✅  Chaves Ed25519 geradas com sucesso!");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`   Escola       : ${escola.sigla} (${escola.id})`);
  console.log(`   Chave pública: ${pubRaw.substring(0, 24)}...`);
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("   A escola está pronta para emitir e verificar tokens JWT.");
  console.log("");

  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
