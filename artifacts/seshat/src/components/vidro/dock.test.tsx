import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dock } from "./dock";
import type { Atalho } from "./dock-config";

let movimento = true;
vi.mock("@/lib/tema-vidro", () => ({ useMovimentoPermitido: () => movimento }));

const X = () => <svg />;
const atalhos: Atalho[] = [
  { rotulo: "Início", href: "/portal", icon: X, cor: "#2c3e5a" },
  { rotulo: "Carômetro", href: "/carometro", icon: X, cor: "#3b82f6" },
];
const quadro = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
const largura = (nome: string) => (screen.getByRole(nome === "Todos os módulos" ? "button" : "link", { name: nome }) as HTMLElement).style.width;

function pointer(el: Element, tipo: string, pointerType: string, clientX: number) {
  const ev = new MouseEvent(tipo, { bubbles: true, clientX });
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  act(() => { el.dispatchEvent(ev); });
}

describe("Dock", () => {
  let spy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    movimento = true;
    // Tile i (filhos do nav) tem centro em i*100 + 22.
    spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const i = this.parentElement ? Array.from(this.parentElement.children).indexOf(this) : 0;
      return { left: i * 100, width: 44, right: i * 100 + 44, top: 0, bottom: 44, height: 44, x: i * 100, y: 0, toJSON() {} } as DOMRect;
    });
  });
  afterEach(() => spy.mockRestore());

  it("marca a rota ativa e abre Todos os módulos", async () => {
    const onTodos = vi.fn();
    render(<Dock atalhos={atalhos} isActive={h => h === "/carometro"} onTodosModulos={onTodos} />);
    expect(screen.getByRole("link", { name: "Carômetro" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Início" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Todos os módulos" }));
    expect(onTodos).toHaveBeenCalled();
  });

  it("tiles e Todos os módulos usam o foco visível do vidro", () => {
    render(<Dock atalhos={atalhos} isActive={() => false} onTodosModulos={() => {}} />);
    for (const l of screen.getAllByRole("link")) expect(l).toHaveClass("vd-foco");
    expect(screen.getByRole("button", { name: "Todos os módulos" })).toHaveClass("vd-foco");
  });

  it("mouse amplia o tile sob o cursor e restaura ao sair", async () => {
    render(<Dock atalhos={atalhos} isActive={() => false} onTodosModulos={() => {}} />);
    const nav = screen.getByRole("navigation");
    pointer(nav, "pointerover", "mouse", 22);
    pointer(nav, "pointermove", "mouse", 22);
    await quadro();
    expect(largura("Início")).toBe("68px");
    expect(largura("Todos os módulos")).toBe("44px");
    pointer(nav, "pointerout", "mouse", 22);
    expect(largura("Início")).toBe("44px");
  });

  it("toque não amplia", async () => {
    render(<Dock atalhos={atalhos} isActive={() => false} onTodosModulos={() => {}} />);
    pointer(screen.getByRole("navigation"), "pointermove", "touch", 22);
    await quadro();
    expect(largura("Início")).toBe("44px");
  });

  it("sem movimento permitido não amplia", async () => {
    movimento = false;
    render(<Dock atalhos={atalhos} isActive={() => false} onTodosModulos={() => {}} />);
    pointer(screen.getByRole("navigation"), "pointermove", "mouse", 22);
    await quadro();
    expect(largura("Início")).toBe("44px");
  });

  it("mostra a dica no foco e a esconde ao sair", () => {
    render(<Dock atalhos={atalhos} isActive={() => false} onTodosModulos={() => {}} />);
    fireEvent.focus(screen.getByRole("button", { name: "Todos os módulos" }));
    expect(screen.getByText("Todos os módulos", { selector: "span" })).toBeInTheDocument();
    fireEvent.blur(screen.getByRole("button", { name: "Todos os módulos" }));
    expect(screen.queryByText("Todos os módulos", { selector: "span" })).toBeNull();
  });
});
