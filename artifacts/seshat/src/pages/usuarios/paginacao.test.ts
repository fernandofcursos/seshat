import { describe, it, expect } from "vitest";
import { paginasVisiveis, faixaMostrando } from "./paginacao";

describe("paginasVisiveis", () => {
  it("mostra todas quando são poucas", () => {
    expect(paginasVisiveis(1, 1)).toEqual([1]);
    expect(paginasVisiveis(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("usa reticências nas pontas quando há muitas páginas", () => {
    expect(paginasVisiveis(1, 55)).toEqual([1, 2, 3, 4, 5, "…", 55]);
    expect(paginasVisiveis(4, 55)).toEqual([1, 2, 3, 4, 5, "…", 55]);
    expect(paginasVisiveis(5, 55)).toEqual([1, "…", 4, 5, 6, "…", 55]);
    expect(paginasVisiveis(30, 55)).toEqual([1, "…", 29, 30, 31, "…", 55]);
    expect(paginasVisiveis(52, 55)).toEqual([1, "…", 51, 52, 53, 54, 55]);
    expect(paginasVisiveis(55, 55)).toEqual([1, "…", 51, 52, 53, 54, 55]);
  });
});

describe("faixaMostrando", () => {
  it("formata em pt-BR com travessão", () => {
    expect(faixaMostrando(2, 20, 1100)).toBe("Mostrando 21–40 de 1.100");
    expect(faixaMostrando(55, 20, 1100)).toBe("Mostrando 1.081–1.100 de 1.100");
    expect(faixaMostrando(1, 20, 25)).toBe("Mostrando 1–20 de 25");
    expect(faixaMostrando(2, 20, 25)).toBe("Mostrando 21–25 de 25");
  });
});
