import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ user: { id: "u1", nome: "Maria" }, refetch: vi.fn() }) }));

import MeuPerfilPage from "./index";

const AJUDA = "Seu e-mail ainda não foi cadastrado. Informe-o para receber avisos e recuperar a senha.";
const chamadas: { url: string; init?: RequestInit }[] = [];

function responder(perfil: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    return new Response(JSON.stringify(perfil), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
}

function renderPagina() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MeuPerfilPage /></QueryClientProvider>);
}

describe("MeuPerfilPage — e-mail pendente", () => {
  beforeEach(() => { chamadas.length = 0; });
  afterEach(() => vi.unstubAllGlobals());

  it("pendente: campo de e-mail vazio e ajuda visível, ligada ao campo", async () => {
    responder({ id: "u1", nome: "Maria", email: "", emailPendente: true, dataNascimento: null, fotoUrl: null });
    renderPagina();
    const ajuda = await screen.findByText(AJUDA);
    const campo = screen.getByLabelText(/E-mail/);
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("aria-describedby", ajuda.id);
  });

  it("não pendente: mostra o e-mail e não mostra a ajuda", async () => {
    responder({ id: "u1", nome: "Maria", email: "maria@ex.com", emailPendente: false, dataNascimento: null, fotoUrl: null });
    renderPagina();
    await waitFor(() => expect(screen.getByLabelText(/E-mail/)).toHaveValue("maria@ex.com"));
    expect(screen.queryByText(AJUDA)).toBeNull();
  });

  it("pendente: informar o e-mail real envia email no PUT", async () => {
    responder({ id: "u1", nome: "Maria", email: "", emailPendente: true, dataNascimento: null, fotoUrl: null });
    renderPagina();
    await screen.findByText(AJUDA);
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: "maria@ex.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    await waitFor(() => expect(chamadas.some((c) => c.init?.method === "PUT")).toBe(true));
    const put = chamadas.find((c) => c.init?.method === "PUT")!;
    expect(JSON.parse(put.init!.body as string)).toEqual({ email: "maria@ex.com" });
  });
});
