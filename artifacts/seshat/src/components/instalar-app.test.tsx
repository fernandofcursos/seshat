import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InstalarApp } from "./instalar-app";
import Layout from "./layout";

vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: null, loading: false, refetch: async () => {}, logout: async () => {}, switchRole: async () => {} }),
}));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

function disparar() {
  act(() => { window.dispatchEvent(new Event("beforeinstallprompt")); });
}

describe("banner de instalação e dock", () => {
  it("sem Layout: sem data-vd-dock; o banner usa a classe que só sobe com o dock", () => {
    render(<InstalarApp />);
    disparar();
    expect(document.documentElement).not.toHaveAttribute("data-vd-dock");
    expect(screen.getByRole("dialog", { name: "Instalar Seshat" })).toHaveClass("vd-instalar-app");
  });

  it("com Layout montado: data-vd-dock presente; some ao desmontar", () => {
    const { hook } = memoryLocation({ path: "/carometro" });
    const { unmount } = render(
      <TooltipProvider><Router hook={hook}><Layout><p>x</p></Layout></Router></TooltipProvider>,
    );
    expect(document.documentElement).toHaveAttribute("data-vd-dock");
    unmount();
    expect(document.documentElement).not.toHaveAttribute("data-vd-dock");
  });
});
