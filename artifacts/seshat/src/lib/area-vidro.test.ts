import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useAreaVidro } from "./area-vidro";

describe("useAreaVidro", () => {
  it("grava data-vd-area=vidro ao montar e remove ao desmontar", () => {
    expect(document.documentElement.dataset.vdArea).toBeUndefined();
    const { rerender, unmount } = renderHook(() => useAreaVidro());
    expect(document.documentElement.dataset.vdArea).toBe("vidro");
    rerender();
    expect(document.documentElement.dataset.vdArea).toBe("vidro");
    unmount();
    expect(document.documentElement.dataset.vdArea).toBeUndefined();
  });
});
