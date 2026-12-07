import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { getChaveEncriptacao } from "./crypto.js";

// Criptografar descriptor facial (Float32Array(128) → Buffer AES-256-CBC)
export function criptografarDescriptor(descriptor: number[]): { dados: Buffer; iv: string } {
  const iv = randomBytes(16);
  const chave = getChaveEncriptacao();
  const plain = Buffer.from(new Float32Array(descriptor).buffer);
  const cipher = createCipheriv("aes-256-cbc", chave, iv);
  const dados = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { dados, iv: iv.toString("base64") };
}

export function descriptografarDescriptor(dados: Buffer, ivBase64: string): number[] {
  const iv = Buffer.from(ivBase64, "base64");
  const chave = getChaveEncriptacao();
  const decipher = createDecipheriv("aes-256-cbc", chave, iv);
  const plain = Buffer.concat([decipher.update(dados), decipher.final()]);
  // `plain` pode vir do pool compartilhado do Node (buffers < 2048 bytes): ler só a sua fatia do ArrayBuffer.
  return Array.from(new Float32Array(plain.buffer, plain.byteOffset, plain.length / 4));
}
