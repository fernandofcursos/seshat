// Paletas de cores disponíveis para personalização por usuário.
// Mantenha em sincronia com o front-end (ids são o contrato).
export const PALETA_IDS = ["floresta", "por-do-sol", "violeta", "rosa", "grafite"] as const;

export type PaletaId = (typeof PALETA_IDS)[number];

export function paletaValida(v: unknown): v is PaletaId {
  return typeof v === "string" && (PALETA_IDS as readonly string[]).includes(v);
}

/** Normaliza o valor vindo do banco: id conhecido ou null (padrão). */
export function paletaDe(valor: unknown): PaletaId | null {
  return paletaValida(valor) ? valor : null;
}
