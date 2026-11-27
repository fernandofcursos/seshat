import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import App from "./App";

function b64url(obj: object) {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const token = `${b64url({ escolaId: "esc1", tipo: "carteira" })}.${btoa("assinatura")}`;

// Regressão: o App renderizava a página pública fora de um <Route path="/verificar/:token">,
// então useParams() vinha vazio e a página sempre mostrava "Token não informado.".
describe("App — rota pública /verificar", () => {
  let spies: { mockRestore: () => void }[] = [];
  beforeEach(() => {
    // jsdom não tem speechSynthesis; o AudioDescricao global chama cancel() ao trocar de rota.
    vi.stubGlobal("speechSynthesis", { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/auth/me")) return { ok: false, status: 401, json: async () => ({}) };
        if (u.includes("/api/verificar/v2/pubkey/")) {
          return { ok: true, status: 200, json: async () => ({ publicKey: btoa("chave") }) };
        }
        if (u.includes("/api/verificar/v2/status/")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ status: "ativa", tipo: "carteira", ano: 2026, semestre: 2 }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
    spies = [
      vi.spyOn(crypto.subtle, "importKey").mockResolvedValue({} as CryptoKey),
      vi.spyOn(crypto.subtle, "verify").mockResolvedValue(true),
    ];
  });
  afterEach(() => {
    cleanup(); // desmonta antes de remover os stubs (o unmount do AudioDescricao chama speechSynthesis.cancel)
    // restaura só os próprios spies: vi.restoreAllMocks() zeraria o mock de matchMedia do setup.
    spies.forEach((s) => s.mockRestore());
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("usa o token do caminho /verificar/<token> sem login", async () => {
    window.history.pushState({}, "", `/verificar/${encodeURIComponent(token)}`);
    render(<App />);
    expect(await screen.findByText(/Documento Autêntico/)).toBeInTheDocument();
    expect(screen.queryByText("Token não informado.")).toBeNull();
    expect(fetch).toHaveBeenCalledWith(`/api/verificar/v2/status/${encodeURIComponent(token)}`);
  });

  it("/verificar sem token mostra Token não informado.", async () => {
    window.history.pushState({}, "", "/verificar");
    render(<App />);
    expect(await screen.findByText("Token não informado.")).toBeInTheDocument();
  });
});
