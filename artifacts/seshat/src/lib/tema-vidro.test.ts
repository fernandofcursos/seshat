import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { resolverTema, movimentoPermitido, useTemaVidro } from "./tema-vidro";

describe("resolverTema", () => {
  it("segue o aparelho escuro", () => expect(resolverTema({ aparelhoEscuro: true, classesHtml: [] })).toBe("escuro"));
  it("segue o aparelho claro", () => expect(resolverTema({ aparelhoEscuro: false, classesHtml: [] })).toBe("claro"));
  it("modo-claro vence aparelho escuro", () => expect(resolverTema({ aparelhoEscuro: true, classesHtml: ["a11y-light"] })).toBe("claro"));
  it("modo-escuro vence aparelho claro", () => expect(resolverTema({ aparelhoEscuro: false, classesHtml: ["dark"] })).toBe("escuro"));
});

describe("movimentoPermitido", () => {
  it("permite por padrão", () => expect(movimentoPermitido({ reduzMovimento: false, classesHtml: [] })).toBe(true));
  it("bloqueia com prefers-reduced-motion", () => expect(movimentoPermitido({ reduzMovimento: true, classesHtml: [] })).toBe(false));
  it("bloqueia com pausar animações", () => expect(movimentoPermitido({ reduzMovimento: false, classesHtml: ["a11y-pause-animations"] })).toBe(false));
});

describe("useTemaVidro", () => {
  afterEach(() => {
    document.documentElement.className = "";
    delete document.documentElement.dataset.vdTema;
    vi.restoreAllMocks();
  });

  it("atualiza data-vd-tema quando a classe do html muda, sem recarregar", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: false,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    const { result } = renderHook(() => useTemaVidro());
    expect(result.current).toBe("claro");
    expect(document.documentElement.dataset.vdTema).toBe("claro");

    document.documentElement.classList.add("dark");
    // Espera o valor do próprio hook: o renderHook só atribui result.current num efeito passivo, que roda
    // depois do layout effect que grava data-vd-tema. Esperar só pelo atributo deixava uma janela de corrida.
    await waitFor(() => expect(result.current).toBe("escuro"));
    expect(document.documentElement.dataset.vdTema).toBe("escuro");
  });
});
