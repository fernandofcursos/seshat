/**
 * Extração de texto de PDF (usada em POST /api/textos-padrao/extrair-texto).
 * Gera um PDF mínimo válido em memória e confere que o texto sai.
 */
import { describe, it, expect } from "vitest";
import { extrairTextoPdf } from "../lib/extrair-texto-pdf.js";

function pdfMinimo(texto: string): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "", // conteúdo preenchido abaixo
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 18 Tf 20 80 Td (${texto}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

describe("extrairTextoPdf", () => {
  it("extrai o texto de um PDF", async () => {
    const texto = await extrairTextoPdf(pdfMinimo("Ola Seshat"));
    expect(texto).toContain("Ola Seshat");
  });

  it("rejeita buffer que não é PDF", async () => {
    await expect(extrairTextoPdf(Buffer.from("isto nao e um pdf"))).rejects.toThrow();
  });
});
