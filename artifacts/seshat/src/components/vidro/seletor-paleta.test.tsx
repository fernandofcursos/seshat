import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { SeletorPaleta } from "./seletor-paleta";
import { MenuUsuario } from "./menu-usuario";

const escolherPaleta = vi.fn();
const toast = vi.fn();
let paleta: string | null = null;

vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", nome: "Ana", email: "a@b.c", allRoles: [], activeRoleId: "", paleta },
    logout: vi.fn(),
    switchRole: vi.fn(),
    escolherPaleta,
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/components/security-bar", () => ({ SecurityBar: () => null }));

const NOMES = ["Oceano (padrão)", "Floresta", "Pôr do sol", "Violeta", "Rosa", "Grafite"];

beforeEach(() => {
  escolherPaleta.mockReset().mockResolvedValue(true);
  toast.mockReset();
  paleta = null;
});

describe("SeletorPaleta", () => {
  it("lista as 6 paletas pelo nome com título e descrição", () => {
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Paleta de cores" })).toHaveAccessibleDescription();
    for (const n of NOMES) expect(screen.getByRole("button", { name: n })).toBeInTheDocument();
  });
  it("marca Oceano como pressionada quando paleta é null", () => {
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Oceano (padrão)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Violeta" })).toHaveAttribute("aria-pressed", "false");
  });
  it("marca a paleta atual", () => {
    paleta = "rosa";
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Rosa" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Oceano (padrão)" })).toHaveAttribute("aria-pressed", "false");
  });
  it("clicar chama escolherPaleta com o id", async () => {
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Violeta" }));
    expect(escolherPaleta).toHaveBeenCalledWith("violeta");
    await userEvent.click(screen.getByRole("button", { name: "Oceano (padrão)" }));
    expect(escolherPaleta).toHaveBeenLastCalledWith(null);
    expect(toast).not.toHaveBeenCalled();
  });
  it("falha mostra toast destrutivo", async () => {
    escolherPaleta.mockResolvedValue(false);
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Floresta" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Não foi possível salvar a paleta.", variant: "destructive" }),
    );
  });
  it("Tab alcança e Enter aciona uma amostra", async () => {
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    const alvo = screen.getByRole("button", { name: "Floresta" });
    for (let i = 0; i < 10 && document.activeElement !== alvo; i++) await userEvent.tab();
    expect(alvo).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(escolherPaleta).toHaveBeenCalledWith("floresta");
  });
  it("amostras têm grade de 3 colunas, alvo mínimo e foco visível", () => {
    render(<SeletorPaleta open onOpenChange={() => {}} />);
    const b = screen.getByRole("button", { name: "Grafite" });
    expect(b).toHaveClass("vd-foco", "min-h-11");
    expect(b.parentElement).toHaveClass("grid-cols-3");
  });
});

describe("MenuUsuario com paleta", () => {
  it("mostra o item e abre o dialog que sobrevive ao fechar o menu", async () => {
    const { hook } = memoryLocation({ path: "/" });
    render(<Router hook={hook}><MenuUsuario /></Router>);
    await userEvent.click(screen.getByRole("button", { name: "Menu do usuário" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Paleta de cores" }));
    expect(await screen.findByRole("dialog", { name: "Paleta de cores" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Paleta de cores" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "Paleta de cores" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Violeta" })).toBeInTheDocument();
  });
});
