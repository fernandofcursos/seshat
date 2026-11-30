import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import VerificarPage from "./index";

function b64url(obj: object) {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const tokenValido = `${b64url({ escolaId: "esc1", tipo: "carteira" })}.${btoa("assinatura")}`;
const tokenExpirado = `${b64url({ escolaId: "esc1", exp: 1000 })}.${btoa("assinatura")}`;

// Os testes montam a página dentro de <Route path="/verificar/:token">; o App hoje a renderiza sem Route
// (bug preexistente, acompanhado à parte), então lá o token não chega.
function renderPagina(token: string) {
  const { hook } = memoryLocation({ path: `/verificar/${encodeURIComponent(token)}` });
  return render(
    <Router hook={hook}>
      <Route path="/verificar/:token" component={VerificarPage} />
    </Router>,
  );
}

function simularApi(opts: { assinatura?: boolean; status?: number; corpo?: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/pubkey/")) {
        return { ok: true, status: 200, json: async () => ({ publicKey: btoa("chave") }) };
      }
      const status = opts.status ?? 200;
      return { ok: status >= 200 && status < 300, status, json: async () => opts.corpo };
    }),
  );
  vi.spyOn(crypto.subtle, "importKey").mockResolvedValue({} as CryptoKey);
  vi.spyOn(crypto.subtle, "verify").mockResolvedValue(opts.assinatura ?? true);
}

describe("VerificarPage", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["ativa", /Documento Autêntico/],
    ["revogada", /Documento revogado\./],
    ["cancelada", /Documento cancelado pela instituição\./],
  ])("status %s mostra mensagem e ícone do estado", async (status, texto) => {
    simularApi({ corpo: { status, tipo: "carteira", ano: 2026, semestre: 2 } });
    renderPagina(tokenValido);
    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.getByTestId("icone-estado")).toBeInTheDocument();
  });

  it("tem um único h1 com o título da página", async () => {
    simularApi({ corpo: { status: "ativa", tipo: "carteira", ano: 2026, semestre: 2 } });
    renderPagina(tokenValido);
    const h1 = await screen.findAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Verificação de Autenticidade");
  });

  it("assinatura inválida mostra o motivo e o ícone", async () => {
    simularApi({ assinatura: false });
    renderPagina(tokenValido);
    expect(await screen.findByText(/Assinatura digital inválida/)).toBeInTheDocument();
    expect(screen.getByText("Documento Inválido")).toBeInTheDocument();
    expect(screen.getByTestId("icone-estado")).toBeInTheDocument();
  });

  it("documento não encontrado (404) mostra o motivo", async () => {
    simularApi({ status: 404 });
    renderPagina(tokenValido);
    expect(await screen.findByText("Documento não encontrado no sistema.")).toBeInTheDocument();
  });

  it("erro de consulta mostra a mensagem, o ícone e Tentar novamente", async () => {
    simularApi({ status: 500 });
    renderPagina(tokenValido);
    expect(await screen.findByText("Erro ao consultar o sistema.")).toBeInTheDocument();
    expect(screen.getByTestId("icone-estado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });

  it("token expirado mostra o motivo sem consultar a API", async () => {
    simularApi({});
    renderPagina(tokenExpirado);
    expect(await screen.findByText("Documento expirado.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renderiza dentro de um cartão de vidro com a marca (sem link) e a aurora", async () => {
    simularApi({ corpo: { status: "ativa", tipo: "carteira", ano: 2026, semestre: 2 } });
    const { container } = renderPagina(tokenValido);
    const marca = screen.getByText("Seshat");
    expect(marca.closest('[data-slot="card"], .vd-glass')).not.toBeNull();
    expect(marca.closest("a")).toBeNull();
    expect(container.querySelector(".vd-aurora")).not.toBeNull();
    await screen.findByText(/Documento Autêntico/);
  });

  it("token com codificação malformada (%E0%A4%A) mostra 'Token malformado.' em vez de derrubar a página", async () => {
    simularApi({ corpo: {} });
    renderPagina("%E0%A4%A");
    expect(await screen.findByText(/Token malformado\./)).toBeInTheDocument();
  });

  it("'Tentar novamente' refaz a verificação e mostra o resultado novo", async () => {
    simularApi({ status: 500 });
    renderPagina(tokenValido);
    expect(await screen.findByText("Erro ao consultar o sistema.")).toBeInTheDocument();

    vi.unstubAllGlobals();
    simularApi({ corpo: { status: "ativa", tipo: "carteira", ano: 2026, semestre: 2 } });
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText(/Documento Autêntico/)).toBeInTheDocument();
  });
});
