import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const customFetch = vi.hoisted(() => vi.fn());
vi.mock("@workspace/api-client-react", () => ({ customFetch }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import EnviarEmailsIniciaisPage from "./enviar-emails";

const ITENS = [
  { usuarioId: "u1", nome: "Ana Souza", perfis: ["professor"], emailMascarado: "a***@escola.com", codigoAcesso: "ABCD2345", status: "nunca", ultimoEnvioEm: null },
  { usuarioId: "u2", nome: "Bruno Lima", perfis: ["professor"], emailMascarado: "b***@escola.com", codigoAcesso: "EFGH6789", status: "enviado", ultimoEnvioEm: "2026-11-20T12:00:00.000Z" },
  { usuarioId: "u3", nome: "Carla Dias", perfis: ["coordenador"], emailMascarado: "c***@escola.com", codigoAcesso: "JKLM2345", status: "falhou", ultimoEnvioEm: "2026-11-21T12:00:00.000Z" },
];
const LISTA = { itens: ITENS, total: 3, pagina: 1, porPagina: 50, perfis: ["coordenador", "professor"] };

const urls = () => customFetch.mock.calls.map((c) => String(c[0]));
const posts = () => customFetch.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === "POST");

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EnviarEmailsIniciaisPage />
    </QueryClientProvider>,
  );
}

describe("EnviarEmailsIniciaisPage", () => {
  beforeEach(() => {
    customFetch.mockReset();
    customFetch.mockImplementation(async (url: string, init?: { method?: string }) =>
      init?.method === "POST" ? { enviados: 1, ignorados: 0, restantes: 0, falhas: [] } : LISTA);
  });

  it("mostra nome, perfil, e-mail mascarado, código de acesso e status", async () => {
    montar();
    const ana = within(await screen.findByRole("row", { name: /Ana Souza/ }));
    expect(ana.getByText("a***@escola.com")).toBeInTheDocument();
    expect(ana.getByText("ABCD2345")).toBeInTheDocument();
    expect(ana.getByText("professor")).toBeInTheDocument();
    expect(ana.getByText("Nunca enviado")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Bruno Lima/ })).getByText(/Enviado em/)).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Carla Dias/ })).getByText("Falhou")).toBeInTheDocument();
  });

  it("trocar o filtro de perfil refaz a consulta com perfil= na URL", async () => {
    montar();
    await screen.findByText("Ana Souza");
    fireEvent.change(screen.getByLabelText("Perfil"), { target: { value: "professor" } });
    await waitFor(() => expect(urls().some((u) => u.includes("perfil=professor"))).toBe(true));
  });

  it("enviar para uma linha só dispara o POST depois da confirmação", async () => {
    montar();
    await screen.findByText("Ana Souza");
    fireEvent.click(screen.getByRole("checkbox", { name: /Selecionar Ana Souza/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar e-mails (1)" }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText(/senhas novas/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/e-mails anteriores deixam de valer/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);

    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    const [url, init] = posts()[0] as [string, { body: string }];
    expect(url).toBe("/api/credenciais-iniciais/enviar");
    expect(JSON.parse(init.body)).toEqual({ usuarioIds: ["u1"] });
  });

  it("'Selecionar todos do filtro' envia { perfil, somenteNaoEnviados: true }", async () => {
    montar();
    await screen.findByText("Ana Souza");
    const todos = screen.getByRole("button", { name: /Selecionar todos do filtro/ });
    expect(todos).toBeDisabled(); // sem perfil escolhido
    fireEvent.change(screen.getByLabelText("Perfil"), { target: { value: "professor" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Selecionar todos do filtro/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Selecionar todos do filtro/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Enviar e-mails \(/ }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse((posts()[0][1] as { body: string }).body)).toEqual({ perfil: "professor", somenteNaoEnviados: true });
  });

  it("mostra o resultado e avisa quando restam pendentes; recarrega a lista", async () => {
    customFetch.mockImplementation(async (_u: string, init?: { method?: string }) =>
      init?.method === "POST"
        ? { enviados: 2, ignorados: 1, restantes: 40, falhas: [{ usuarioId: "u3", motivo: "envio_falhou" }], senha: "VAZOU12345" }
        : LISTA);
    montar();
    await screen.findByText("Ana Souza");
    fireEvent.click(screen.getByRole("checkbox", { name: /Selecionar Ana Souza/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar e-mails (1)" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));

    const resultado = await screen.findByRole("status");
    expect(resultado).toHaveTextContent("2 enviados");
    expect(resultado).toHaveTextContent("1 falha");
    expect(resultado).toHaveTextContent("1 ignorado");
    expect(resultado).toHaveTextContent("40 restantes");
    expect(resultado).toHaveTextContent(/envie novamente|continuar/i);
    // nenhum campo fora das contagens é exibido
    expect(document.body.textContent).not.toContain("VAZOU12345");
    // a lista foi recarregada após o envio
    await waitFor(() => expect(urls().filter((u) => u.startsWith("/api/credenciais-iniciais?")).length).toBeGreaterThanOrEqual(2));
  });

  it("estado vazio quando não há pendentes", async () => {
    customFetch.mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 50, perfis: [] });
    montar();
    expect(await screen.findByText(/Nenhum usuário pendente/)).toBeInTheDocument();
  });

  it("'Selecionar todos' só vale para o perfil inteiro: com busca ou status ativos fica desabilitado", async () => {
    montar();
    await screen.findByText("Ana Souza");
    fireEvent.change(screen.getByLabelText("Perfil"), { target: { value: "professor" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Selecionar todos/ })).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "ana" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Selecionar todos/ })).toBeDisabled());
    expect(screen.getByText(/Limpe a busca e o status/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "nunca" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Selecionar todos/ })).toBeDisabled());
  });

  it("a confirmação de 'todos' não promete uma contagem que o servidor não garante", async () => {
    montar();
    await screen.findByText("Ana Souza");
    fireEvent.change(screen.getByLabelText("Perfil"), { target: { value: "professor" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Selecionar todos/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Selecionar todos/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Enviar e-mails/ }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText(/todos os pendentes do perfil professor que ainda não receberam/)).toBeInTheDocument();
  });
});
