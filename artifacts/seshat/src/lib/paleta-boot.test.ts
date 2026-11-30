import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const html = readFileSync(resolve(__dirname, "../../index.html"), "utf-8");

function extrairScript(): string {
  const m = html.match(/<script id="paleta-boot">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("script#paleta-boot não encontrado em index.html");
  return m[1];
}

function executar() {
  new Function(extrairScript())();
}

const attr = () => document.documentElement.getAttribute("data-vd-paleta");

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete document.documentElement.dataset.vdPaleta;
});

describe("script de abertura da paleta", () => {
  it("aplica a paleta do espelho", () => {
    localStorage.setItem("seshat:paleta", JSON.stringify({ usuarioId: "u1", paleta: "violeta" }));
    executar();
    expect(document.documentElement.dataset.vdPaleta).toBe("violeta");
  });

  it("não aplica nada com paleta null", () => {
    localStorage.setItem("seshat:paleta", JSON.stringify({ usuarioId: "u1", paleta: null }));
    executar();
    expect(attr()).toBeNull();
  });

  it("não aplica nada com chave ausente", () => {
    executar();
    expect(attr()).toBeNull();
  });

  it("não lança nem aplica com JSON inválido", () => {
    localStorage.setItem("seshat:paleta", "{nao-e-json");
    expect(() => executar()).not.toThrow();
    expect(attr()).toBeNull();
  });

  it("ignora paleta fora do padrão (<script>)", () => {
    localStorage.setItem("seshat:paleta", JSON.stringify({ usuarioId: "u1", paleta: "<script>" }));
    executar();
    expect(attr()).toBeNull();
  });

  it("ignora paleta que não é string", () => {
    localStorage.setItem("seshat:paleta", JSON.stringify({ usuarioId: "u1", paleta: 7 }));
    executar();
    expect(attr()).toBeNull();
  });

  it("ignora paleta longa demais", () => {
    localStorage.setItem(
      "seshat:paleta",
      JSON.stringify({ usuarioId: "u1", paleta: "a".repeat(21) }),
    );
    executar();
    expect(attr()).toBeNull();
  });

  it("não valida contra a lista de ids (id desconhecido passa)", () => {
    localStorage.setItem("seshat:paleta", JSON.stringify({ usuarioId: "u1", paleta: "oceano" }));
    executar();
    expect(attr()).toBe("oceano");
  });

  it("engole exceção de getItem", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    expect(() => executar()).not.toThrow();
    expect(attr()).toBeNull();
  });

  it("aparece antes do stylesheet e de /src/main.tsx", () => {
    const pos = html.indexOf('<script id="paleta-boot">');
    expect(pos).toBeGreaterThan(-1);
    const estilos = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m.index!);
    expect(estilos.length).toBeGreaterThan(0);
    for (const i of estilos) expect(pos).toBeLessThan(i);
    expect(pos).toBeLessThan(html.indexOf("/src/main.tsx"));
  });
});
