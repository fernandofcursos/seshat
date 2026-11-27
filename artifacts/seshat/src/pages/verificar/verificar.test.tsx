import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import App from "@/App";

const subtle = webcrypto.subtle;

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function gerarTokenAssinado() {
  const { publicKey, privateKey } = (await subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as unknown as CryptoKeyPair;
  const payload = { escolaId: "escola-1", tipo: "carteira", exp: Date.now() + 86_400_000 };
  const payloadB64 = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = new Uint8Array(
    await subtle.sign({ name: "Ed25519" }, privateKey, new TextEncoder().encode(payloadB64)),
  );
  const rawPub = new Uint8Array(await subtle.exportKey("raw", publicKey));
  return { token: `${payloadB64}.${b64url(sig)}`, publicKey: Buffer.from(rawPub).toString("base64") };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("rota pública /verificar", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let publicKey = "";

  beforeEach(() => {
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/verificar/v2/pubkey/")) return json({ publicKey });
      if (url.includes("/api/verificar/v2/status/")) {
        return json({ status: "ativa", tipo: "carteira", ano: 2026, semestre: 2 });
      }
      if (url.includes("/api/auth/me")) return json({ error: "unauthorized" }, 401);
      return json({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("usa o token do path /verificar/:token e consulta o status", async () => {
    const gerado = await gerarTokenAssinado();
    publicKey = gerado.publicKey;
    window.history.pushState({}, "", `/verificar/${gerado.token}`);

    render(<App />);

    expect(await screen.findByText("Documento Autêntico")).toBeInTheDocument();
    expect(screen.queryByText("Token não informado.")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/verificar/v2/status/${encodeURIComponent(gerado.token)}`,
    );
    expect(window.location.pathname).toBe(`/verificar/${gerado.token}`);
  });

  it("sem token continua pública e mostra 'Token não informado.'", async () => {
    window.history.pushState({}, "", "/verificar");

    render(<App />);

    expect(await screen.findByText("Token não informado.")).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe("/verificar"));
  });
});
