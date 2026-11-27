import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import LoginPage from "./index";

vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ refetch: vi.fn() }) }));
vi.mock("@/components/acessibilidade-widget", () => ({ AcessibilidadeWidget: () => null }));
vi.mock("@/components/EscolaSelectModal", () => ({ EscolaSelectModal: () => null }));

function renderLogin() {
  const { hook } = memoryLocation({ path: "/login" });
  return render(<Router hook={hook}><LoginPage /></Router>);
}

describe("LoginPage", () => {
  it("mantém heading e campos", () => {
    renderLogin();
    expect(screen.getByRole("heading", { name: /carômetro/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("email@escola.edu.br ou AB3K9M2P")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Sua senha")).toBeInTheDocument();
  });

  it("renderiza dentro de um cartão de vidro com a marca e a aurora", () => {
    const { container } = renderLogin();
    const marca = screen.getAllByText("Seshat")[0];
    expect(marca.closest("a")).toBeNull();
    expect(marca.closest('[data-slot="card"], .vd-glass')).not.toBeNull();
    expect(container.querySelector(".vd-aurora")).not.toBeNull();
  });
});
