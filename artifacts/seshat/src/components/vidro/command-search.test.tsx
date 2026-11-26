import { describe, it, expect, beforeAll } from "vitest";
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

function montar() {
  const { hook, history } = memoryLocation({ path: "/", record: true });
  render(
    <Router hook={hook}>
      <input aria-label="externo" />
      <textarea aria-label="area" />
      <div contentEditable suppressContentEditableWarning tabIndex={0} aria-label="editavel" />
      <CommandSearch groups={groups} />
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
