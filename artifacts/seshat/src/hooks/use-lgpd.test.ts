/**
 * useLGPD: dar/revogar consentimento grava no localStorage e sincroniza com a API sem nunca rejeitar
 * (a sincronização é disparada com `void`, então ela precisa tratar os próprios erros).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useLGPD } from "./use-lgpd";

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 201, statusText: "Created", json: async () => ({}) });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const montar = async (userId: string | null) => {
  const r = renderHook(() => useLGPD(userId));
  await waitFor(() => expect(r.result.current.isLoading).toBe(false));
  return r;
};
const corpo = () => JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);

describe("useLGPD — sincronização do consentimento", () => {
  it("dar consentimento envia POST /api/consentimentos com consentido=true", async () => {
    const { result } = await montar("u1");
    await act(async () => { result.current.giveConsent("analytics"); });
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("/api/consentimentos");
    expect(corpo()).toMatchObject({ finalidade: "analytics", consentido: true, baseLegal: "consentimento" });
    expect(result.current.hasConsent("analytics")).toBe(true);
  });

  it("revogar consentimento envia consentido=false (interesse legítimo)", async () => {
    const { result } = await montar("u1");
    await act(async () => { result.current.giveConsent("analytics"); });
    await act(async () => { result.current.revokeConsent("analytics"); });
    expect(corpo()).toMatchObject({ finalidade: "analytics", consentido: false, baseLegal: "interesse_legitimo" });
    expect(result.current.hasConsent("analytics")).toBe(false);
  });

  it("sem usuário autenticado: guarda só localmente e não chama a API", async () => {
    const { result } = await montar(null);
    await act(async () => { result.current.giveConsent("analytics"); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.hasConsent("analytics")).toBe(true);
  });

  it("consentimento essencial não é revogável nem sincronizado", async () => {
    const { result } = await montar("u1");
    await act(async () => { result.current.revokeConsent("essential"); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.hasConsent("essential")).toBe(true);
  });

  it("falha de rede na sincronização não gera rejeição não tratada e o consentimento fica salvo", async () => {
    const naoTratadas: unknown[] = [];
    const ouvir = (e: PromiseRejectionEvent) => naoTratadas.push(e.reason);
    window.addEventListener("unhandledrejection", ouvir);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = await montar("u1");
    await act(async () => { result.current.giveConsent("analytics"); });
    await new Promise((r) => setTimeout(r, 0));
    window.removeEventListener("unhandledrejection", ouvir);
    expect(naoTratadas).toEqual([]);
    expect(result.current.hasConsent("analytics")).toBe(true);
    expect(JSON.parse(localStorage.getItem("carometro_lgpd_consents_u1")!).consents.analytics).toBe(true);
  });
});
