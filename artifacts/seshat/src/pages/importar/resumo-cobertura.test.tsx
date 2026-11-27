import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@workspace/api-client-react", () => ({ customFetch: vi.fn() }));

import { ListaErros, ResumoCobertura } from "./importacao-json";

const cobertura = {
  meta: 98,
  indicadores: [
    { rotulo: "Alunos", gravados: 99, total: 100, percentual: 99, atingiu: true },
    { rotulo: "Grades", gravados: 0, total: 0, percentual: null, atingiu: false },
  ],
  motivos: [{ motivo: 'turma "X" não encontrada', quantidade: 1 }],
};

describe("ResumoCobertura", () => {
  it("mostra indicadores e motivos", () => {
    render(<ResumoCobertura titulo="Base de alunos" cobertura={cobertura} />);
    expect(screen.getByText(/Alunos: 99 de 100 \(99,0%\)/)).toBeTruthy();
    expect(screen.getByText(/Grades: 0 de 0 \(—\)/)).toBeTruthy();
    expect(screen.getByText('turma "X" não encontrada')).toBeTruthy();
  });

  it("clipboard indisponível não quebra: avisa por toast", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("x")) }, configurable: true });
    render(<ResumoCobertura titulo="T" cobertura={cobertura} />);
    fireEvent.click(screen.getByRole("button", { name: /Copiar resumo/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
  });
});

describe("ListaErros", () => {
  it("fica recolhida num details", () => {
    const { container } = render(<ListaErros erros={['Aluno "A": x']} />);
    expect(container.querySelector("details:not([open])")).toBeTruthy();
    expect(screen.getByText(/1 erro\(s\) — ver lista com nomes/)).toBeTruthy();
  });
});
