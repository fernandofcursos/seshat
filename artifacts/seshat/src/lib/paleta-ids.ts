// Ids das paletas de cores. Contrato com a API (api-server/src/lib/paletas.ts):
// a paridade é garantida por api-server/src/tests/paletas-paridade.test.ts.
export const PALETA_IDS = ["floresta", "por-do-sol", "violeta", "rosa", "grafite"] as const;

export type PaletaId = (typeof PALETA_IDS)[number];

export function ehPaletaId(v: unknown): v is PaletaId {
  return typeof v === "string" && (PALETA_IDS as readonly string[]).includes(v);
}
