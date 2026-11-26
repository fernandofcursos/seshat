import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { MIGRACAO, COMPONENTES_COMPARTILHADOS } from "@/components/vidro/migracao";
import { PADRAO_CORES_FIXAS } from "./cores-fixas";

describe("telas migradas sem cores neutras fixas", () => {
  it("o padrão reconhece cores neutras e ignora as com significado", () => {
    for (const c of ["bg-white", "bg-black", "text-black", "text-gray-500", "border-slate-200", "divide-zinc-100", "ring-neutral-300", "from-stone-50", "hover:bg-gray-100"]) {
      expect(PADRAO_CORES_FIXAS.test(c), c).toBe(true);
    }
    for (const c of ["bg-amber-50", "text-red-600", "bg-background", "text-white", "border-gray"]) {
      expect(PADRAO_CORES_FIXAS.test(c), c).toBe(false);
    }
  });

  it.each([...MIGRACAO.flatMap((m) => m.arquivos), ...COMPONENTES_COMPARTILHADOS])("%s não tem cores neutras fixas", (arq) => {
    const linhas = fs.readFileSync(path.resolve(__dirname, "../..", arq), "utf8").split("\n");
    const achados = linhas.flatMap((l, i) => (PADRAO_CORES_FIXAS.test(l) ? [`${i + 1}: ${l.trim()}`] : []));
    expect(achados).toEqual([]);
  });
});
