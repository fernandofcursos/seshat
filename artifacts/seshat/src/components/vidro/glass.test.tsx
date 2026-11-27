import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AuroraBackground } from "./aurora-background";
import { GlassCard, StatTile } from "./glass";

const mov = vi.hoisted(() => ({ valor: true }));
vi.mock("@/lib/tema-vidro", () => ({
  useMovimentoPermitido: () => mov.valor,
}));

describe("primitivos de vidro", () => {
  beforeEach(() => {
    mov.valor = true;
  });

  it("GlassCard aplica vd-glass e mescla className", () => {
    render(<GlassCard className="p-4" data-testid="c" />);
    expect(screen.getByTestId("c")).toHaveClass("vd-glass", "p-4");
  });

  it("spotlight grava --vd-x/--vd-y com mouse", () => {
    render(<GlassCard spotlight data-testid="c" />);
    fireEvent.pointerMove(screen.getByTestId("c"), {
      clientX: 30,
      clientY: 40,
      pointerType: "mouse",
    });
    const el = screen.getByTestId("c");
    expect(el.style.getPropertyValue("--vd-x")).toBe("30px");
    expect(el.style.getPropertyValue("--vd-y")).toBe("40px");
  });

  it("spotlight não reage a toque", () => {
    render(<GlassCard spotlight data-testid="c" />);
    fireEvent.pointerMove(screen.getByTestId("c"), {
      clientX: 30,
      clientY: 40,
      pointerType: "touch",
    });
    expect(screen.getByTestId("c").style.getPropertyValue("--vd-x")).toBe("");
  });

  it("spotlight desligado sem movimento permitido", () => {
    mov.valor = false;
    render(<GlassCard spotlight data-testid="c" />);
    fireEvent.pointerMove(screen.getByTestId("c"), {
      clientX: 30,
      clientY: 40,
      pointerType: "mouse",
    });
    expect(screen.getByTestId("c").style.getPropertyValue("--vd-x")).toBe("");
  });

  it("StatTile mostra valor e rótulo", () => {
    render(<StatTile valor={5} rotulo="aulas hoje" />);
    expect(screen.getByText("5")).toHaveClass("vd-mono");
    expect(screen.getByText("aulas hoje")).toBeInTheDocument();
  });

  it("AuroraBackground é decorativo", () => {
    const { container } = render(<AuroraBackground />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
