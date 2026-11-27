// Cobertura das importações JSON (mesmo formato devolvido pela API em `cobertura`)
// e o texto do "Copiar resumo" — só contagens e motivos, sem nomes de pessoas.

export type Indicador = { rotulo: string; gravados: number; total: number; percentual: number | null; atingiu: boolean };
export type MotivoErro = { motivo: string; quantidade: number };
export type Cobertura = { meta: number; indicadores: Indicador[]; motivos: MotivoErro[] };

export function formatarPercentual(p: number | null): string {
  return p === null ? "—" : `${p.toFixed(1).replace(".", ",")}%`;
}

export function textoResumo(titulo: string, c: Cobertura): string {
  const linhas = [`Importação: ${titulo}`];
  for (const i of c.indicadores) {
    linhas.push(`${i.rotulo}: ${i.gravados}/${i.total} (${formatarPercentual(i.percentual)}) — meta > ${c.meta}%: ${i.atingiu ? "atingida" : "não atingida"}`);
  }
  if (!c.motivos.length) linhas.push("Motivos: nenhum");
  else linhas.push("Motivos:", ...c.motivos.map((m) => `- ${m.quantidade} × ${m.motivo}`));
  return linhas.join("\n");
}
