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
    // `data-vd-tema` é gravado num layout effect, mas o renderHook só atualiza
    // `result.current` num effect passivo, depois. Por isso as duas asserções
    // ficam no mesmo waitFor: senão a checagem do hook pode perder essa corrida.
    await waitFor(() => {
      expect(document.documentElement.dataset.vdTema).toBe("escuro");
      expect(result.current).toBe("escuro");
    });
  });
});
