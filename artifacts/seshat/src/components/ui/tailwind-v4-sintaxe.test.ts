import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";

/**
 * Regressão: classes copiadas do Tailwind v3 (`max-h-[--radix-...]`) viram
 * `max-height: --radix-...` (sem var()) no v4. O navegador descarta a regra e o
 * popup do Select perde o teto de altura/rolagem (falha em celulares Xiaomi/Oppo).
 * Na v4 a sintaxe correta é `max-h-(--radix-...)`.
 */
const dir = import.meta.dirname;
const arquivos = readdirSync(dir).filter((f) => f.endsWith(".tsx"));

describe("components/ui — sintaxe de variáveis do Tailwind v4", () => {
  it.each(arquivos)("%s não usa a sintaxe v3 `-[--var]`", (arquivo) => {
    const src = readFileSync(path.join(dir, arquivo), "utf8");
    expect(src.match(/[\w-]+-\[--[\w-]+\]/g) ?? []).toEqual([]);
  });

  it("select.tsx gera CSS válido (var()) para altura máxima e origem", async () => {
    const src = readFileSync(path.join(dir, "select.tsx"), "utf8");
    const candidatos = [...src.matchAll(/"([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
    const css = (await compile("@tailwind utilities;")).build(candidatos);

    expect(css).not.toMatch(/(max-height|transform-origin|height)\s*:\s*--/);
    expect(css).toMatch(/max-height:\s*min\(var\(--radix-select-content-available-height\),\s*70dvh\)/);
    expect(css).toMatch(/transform-origin:\s*var\(--radix-select-content-transform-origin\)/);
    // Viewport sem altura fixa (altura do trigger cortava a lista em 1 linha)
    expect(src).not.toMatch(/h-\[var\(--radix-select-trigger-height\)\]/);
  });
});
