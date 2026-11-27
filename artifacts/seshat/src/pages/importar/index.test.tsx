import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@workspace/api-client-react", () => ({ customFetch: vi.fn() }));

import ImportarPage from "./index";

describe("ImportarPage", () => {
  it("mostra 5 cards por assunto e nenhum card antigo", () => {
    render(<QueryClientProvider client={new QueryClient()}><ImportarPage /></QueryClientProvider>);
    for (const t of ["Alunos", "Professores", "Cursos", "Disciplinas", "Turmas"]) {
      expect(screen.getByRole("heading", { name: t })).toBeInTheDocument();
    }
    expect(screen.queryByText(/Planilha de Docentes \(\.xlsx\)/)).toBeNull();
    expect(screen.queryByText(/6\. Importar Base de Alunos/)).toBeNull();
    expect(screen.getByText(/Importe a base de alunos antes — as turmas vêm dela\./)).toBeInTheDocument();
    expect(screen.getByText(/Aceita: JSON do Banco Geral, CSV/)).toBeInTheDocument();
    expect(screen.getByText(/Aceita: JSON da grade, Planilha de docentes \(\.xlsx\), CSV/)).toBeInTheDocument();
  });
});
