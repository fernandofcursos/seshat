/** Copia para a área de transferência. Devolve false (sem lançar) quando o navegador não permite, ex.: página fora de HTTPS. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
