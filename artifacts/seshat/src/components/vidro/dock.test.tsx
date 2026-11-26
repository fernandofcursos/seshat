import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dock } from "./dock";
import type { Atalho } from "./dock-config";

const X = () => <svg />;
const atalhos: Atalho[] = [
  { rotulo: "Início", href: "/portal", icon: X, cor: "#2c3e5a" },
  { rotulo: "Carômetro", href: "/carometro", icon: X, cor: "#3b82f6" },
];

describe("Dock", () => {
  it("marca a rota ativa e abre Todos os módulos", async () => {
    const onTodos = vi.fn();
    render(<Dock atalhos={atalhos} isActive={h => h === "/carometro"} onTodosModulos={onTodos} />);
    expect(screen.getByRole("link", { name: "Carômetro" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Início" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Todos os módulos" }));
    expect(onTodos).toHaveBeenCalled();
  });
});
