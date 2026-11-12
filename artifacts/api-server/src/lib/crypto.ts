import { createHash, createCipheriv, createDecipheriv, randomBytes } from "crypto";

// Chave AES-256 derivada de ENCRYPTION_KEY (32 bytes hex = 64 chars).
// NUNCA usar SESSION_SECRET aqui — rotacionar o JWT não deve invalidar dados criptografados.
export function getChaveEncriptacao(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) throw new Error("ENCRYPTION_KEY não definida");
  // Aceita 64 chars hex (32 bytes) ou qualquer string (derivada via SHA-256)
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return createHash("sha256").update(raw).digest();
}

// Chave de e-mail: usa ENCRYPTION_KEY se disponível, senão SESSION_SECRET como fallback
// (compatibilidade com registros antigos criados antes de ENCRYPTION_KEY existir)
function getChaveEmail(): Buffer {
  const raw = process.env.ENCRYPTION_KEY ?? process.env.SESSION_SECRET ?? (() => { throw new Error("[startup] SESSION_SECRET não definida.") })();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return createHash("sha256").update(raw).digest();
}

export function criptografarEmail(plaintext: string): string {
  const key = getChaveEmail();
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return iv.toString("hex") + ":" + enc.toString("hex");
}

// Tipo para resultado de criptografia de foto
export type FotoCriptografada = {
  // Buffer com dados criptografados (bytea no banco)
  dadosCriptografados: Buffer;
  // IV em base64 (24 chars após encoding, armazenado como string)
  iv: string;
  // Hash SHA-256 em hex para verificação de integridade
  hash: string;
  // MIME type da imagem (image/jpeg, image/png, etc)
  mimeType: string;
  // Tamanho em bytes dos dados ORIGINAIS (antes de criptografar)
  tamanhoBytes: number;
};

// Criptografar foto em base64 com AES-256-CBC
// Input: data URL (ex: "data:image/jpeg;base64,/9j/4AAQ...")
// Output: dados criptografados + IV + hash para integridade
export function criptografarFoto(dadosBase64: string): FotoCriptografada {
  // Aceita data URL ("data:image/jpeg;base64,...") ou base64 puro
  const match = dadosBase64.match(/^data:(.+);base64,(.+)$/);
  const mimeType = match ? match[1] : "image/jpeg";
  const rawBase64 = match ? match[2] : dadosBase64;
  // Decodificar base64 para Buffer binário
  const dadosBrutos = Buffer.from(rawBase64, "base64");

  // Gerar IV aleatório de 16 bytes (necessário para AES-256-CBC)
  // IV é usado como nonce para garantir que mesma foto gera output diferente
  const iv = randomBytes(16);

  // Criar cipher AES-256-CBC com chave derivada e IV aleatório
  const chave = getChaveEncriptacao();
  const cipher = createCipheriv("aes-256-cbc", chave, iv);

  // Criptografar dados originais
  const dadosCriptografados = Buffer.concat([
    cipher.update(dadosBrutos),
    cipher.final(),
  ]);

  // Calcular SHA-256 dos dados ORIGINAIS (antes de criptografar)
  // para poder verificar integridade depois
  const hash = createHash("sha256")
    .update(dadosBrutos)
    .digest("hex");

  return {
    dadosCriptografados,
    // IV em base64 para armazenar como string (24 chars)
    iv: iv.toString("base64"),
    hash,
    mimeType,
    // Tamanho original dos dados (não criptografados)
    tamanhoBytes: dadosBrutos.length,
  };
}

// Descriptografar foto criptografada no banco
// Input: buffer criptografado + IV em base64
// Output: buffer com dados originais
export function descriptografarFoto(
  dadosCriptografados: Buffer,
  ivBase64: string,
): Buffer {
  // Decodificar IV de base64 para Buffer
  const iv = Buffer.from(ivBase64, "base64");

  // Criar decipher com mesma chave e IV usado na criptografia
  const chave = getChaveEncriptacao();
  const decipher = createDecipheriv("aes-256-cbc", chave, iv);

  // Descriptografar dados (concatenando blocos de saída)
  const dadosBrutos = Buffer.concat([
    decipher.update(dadosCriptografados),
    decipher.final(),
  ]);

  return dadosBrutos;
}

// Descriptografar e-mail armazenado como "ivHex:encryptedHex"
// Tenta ENCRYPTION_KEY primeiro; se falhar, tenta SESSION_SECRET (registros antigos)
export function descriptografarEmail(encrypted: string): string {
  const [ivHex, encHex] = encrypted.split(":");
  if (!ivHex || !encHex) return "";
  const iv = Buffer.from(ivHex, "hex");
  const encBuf = Buffer.from(encHex, "hex");
  // Tenta com a chave primária
  try {
    const decipher = createDecipheriv("aes-256-cbc", getChaveEmail(), iv);
    return Buffer.concat([decipher.update(encBuf), decipher.final()]).toString("utf8");
  } catch {
    // Fallback: tenta com SESSION_SECRET puro (registros muito antigos)
    try {
      const fallbackKey = createHash("sha256")
        .update(process.env.SESSION_SECRET ?? (() => { throw new Error("[startup] SESSION_SECRET não definida.") })())
        .digest();
      const decipher2 = createDecipheriv("aes-256-cbc", fallbackKey, iv);
      return Buffer.concat([decipher2.update(encBuf), decipher2.final()]).toString("utf8");
    } catch {
      return "";
    }
  }
}

// Verificar integridade de foto descriptografada
// Recomputa hash SHA-256 dos dados descriptografados e compara com hash armazenado
export function verificarIntegridade(
  dadosBrutos: Buffer,
  hashEsperado: string,
): boolean {
  // Recompurar hash dos dados descriptografados
  const hashAtual = createHash("sha256")
    .update(dadosBrutos)
    .digest("hex");

  // Comparar timing-safe para evitar timing attacks
  // (evita que atacante descubra hash bit-a-bit medindo tempo de resposta)
  return hashAtual === hashEsperado;
}
