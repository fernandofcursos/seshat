import { describe, it, expect, vi, afterEach } from "vitest";
import { copiarTexto } from "./copiar-texto";

const definirClipboard = (valor: unknown) =>
  Object.defineProperty(navigator, "clipboard", { value: valor, configurable: true });

afterEach(() => definirClipboard(undefined));

describe("copiarTexto", () => {
  it("copia e devolve true", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    definirClipboard({ writeText });
    expect(await copiarTexto("ABCD1234")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("ABCD1234");
  });

  it("navegador sem área de transferência (ex.: página fora de HTTPS): false, sem lançar", async () => {
    definirClipboard(undefined);
    expect(await copiarTexto("x")).toBe(false);
  });

  it("permissão negada (writeText rejeita): false, sem lançar", async () => {
    definirClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException("negado", "NotAllowedError")) });
    expect(await copiarTexto("x")).toBe(false);
  });
});
