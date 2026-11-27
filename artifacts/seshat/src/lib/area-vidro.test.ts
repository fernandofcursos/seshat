import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useAreaVidro } from "./area-vidro";

describe("useAreaVidro", () => {
  it("grava e remove data-vd-area ao navegar", () => {
    const { rerender, unmount } = renderHook(({ l }) => useAreaVidro(l), {
      initialProps: { l: "/portal-professor" },
    });
    expect(document.documentElement.dataset.vdArea).toBe("vidro");
    rerender({ l: "/rota-nao-migrada" });
    expect(document.documentElement.dataset.vdArea).toBeUndefined();
    rerender({ l: "/portal-professor" });
    expect(document.documentElement.dataset.vdArea).toBe("vidro");
    unmount();
    expect(document.documentElement.dataset.vdArea).toBeUndefined();
  });
});
