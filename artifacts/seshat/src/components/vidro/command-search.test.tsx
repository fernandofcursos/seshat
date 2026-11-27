import { describe, it, expect, beforeAll, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { CommandSearch } from "./command-search";
import type { NavGroup } from "@/components/navegacao/use-nav-groups";

// jsdom não tem estas APIs, usadas pelo cmdk.
beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

const X = () => <svg />;
const groups: NavGroup[] = [
  { label: "Gestão", icon: X, color: "#000", bgColor: "#fff", items: [
    { name: "Carômetro", href: "/carometro", icon: X },
    { name: "Ocorrências", href: "/ocorrencias", icon: X },
  ] },
];

const duplicados: NavGroup[] = [
  { label: "Manutenção", icon: X, color: "#000", bgColor: "#fff", items: [], subGroups: [
    { label: "Importação", icon: X, items: [
      { name: "Cursos", href: "/importar", icon: X },
      { name: "Turmas", href: "/importar", icon: X },
      { name: "Estudantes", href: "/importar", icon: X },
    ] },
  ] },
  { label: "Portal", icon: X, color: "#000", bgColor: "#fff", items: [
    { name: "Carômetro", href: "/carometro", icon: X },
  ] },
  { label: "Carômetro", icon: X, color: "#000", bgColor: "#fff", items: [
    { name: "Carômetro", href: "/carometro", icon: X },
  ] },
];

function montar(gs: NavGroup[] = groups) {
  const { hook, history } = memoryLocation({ path: "/", record: true });
  render(
    <Router hook={hook}>
      <input aria-label="externo" />
      <textarea aria-label="area" />
      <div contentEditable suppressContentEditableWarning tabIndex={0} aria-label="editavel" />
      <CommandSearch groups={gs} />
    </Router>,
  );
  return history;
}

describe("CommandSearch", () => {
  it("Ctrl+K abre e selecionar navega", async () => {
    const history = montar();
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(screen.getByRole("combobox"), "carom");
    await userEvent.click(screen.getByRole("option", { name: /Carômetro/ }));
    expect(history[history.length - 1]).toBe("/carometro");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("hrefs repetidos: seta para baixo percorre todos os itens, sem chave duplicada", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const history = montar(duplicados);
    await userEvent.click(screen.getByRole("button", { name: /Buscar tela/ }));
    const selecionado = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")?.textContent;
    expect(selecionado()).toBe("Cursos");
    const vistos = [selecionado()];
    for (let i = 0; i < 4; i++) {
      await userEvent.keyboard("{ArrowDown}");
      vistos.push(selecionado());
    }
    expect(vistos).toEqual(["Cursos", "Turmas", "Estudantes", "Carômetro", "Carômetro"]);
    const opcoes = screen.getAllByRole("option");
    expect(opcoes[opcoes.length - 1]).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(history[history.length - 1]).toBe("/carometro");
    expect(erro.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    erro.mockRestore();
  });
  it("gatilho tem foco visível do vidro", () => {
    montar();
    expect(screen.getByRole("button", { name: /Buscar tela/ })).toHaveClass("vd-foco");
  });
  it("Ctrl+K dentro de um input não abre", async () => {
    montar();
    await userEvent.click(screen.getByLabelText("externo"));
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it.each(["area", "editavel"])("Ctrl+K em %s não abre", async (rotulo) => {
    montar();
    await userEvent.click(screen.getByLabelText(rotulo));
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
