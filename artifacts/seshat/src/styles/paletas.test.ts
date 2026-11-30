import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PALETA_IDS } from "@/lib/paleta-ids";

const css = fs.readFileSync(path.resolve(__dirname, "paletas.css"), "utf8");
const areaVidro = fs.readFileSync(path.resolve(__dirname, "area-vidro.css"), "utf8");
const vidroCss = fs.readFileSync(path.resolve(__dirname, "vidro.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const FUNDO = { escuro: "#0d1b33", claro: "#eef0f6" } as const;
const VARS = ["--vd-aurora-1", "--vd-aurora-2", "--vd-aurora-3", "--vd-aurora-4", "--vd-destaque", "--primary"];

function bloco(id: string, tema: string): Record<string, string> | null {
  const re = new RegExp(`([^{}]*\\[data-vd-paleta="${id}"\\][^{}]*\\[data-vd-tema="${tema}"\\][^{}]*)\\{([^}]*)\\}`);
  const m = css.replace(/\/\*[\s\S]*?\*\//g, "").match(re);
  if (!m) return null;
  expect(m[1].trim().startsWith('html[data-vd-area="vidro"]')).toBe(true);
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

/* Modelo da "pior superfície" (determinístico, valores lidos de vidro.css):
   para cada cor da aurora, aurora com --vd-aurora-opacidade sobre --vd-fundo, depois o véu
   (--vd-vidro-veu) e então o vidro (--vd-vidro); vale a de menor contraste com o texto.
   É o ponto mais claro da aurora sob um card, onde vidro.css/area-vidro.css exigem 4.5:1. */
type RGBA = [number, number, number, number];
function corCss(v: string): RGBA {
  v = v.trim();
  if (v === "transparent") return [0, 0, 0, 0];
  if (v.startsWith("#")) return [...hex(v), 1];
  const n = v.match(/rgba?\(([^)]+)\)/)![1].split(",").map(Number);
  return [n[0], n[1], n[2], n[3] ?? 1];
}
function sobre(topo: RGBA, base: [number, number, number]): [number, number, number] {
  const a = topo[3];
  return [0, 1, 2].map((i) => topo[i] * a + base[i] * (1 - a)) as [number, number, number];
}
function tokensVidro(tema: string): Record<string, string> {
  const m = vidroCss.match(new RegExp(`html\\[data-vd-tema="${tema}"\\]\\s*\\{([^}]*)\\}`))!;
  const out: Record<string, string> = {};
  for (const d of m[1].split(";")) {
    const i = d.indexOf(":");
    if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return out;
}
function piorSuperficie(tema: string, auroras: string[], textos: [number, number, number][]): { rgb: [number, number, number]; min: number } {
  const t = tokensVidro(tema);
  const fundo = hex(t["--vd-fundo"]);
  const opac = Number(t["--vd-aurora-opacidade"]);
  let pior = { rgb: fundo, min: Infinity };
  for (const a of auroras) {
    const [r, g, b] = hex(a);
    let s = sobre([r, g, b, opac], fundo);
    s = sobre(corCss(t["--vd-vidro-veu"]), s);
    s = sobre(corCss(t["--vd-vidro"]), s);
    const min = Math.min(...textos.map((x) => razaoContraste(x, s)));
    if (min < pior.min) pior = { rgb: s, min };
  }
  return pior;
}

function oceano(tema: string) {
  const t = tokensVidro(tema);
  const auroras = [1, 2, 3, 4].map((i) => t[`--vd-aurora-${i}`]);
  const prim = areaVidro.match(new RegExp(`\\[data-vd-tema="${tema}"\\]\\s*\\{[^}]*--primary:\\s*([^;]+);`))![1];
  return {
    destaque: piorSuperficie(tema, auroras, [hex(t["--vd-destaque"])]).min,
    primary: piorSuperficie(tema, auroras, [hsl(prim)]).min,
  };
}

describe("modelo da pior superfície aplicado ao Oceano padrão (sanidade)", () => {
  it("escuro: destaque e primário >= 4.5", () => {
    const o = oceano("escuro");
    expect(o.destaque).toBeGreaterThanOrEqual(4.5);
    expect(o.primary).toBeGreaterThanOrEqual(4.5);
  });

  it("claro: primário >= 4.5; destaque padrão fica em ~4.12 (modelo conservador, sobre o azul da aurora)", () => {
    // Achado: o modelo é mais estrito que a medição de vidro.css/area-vidro.css no claro; o
    // limiar de 4.5 NÃO foi afrouxado para as paletas, só este valor do padrão é fixado.
    const o = oceano("claro");
    expect(o.primary).toBeGreaterThanOrEqual(4.5);
    expect(o.destaque).toBeGreaterThanOrEqual(4.1);
  });
});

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

    it("destaque e primário (usado como texto) cumprem 4.5:1 sobre a pior superfície de vidro", () => {
      const b = bloco(id, tema)!;
      const auroras = [1, 2, 3, 4].map((i) => b[`--vd-aurora-${i}`]);
      expect(piorSuperficie(tema, auroras, [hex(b["--vd-destaque"])]).min).toBeGreaterThanOrEqual(4.5);
      expect(piorSuperficie(tema, auroras, [hsl(b["--primary"])]).min).toBeGreaterThanOrEqual(4.5);
    });
  });
});
