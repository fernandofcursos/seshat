/**
 * Descritor facial: criptografar -> descriptografar deve devolver exatamente os mesmos 128 floats.
 * Regressão: Buffer.concat de um resultado pequeno (512 bytes < 2048) vem do pool compartilhado do Node;
 * `new Float32Array(buf.buffer)` lia o pool inteiro desde o offset 0 e não o descritor.
 */
import { describe, it, expect } from "vitest";
import { criptografarDescriptor, descriptografarDescriptor } from "../lib/descritor-facial.js";

function descritorDeTeste(semente = 1): number[] {
  return Array.from({ length: 128 }, (_, i) => Math.fround(Math.sin(i * semente) / 3));
}

describe("descritor facial (criptografia)", () => {
  it("devolve exatamente os 128 valores originais (round-trip)", () => {
    const original = descritorDeTeste();
    const { dados, iv } = criptografarDescriptor(original);
    const lido = descriptografarDescriptor(dados, iv);
    expect(lido).toHaveLength(128);
    expect(lido).toEqual(original);
  });

  it("round-trip continua correto depois de outras alocações no pool de buffers", () => {
    // Aloca vários buffers pequenos para que o resultado do decipher caia num offset != 0 do pool.
    const lixo = Array.from({ length: 20 }, (_, i) => Buffer.from(`preenchimento-${i}`));
    const original = descritorDeTeste(2);
    const { dados, iv } = criptografarDescriptor(original);
    expect(lixo.length).toBe(20);
    expect(descriptografarDescriptor(dados, iv)).toEqual(original);
  });

  it("descritores diferentes não se confundem", () => {
    const a = criptografarDescriptor(descritorDeTeste(1));
    const b = criptografarDescriptor(descritorDeTeste(3));
    expect(descriptografarDescriptor(a.dados, a.iv)).not.toEqual(descriptografarDescriptor(b.dados, b.iv));
  });
});
