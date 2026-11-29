import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ user: { roles: [], permissions: auth.permissions } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@workspace/api-client-react", () => ({ customFetch: vi.fn() }));

import ImportarPage from "./index";

const montar = () => render(<QueryClientProvider client={new QueryClient()}><ImportarPage /></QueryClientProvider>);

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

  it("com credenciais:enviar mostra o atalho para Enviar e-mails iniciais", () => {
    auth.permissions = ["import:execute", "credenciais:enviar"];
    montar();
    expect(screen.getByRole("link", { name: /Enviar e-mails iniciais/ })).toHaveAttribute("href", "/carga-dados/enviar-emails");
  });

  it("sem credenciais:enviar não mostra o atalho", () => {
    auth.permissions = ["import:execute"];
    montar();
    expect(screen.queryByRole("link", { name: /Enviar e-mails iniciais/ })).toBeNull();
  });
});
