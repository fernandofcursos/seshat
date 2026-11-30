import { afterEach, describe, expect, it, vi } from "vitest";
import { PALETA_IDS, ehPaletaId } from "./paleta-ids";
import { PALETAS, aplicarPaleta, gravarEspelho, lerEspelho, limparEspelho } from "./paleta-vidro";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete document.documentElement.dataset.vdPaleta;
});

describe("aplicarPaleta", () => {
  it("grava e remove data-vd-paleta", () => {
    aplicarPaleta("violeta");
    expect(document.documentElement.dataset.vdPaleta).toBe("violeta");
    aplicarPaleta(null);
    expect(document.documentElement.hasAttribute("data-vd-paleta")).toBe(false);
  });
});

describe("ehPaletaId", () => {
  it("aceita os 5 ids e rejeita o resto", () => {
    for (const id of PALETA_IDS) expect(ehPaletaId(id)).toBe(true);
    expect(PALETA_IDS).toHaveLength(5);
    for (const v of ["oceano", null, 7]) expect(ehPaletaId(v)).toBe(false);
  });
});

describe("espelho", () => {
  it("faz ida e volta", () => {
    gravarEspelho("u1", "rosa");
    expect(lerEspelho()).toEqual({ usuarioId: "u1", paleta: "rosa" });
    gravarEspelho("u1", null);
    expect(lerEspelho()).toEqual({ usuarioId: "u1", paleta: null });
    limparEspelho();
    expect(lerEspelho()).toBeNull();
  });

  it("devolve null para JSON inválido, id desconhecido ou formato errado", () => {
    const chave = () => {
      gravarEspelho("x", null);
      const k = Object.keys(localStorage)[0];
      localStorage.clear();
      return k;
    };
    const k = chave();
    for (const bruto of ["{nao-json", JSON.stringify({ usuarioId: "u", paleta: "oceano" }), JSON.stringify({ usuarioId: 1, paleta: null }), JSON.stringify([1]), "null"]) {
      localStorage.setItem(k, bruto);
      expect(lerEspelho(), bruto).toBeNull();
    }
  });

  it("nunca lança se o storage falhar", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    expect(() => gravarEspelho("u", "rosa")).not.toThrow();
    expect(() => limparEspelho()).not.toThrow();
    expect(lerEspelho()).toBeNull();
  });
});

describe("PALETAS", () => {
  it("tem 6 entradas, ids únicos e ids válidos", () => {
    expect(PALETAS).toHaveLength(6);
    expect(PALETAS[0].id).toBeNull();
    expect(PALETAS[0].nome).toBe("Oceano (padrão)");
    expect(new Set(PALETAS.map((p) => p.id)).size).toBe(6);
    for (const p of PALETAS) {
      if (p.id !== null) expect(ehPaletaId(p.id)).toBe(true);
      expect(p.amostra).toHaveLength(4);
    }
  });
});
