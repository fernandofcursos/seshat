import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { TooltipProvider } from "@/components/ui/tooltip";
import Layout from "./layout";
import { rotaMigrada } from "./vidro/migracao";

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
const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: auth.user, loading: false, refetch: async () => {}, logout, switchRole }),
}));

// jsdom não tem estas APIs, usadas pelo cmdk/Radix.
beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => { logout.mockClear(); switchRole.mockClear(); auth.user = professor; });

function montar(path: string) {
  const { hook, history } = memoryLocation({ path, record: true });
  render(
    <TooltipProvider>
      <Router hook={hook}>
        <Layout><p>conteudo</p></Layout>
      </Router>
    </TooltipProvider>,
  );
  return history;
}

describe("rotas migradas", () => {
  it("rotaMigrada", () => {
    expect(rotaMigrada("/portal-professor")).toBe(true);
    expect(rotaMigrada("/portal-professor/x")).toBe(true);
    expect(rotaMigrada("/portal-professores")).toBe(false);
    expect(rotaMigrada("/rota-nao-migrada")).toBe(false);
  });
});

describe("Layout", () => {
  it("tela não migrada fica na folha de leitura; dock presente; sidebar ausente", () => {
    montar("/rota-nao-migrada");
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

  it("Início do usuário só de portal aponta para o portal", () => {
    montar("/carometro");
    expect(screen.getByRole("link", { name: "Início" })).toHaveAttribute("href", "/portal-professor");
  });

  it("Início de admin com papel de portal aponta para o Dashboard /", () => {
    auth.user = { ...professor, permissions: [...professor.permissions, "usuarios:manage"] };
    montar("/carometro");
    expect(screen.getByRole("link", { name: "Início" })).toHaveAttribute("href", "/");
  });

  it("marca da barra superior leva ao portal para quem só tem papel de portal", () => {
    montar("/carometro");
    expect(screen.getByRole("link", { name: "Seshat — início" })).toHaveAttribute("href", "/portal-professor");
  });

  it("marca da barra superior leva ao Dashboard / para admin", () => {
    auth.user = { ...professor, permissions: [...professor.permissions, "usuarios:manage"] };
    montar("/carometro");
    expect(screen.getByRole("link", { name: "Seshat — início" })).toHaveAttribute("href", "/");
  });

  it("menu do usuário tem foco visível do vidro e link Meu perfil", async () => {
    const history = montar("/carometro");
    const gatilho = screen.getByRole("button", { name: "Menu do usuário" });
    expect(gatilho).toHaveClass("vd-foco");
    await userEvent.click(gatilho);
    const item = await screen.findByRole("menuitem", { name: "Meu perfil" });
    expect(item.querySelector("svg")).not.toBeNull();
    await userEvent.click(item);
    expect(history[history.length - 1]).toBe("/meu-perfil");
  });

  it("barra superior fica em top 0 com a área segura como padding (não desloca sobre o conteúdo)", () => {
    montar("/carometro");
    const header = document.querySelector("header")!;
    expect(header).toHaveClass("top-0");
    expect(header.getAttribute("style") ?? "").toContain("padding-top");
    expect(header.getAttribute("style") ?? "").not.toMatch(/(^|;)\s*top:/);
  });
});
