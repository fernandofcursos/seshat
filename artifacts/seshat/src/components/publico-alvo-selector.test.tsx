import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PublicoAlvoSelector } from "./publico-alvo-selector";

const clicar = async (value: string[], rotulo: string) => {
  const onChange = vi.fn();
  render(<PublicoAlvoSelector value={value} onChange={onChange} />);
  await userEvent.click(screen.getByRole("checkbox", { name: rotulo }));
  return onChange;
};

describe("PublicoAlvoSelector — 'Todos' é exclusivo", () => {
  it("clicar em 'Todos' deixa só ['todos']", async () => {
    expect(await clicar(["professores"], "Todos os perfis")).toHaveBeenCalledWith(["todos"]);
  });

  it("clicar em outro perfil com 'Todos' marcado troca 'Todos' pelo perfil", async () => {
    expect(await clicar(["todos"], "Professores")).toHaveBeenCalledWith(["professores"]);
  });

  it("desmarcar o último perfil volta para ['todos']", async () => {
    expect(await clicar(["professores"], "Professores")).toHaveBeenCalledWith(["todos"]);
  });

  it("nenhuma opção fica desabilitada (a exclusividade é por troca, não por bloqueio)", () => {
    render(<PublicoAlvoSelector value={["todos"]} onChange={() => {}} />);
    for (const cb of screen.getAllByRole("checkbox")) expect(cb).not.toBeDisabled();
  });
});
