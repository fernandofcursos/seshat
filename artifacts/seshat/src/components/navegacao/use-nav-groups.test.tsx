import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { Home } from "lucide-react";

const auth = vi.hoisted(() => ({
  user: null as { roles: string[]; permissions: string[] } | null,
}));
vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/carometro/corpo-docente", vi.fn()] }));

import { useNavGroups, todasAsRotas, type NavGroup } from "./use-nav-groups";

beforeEach(() => {
  auth.user = null;
});

describe("useNavGroups", () => {
  it("professor recebe o Portal do Professor com Carômetro e Ocorrências", () => {
    auth.user = { roles: ["professor"], permissions: ["carometro:view", "ocorrencias:create"] };
    const { result } = renderHook(() => useNavGroups());
    const g = result.current.groups.find((g) => g.label === "Portal do Professor")!;
    expect(g.items.map((i) => i.href)).toEqual(
      expect.arrayContaining(["/carometro", "/ocorrencias", "/lgpd", "/meu-perfil"]),
    );
    expect(result.current.portalHomeUrl).toBe("/portal-professor");
  });

  it("estudante não recebe grupos administrativos", () => {
    auth.user = { roles: ["estudante"], permissions: [] };
    const { result } = renderHook(() => useNavGroups());
    expect(result.current.groups.map((g) => g.label)).toEqual(["Meu Portal"]);
  });

  it("admin com estudantes:view vê Lista de estudantes (/estudantes) no grupo Carômetro", () => {
    auth.user = { roles: [], permissions: ["usuarios:manage", "carometro:view", "estudantes:view"] };
    const { result } = renderHook(() => useNavGroups());
    const g = result.current.groups.find((g) => g.label === "Carômetro")!;
    expect(g.items.map((i) => i.href)).toEqual([
      "/carometro", "/estudantes", "/carometro/equipe-gestora", "/carometro/administracao",
      "/carometro/equipe-pedagogica", "/carometro/corpo-docente", "/carometro/apoio-operacional",
    ]);
    expect(g.items.find((i) => i.href === "/estudantes")!.name).toBe("Lista de estudantes");
  });

  it("sem permissão de estudantes, o grupo Carômetro não tem /estudantes", () => {
    auth.user = { roles: [], permissions: ["usuarios:manage", "carometro:view"] };
    const { result } = renderHook(() => useNavGroups());
    const g = result.current.groups.find((g) => g.label === "Carômetro")!;
    expect(g.items.map((i) => i.href)).not.toContain("/estudantes");
  });

  it("admin com papel de portal não é só de portal (Início vai para /)", () => {
    auth.user = { roles: ["professor"], permissions: ["usuarios:manage"] };
    const { result } = renderHook(() => useNavGroups());
    expect(result.current.isPortalOnlyUser).toBe(false);
  });

  it("isActive usa a localização atual", () => {
    auth.user = { roles: ["estudante"], permissions: [] };
    const { result } = renderHook(() => useNavGroups());
    expect(result.current.isActive("/carometro")).toBe(true);
    expect(result.current.isActive("/")).toBe(false);
  });
});

describe("Manutenção → Carga de Dados", () => {
  const carga = (perms: string[]) => {
    auth.user = { roles: [], permissions: perms };
    const { result } = renderHook(() => useNavGroups());
    const manut = result.current.groups.find((g) => g.label === "Manutenção");
    return { manut, sub: manut?.subGroups?.find((s) => s.label === "Carga de Dados") };
  };

  it("com import:execute e credenciais:enviar mostra os dois itens e não existe subgrupo 'Importação'", () => {
    const { manut, sub } = carga(["import:execute", "credenciais:enviar"]);
    expect(sub!.items.map((i) => [i.name, i.href])).toEqual([
      ["Importar dados", "/importar"],
      ["Enviar e-mails iniciais", "/carga-dados/enviar-emails"],
    ]);
    expect(manut!.subGroups!.map((s) => s.label)).not.toContain("Importação");
  });

  it("só import:execute → apenas 'Importar dados'", () => {
    expect(carga(["import:execute"]).sub!.items.map((i) => i.name)).toEqual(["Importar dados"]);
  });

  it("só credenciais:enviar → apenas 'Enviar e-mails iniciais'", () => {
    expect(carga(["credenciais:enviar"]).sub!.items.map((i) => i.name)).toEqual(["Enviar e-mails iniciais"]);
  });

  it("sem nenhuma das duas não há Carga de Dados", () => {
    expect(carga(["usuarios:manage"]).sub).toBeUndefined();
  });
});

describe("todasAsRotas", () => {
  it("inclui subgrupos e não repete href", () => {
    const groups: NavGroup[] = [
      {
        label: "A", icon: Home, color: "#000", bgColor: "#fff",
        items: [{ name: "X", href: "/x", icon: Home }, { name: "Y", href: "/y", icon: Home }],
        subGroups: [{ label: "S", icon: Home, items: [
          { name: "X2", href: "/x", icon: Home }, { name: "Z", href: "/z", icon: Home },
        ] }],
      },
      { label: "B", icon: Home, color: "#000", bgColor: "#fff", items: [{ name: "Y2", href: "/y", icon: Home }] },
    ];
    expect(todasAsRotas(groups).map((i) => i.href)).toEqual(["/x", "/y", "/z"]);
  });
});
