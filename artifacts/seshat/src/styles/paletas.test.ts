import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PALETA_IDS } from "@/lib/paleta-ids";

const css = fs.readFileSync(path.resolve(__dirname, "paletas.css"), "utf8");
const areaVidro = fs.readFileSync(path.resolve(__dirname, "area-vidro.css"), "utf8");

const FUNDO = { escuro: "#0d1b33", claro: "#eef0f6" } as const;
const VARS = ["--vd-aurora-1", "--vd-aurora-2", "--vd-aurora-3", "--vd-aurora-4", "--vd-destaque", "--primary"];

function bloco(id: string, tema: string): Record<string, string> | null {
  const re = new RegExp(`([^{}]*\\[data-vd-paleta="${id}"\\][^{}]*\\[data-vd-tema="${tema}"\\][^{}]*)\\{([^}]*)\\}`);
  const m = css.replace(/\/\*[\s\S]*?\*\//g, "").match(re);
  if (!m) return null;
  expect(m[1]).toContain(":not(.a11y-high-contrast)");
  const out: Record<string, string> = {};
  for (const d of m[2].split(";")) {
    const i = d.indexOf(":");
    if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return out;
}

function foregroundTema(tema: string): string {
  const m = areaVidro.match(new RegExp(`\\[data-vd-tema="${tema}"\\]\\s*\\{[^}]*--primary-foreground:\\s*([^;]+);`));
  return m![1].trim();
}

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
function hsl(s: string): [number, number, number] {
  const [h, sa, l] = s.replace(/%/g, "").split(/\s+/).map(Number);
  const S = sa / 100, L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
function lum([r, g, b]: [number, number, number]): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function razaoContraste(a: [number, number, number], b: [number, number, number]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe.each(PALETA_IDS)("paleta %s", (id) => {
  describe.each(["escuro", "claro"] as const)("tema %s", (tema) => {
    it("tem bloco com exatamente as variáveis permitidas", () => {
      const b = bloco(id, tema);
      expect(b).not.toBeNull();
      expect(Object.keys(b!).sort()).toEqual([...VARS].sort());
    });

    it("cumpre os contrastes", () => {
      const b = bloco(id, tema)!;
      const fundo = hex(FUNDO[tema]);
      const primary = hsl(b["--primary"]);
      expect(razaoContraste(hex(b["--vd-destaque"]), fundo)).toBeGreaterThanOrEqual(4.5);
      expect(razaoContraste(primary, fundo)).toBeGreaterThanOrEqual(3);
      expect(razaoContraste(hsl(foregroundTema(tema)), primary)).toBeGreaterThanOrEqual(4.5);
    });
  });
});
