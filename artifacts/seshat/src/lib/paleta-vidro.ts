import { ehPaletaId, type PaletaId } from "./paleta-ids";

export interface PaletaInfo {
  id: PaletaId | null;
  nome: string;
  /** Quatro cores (aurora 1..4 do tema escuro) usadas na amostra do seletor. */
  amostra: [string, string, string, string];
}

export const PALETAS: readonly PaletaInfo[] = [
  { id: null, nome: "Oceano (padrão)", amostra: ["#3a6df0", "#14b8a6", "#f59e0b", "#a855f7"] },
  { id: "floresta", nome: "Floresta", amostra: ["#16a34a", "#0d9488", "#65a30d", "#0f766e"] },
  { id: "por-do-sol", nome: "Pôr do sol", amostra: ["#f97316", "#f59e0b", "#ef4444", "#ec4899"] },
  { id: "violeta", nome: "Violeta", amostra: ["#7c3aed", "#a855f7", "#6366f1", "#d946ef"] },
  { id: "rosa", nome: "Rosa", amostra: ["#ec4899", "#f472b6", "#fb7185", "#c026d3"] },
  { id: "grafite", nome: "Grafite", amostra: ["#64748b", "#94a3b8", "#475569", "#78909c"] },
];

export function aplicarPaleta(id: PaletaId | null): void {
  if (id) document.documentElement.dataset.vdPaleta = id;
  else delete document.documentElement.dataset.vdPaleta;
}

const CHAVE_ESPELHO = "seshat:paleta";

export function lerEspelho(): { usuarioId: string; paleta: PaletaId | null } | null {
  try {
    const bruto = localStorage.getItem(CHAVE_ESPELHO);
    if (!bruto) return null;
    const v: unknown = JSON.parse(bruto);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const { usuarioId, paleta } = v as Record<string, unknown>;
    if (typeof usuarioId !== "string") return null;
    if (paleta === null) return { usuarioId, paleta: null };
    if (!ehPaletaId(paleta)) return null;
    return { usuarioId, paleta };
  } catch {
    return null;
  }
}

export function gravarEspelho(usuarioId: string, paleta: PaletaId | null): void {
  try {
    localStorage.setItem(CHAVE_ESPELHO, JSON.stringify({ usuarioId, paleta }));
  } catch {
    /* storage indisponível: o espelho é só otimização */
  }
}

export function limparEspelho(): void {
  try {
    localStorage.removeItem(CHAVE_ESPELHO);
  } catch {
    /* ignora */
  }
}
