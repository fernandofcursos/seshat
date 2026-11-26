import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { TooltipProvider } from "@/components/ui/tooltip";
import Layout from "./layout";
import { rotaMigrada } from "./vidro/folha-leitura";

const logout = vi.fn(async () => {});
const switchRole = vi.fn(async () => {});
const professor = {
  id: "u1",
  nome: "Ana Souza",
  email: "ana@escola.br",
  codigoAcesso: "x",
  primeiroAcesso: false,
  roles: ["professor"],
  allRoles: [{ id: "r1", nome: "professor" }, { id: "r2", nome: "coordenador" }],
  activeRoleId: "r1",
  permissions: ["carometro:view", "ocorrencias:view"],
  disciplinas: [],
};
vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: professor, loading: false, refetch: async () => {}, logout, switchRole }),
}));

// jsdom não tem estas APIs, usadas pelo cmdk/Radix.
beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => { logout.mockClear(); switchRole.mockClear(); });

function montar(path: string) {
  const { hook } = memoryLocation({ path });
  render(
    <TooltipProvider>
      <Router hook={hook}>
        <Layout><p>conteudo</p></Layout>
      </Router>
    </TooltipProvider>,
  );
}

describe("rotas migradas", () => {
  it("rotaMigrada", () => {
    expect(rotaMigrada("/portal-professor")).toBe(true);
    expect(rotaMigrada("/portal-professor/x")).toBe(true);
    expect(rotaMigrada("/portal-professores")).toBe(false);
    expect(rotaMigrada("/carometro")).toBe(false);
  });
});

describe("Layout", () => {
  it("tela não migrada fica na folha de leitura; dock presente; sidebar ausente", () => {
    montar("/carometro");
    expect(screen.getByText("conteudo").closest("[data-folha-leitura]")).not.toBeNull();
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
    expect(document.querySelector("[data-sidebar]")).toBeNull();
    expect(screen.getByRole("main")).toHaveAttribute("id", "conteudo-principal");
  });

  it("rota migrada sem folha de leitura", () => {
    montar("/portal-professor");
    expect(screen.getByText("conteudo").closest("[data-folha-leitura]")).toBeNull();
  });

  it("menu do usuário permite sair", async () => {
    montar("/carometro");
    await userEvent.click(screen.getByRole("button", { name: "Menu do usuário" }));
    expect(await screen.findByText("ana@escola.br")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Sair" }));
    expect(logout).toHaveBeenCalled();
  });

  it("menu do usuário alterna o perfil", async () => {
    montar("/carometro");
    await userEvent.click(screen.getByRole("button", { name: "Menu do usuário" }));
    const ativo = await screen.findByRole("menuitem", { name: /professor/i });
    expect(ativo.querySelector("svg")).not.toBeNull(); // check no perfil ativo
    const outro = screen.getByRole("menuitem", { name: /coordenador/i });
    expect(outro.querySelector("svg")).toBeNull();
    await userEvent.click(outro);
    expect(switchRole).toHaveBeenCalledWith("r2");
  });
});
