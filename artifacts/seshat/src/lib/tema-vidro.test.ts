import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { resolverTema, movimentoPermitido, useTemaVidro } from "./tema-vidro";

describe("resolverTema", () => {
  it("sem classes → escuro, mesmo com aparelho claro", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
    );
    expect(resolverTema({ classesHtml: [] })).toBe("escuro");
    vi.restoreAllMocks();
  });
  it("a11y-light → claro", () => expect(resolverTema({ classesHtml: ["a11y-light"] })).toBe("claro"));
  it("dark → escuro", () => expect(resolverTema({ classesHtml: ["dark"] })).toBe("escuro"));
  it("a11y-light e dark juntos → claro", () => expect(resolverTema({ classesHtml: ["dark", "a11y-light"] })).toBe("claro"));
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
    expect(result.current).toBe("escuro");
    expect(document.documentElement.dataset.vdTema).toBe("escuro");

    document.documentElement.classList.add("a11y-light");
    // Espera o valor do próprio hook: o renderHook só atribui result.current num efeito passivo, que roda
    // depois do layout effect que grava data-vd-tema. Esperar só pelo atributo deixava uma janela de corrida.
    await waitFor(() => expect(result.current).toBe("claro"));
    expect(document.documentElement.dataset.vdTema).toBe("claro");
  });
});
