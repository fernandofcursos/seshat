import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { ModulosDialog } from "./modulos-dialog";
import type { NavGroup } from "@/components/navegacao/use-nav-groups";

const X = () => <svg />;
const groups: NavGroup[] = [
  { label: "Gestão", icon: X, color: "#000", bgColor: "#fff", items: [
    { name: "Carômetro", href: "/carometro", icon: X },
    { name: "Ocorrências", href: "/ocorrencias", icon: X },
  ] },
];

function montar(open = true, onOpenChange = vi.fn()) {
  const { hook } = memoryLocation({ path: "/" });
  const ui = (o: boolean) => (
    <Router hook={hook}><ModulosDialog open={o} onOpenChange={onOpenChange} groups={groups} /></Router>
  );
  const r = render(ui(open));
  return { onOpenChange, rerender: (o: boolean) => r.rerender(ui(o)) };
}

describe("ModulosDialog", () => {
  it("hrefs repetidos não geram chave duplicada", () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const dup: NavGroup[] = [
      { label: "Manutenção", icon: X, color: "#000", bgColor: "#fff", items: [], subGroups: [
        { label: "Importação", icon: X, items: [
          { name: "Cursos", href: "/importar", icon: X },
          { name: "Turmas", href: "/importar", icon: X },
        ] },
      ] },
    ];
    const { hook } = memoryLocation({ path: "/" });
    render(<Router hook={hook}><ModulosDialog open onOpenChange={() => {}} groups={dup} /></Router>);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(erro.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    erro.mockRestore();
  });
  it("filtra pelo termo", async () => {
    montar();
    await userEvent.type(screen.getByLabelText("Buscar módulo"), "ocorrencia");
    expect(screen.getByRole("link", { name: "Ocorrências" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Carômetro" })).not.toBeInTheDocument();
  });
  it("mostra mensagem vazia com o termo", async () => {
    montar();
    await userEvent.type(screen.getByLabelText("Buscar módulo"), "xyz");
    expect(screen.getByText("Nenhum módulo encontrado para “xyz”.")).toBeInTheDocument();
  });
  it("clicar num link fecha o diálogo", async () => {
    const { onOpenChange } = montar();
    await userEvent.click(screen.getByRole("link", { name: "Carômetro" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("reabrir depois de fechar mostra a lista completa", async () => {
    const { rerender } = montar();
    await userEvent.type(screen.getByLabelText("Buscar módulo"), "ocorrencia");
    rerender(false);
    rerender(true);
    expect(screen.getByLabelText("Buscar módulo")).toHaveValue("");
    expect(screen.getByRole("link", { name: "Carômetro" })).toBeInTheDocument();
  });
});
