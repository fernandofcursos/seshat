import { PDFParse } from "pdf-parse";

/** Extrai o texto de um PDF (pdf-parse v2: `new PDFParse({ data }).getText()`). */
export async function extrairTextoPdf(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  try {
    const resultado = await parser.getText();
    return resultado.text;
  } finally {
    await parser.destroy();
  }
}
