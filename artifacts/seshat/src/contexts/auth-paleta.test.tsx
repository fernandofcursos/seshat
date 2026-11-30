import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let erroAuth: (() => void) | null = null;
vi.mock("@workspace/api-client-react", () => ({
  setAuthErrorCallback: (cb: (() => void) | null) => {
    erroAuth = cb;
  },
}));
vi.mock("wouter", () => ({ useLocation: () => ["/", vi.fn()] }));

import { AuthProvider, useAuth } from "./auth";

const ESPELHO = "seshat:paleta";
const base = { id: "u1", nome: "A", email: "a@b.c", codigoAcesso: "x", primeiroAcesso: false, roles: [], allRoles: [], activeRoleId: null, permissions: [], disciplinas: [] };

let ctx: ReturnType<typeof useAuth>;
function Consumidor() {
  ctx = useAuth();
  return <div data-testid="u">{ctx.user?.id ?? "-"}</div>;
}

function meResponde(paleta: unknown, id = "u1") {
  return { ok: true, status: 200, json: async () => ({ ...base, id, paleta }) };
}

function montar(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  render(
    <AuthProvider>
      <Consumidor />
    </AuthProvider>,
  );
}

const attr = () => document.documentElement.dataset.vdPaleta;
const espelho = () => JSON.parse(localStorage.getItem(ESPELHO) ?? "null");

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.vdPaleta;
  erroAuth = null;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AuthProvider — paleta", () => {
  it("aplica a paleta do /me e grava o espelho", async () => {
    montar(vi.fn().mockResolvedValue(meResponde("rosa")));
    await waitFor(() => expect(attr()).toBe("rosa"));
    expect(espelho()).toEqual({ usuarioId: "u1", paleta: "rosa" });
  });

  it("paleta null: sem atributo e espelho com null", async () => {
    montar(vi.fn().mockResolvedValue(meResponde(null)));
    await waitFor(() => expect(espelho()).toEqual({ usuarioId: "u1", paleta: null }));
    expect(attr()).toBeUndefined();
  });

  it("id desconhecido vira null sem lançar", async () => {
    montar(vi.fn().mockResolvedValue(meResponde("removida")));
    await waitFor(() => expect(espelho()).toEqual({ usuarioId: "u1", paleta: null }));
    expect(attr()).toBeUndefined();
  });

  it("espelho de outra pessoa é sobrescrito pelo valor do servidor", async () => {
    localStorage.setItem(ESPELHO, JSON.stringify({ usuarioId: "outro", paleta: "violeta" }));
    montar(vi.fn().mockResolvedValue(meResponde("floresta")));
    await waitFor(() => expect(attr()).toBe("floresta"));
    expect(espelho()).toEqual({ usuarioId: "u1", paleta: "floresta" });
  });

  it("localStorage lançando não impede aplicar o atributo", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    montar(vi.fn().mockResolvedValue(meResponde("rosa")));
    await waitFor(() => expect(attr()).toBe("rosa"));
  });

  it("escolherPaleta aplica na hora, faz PUT e resolve true", async () => {
    let resolverPut!: (v: unknown) => void;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return new Promise((r) => (resolverPut = r));
      return Promise.resolve(meResponde(null));
    });
    montar(fetchMock as unknown as ReturnType<typeof vi.fn>);
    await waitFor(() => expect(screen.getByTestId("u")).toHaveTextContent("u1"));

    let p!: Promise<boolean>;
    act(() => {
      p = ctx.escolherPaleta("violeta");
    });
    await waitFor(() => expect(attr()).toBe("violeta"));
    const put = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "PUT")!;
    expect(String(put[0])).toMatch(/\/api\/auth\/me\/paleta$/);
    expect((put[1] as RequestInit).body).toBe(JSON.stringify({ paleta: "violeta" }));
    expect((put[1] as RequestInit).credentials).toBe("include");

    await act(async () => {
      resolverPut({ ok: true, status: 204 });
      expect(await p).toBe(true);
    });
    expect(attr()).toBe("violeta");
    expect(espelho()).toEqual({ usuarioId: "u1", paleta: "violeta" });
  });

  it.each([
    ["PUT 500", () => Promise.resolve({ ok: false, status: 500 })],
    ["fetch rejeitando", () => Promise.reject(new Error("rede"))],
  ])("falha (%s) volta à paleta anterior e resolve false", async (_n, put) => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      init?.method === "PUT" ? put() : Promise.resolve(meResponde("rosa")),
    );
    montar(fetchMock as unknown as ReturnType<typeof vi.fn>);
    await waitFor(() => expect(attr()).toBe("rosa"));

    let r: boolean | undefined;
    await act(async () => {
      r = await ctx.escolherPaleta("violeta");
    });
    expect(r).toBe(false);
    expect(attr()).toBe("rosa");
    expect(espelho()).toEqual({ usuarioId: "u1", paleta: "rosa" });
    expect(ctx.user?.paleta).toBe("rosa");
  });

  it("falha de uma escolha antiga não desfaz uma escolha mais nova", async () => {
    const puts: Array<(v: unknown) => void> = [];
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      init?.method === "PUT" ? new Promise((r) => puts.push(r)) : Promise.resolve(meResponde(null)),
    );
    montar(fetchMock as unknown as ReturnType<typeof vi.fn>);
    await waitFor(() => expect(screen.getByTestId("u")).toHaveTextContent("u1"));

    let a!: Promise<boolean>;
    let b!: Promise<boolean>;
    act(() => {
      a = ctx.escolherPaleta("violeta");
    });
    act(() => {
      b = ctx.escolherPaleta("rosa");
    });
    await act(async () => {
      puts[0]({ ok: false, status: 500 });
      expect(await a).toBe(false);
    });
    expect(attr()).toBe("rosa");
    await act(async () => {
      puts[1]({ ok: true, status: 204 });
      expect(await b).toBe(true);
    });
    expect(attr()).toBe("rosa");
  });

  it("logout limpa atributo e espelho", async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(init?.method === "POST" ? { ok: true, status: 200 } : meResponde("rosa")),
    );
    montar(fetchMock as unknown as ReturnType<typeof vi.fn>);
    await waitFor(() => expect(attr()).toBe("rosa"));
    await act(async () => {
      await ctx.logout();
    });
    expect(attr()).toBeUndefined();
    expect(localStorage.getItem(ESPELHO)).toBeNull();
  });

  it("callback de 401 limpa atributo e espelho", async () => {
    montar(vi.fn().mockResolvedValue(meResponde("rosa")));
    await waitFor(() => expect(attr()).toBe("rosa"));
    act(() => erroAuth?.());
    expect(attr()).toBeUndefined();
    expect(localStorage.getItem(ESPELHO)).toBeNull();
  });

  it("/me 401 limpa atributo e espelho", async () => {
    localStorage.setItem(ESPELHO, JSON.stringify({ usuarioId: "u1", paleta: "rosa" }));
    document.documentElement.dataset.vdPaleta = "rosa";
    montar(vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    await waitFor(() => expect(attr()).toBeUndefined());
    expect(localStorage.getItem(ESPELHO)).toBeNull();
  });

  it("switchRole preserva a paleta (a resposta não a traz)", async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "POST"
          ? { ok: true, status: 200, json: async () => ({ ...base, activeRoleId: "r2" }) }
          : meResponde("rosa"),
      ),
    );
    montar(fetchMock as unknown as ReturnType<typeof vi.fn>);
    await waitFor(() => expect(attr()).toBe("rosa"));
    await act(async () => {
      await ctx.switchRole("r2");
    });
    expect(attr()).toBe("rosa");
    expect(ctx.user?.paleta).toBe("rosa");
  });
});
