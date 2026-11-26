import { describe, it, expect } from "vitest";
import type { NavGroup } from "@/components/navegacao/use-nav-groups";
import { montarAtalhos, ORDEM_ATALHOS, tamanhoAmpliado } from "./dock-config";

const X = () => null;
const grupoProf: NavGroup = {
  label: "Portal do Professor", icon: X, color: "#16a34a", bgColor: "",
  items: [
    { name: "Carômetro", href: "/carometro", icon: X },
    { name: "Ocorrências", href: "/ocorrencias", icon: X },
    { name: "Almoxarifado", href: "/portal-almoxarifado", icon: X },
    { name: "Privacidade & Segurança", href: "/lgpd", icon: X },
    { name: "Meu Perfil", href: "/meu-perfil", icon: X },
  ],
};

describe("montarAtalhos", () => {
  it("professor: Início + rotas que ele acessa, na ordem", () =>
    expect(montarAtalhos({ groups: [grupoProf], portalHomeUrl: "/portal-professor", roles: ["professor"] }).map(a => a.href))
      .toEqual(["/portal-professor", "/carometro", "/ocorrencias", "/portal-almoxarifado", "/meu-perfil"]));

  it("cores da paleta e da origem", () => {
    const a = montarAtalhos({ groups: [grupoProf], portalHomeUrl: "/portal-professor", roles: ["professor"] });
    expect(a.find(x => x.href === "/carometro")!.cor).toBe("#3b82f6");
    expect(a.find(x => x.href === "/portal-almoxarifado")!.cor).toBe("#16a34a");
  });

  it("estudante com poucas rotas: sem buracos", () => {
    const g: NavGroup = { label: "Portal", icon: X, color: "#0ea5e9", bgColor: "", items: [
      { name: "Requerimentos", href: "/requerimentos", icon: X },
      { name: "Meu Perfil", href: "/meu-perfil", icon: X },
    ] };
    expect(montarAtalhos({ groups: [g], portalHomeUrl: "/portal", roles: ["estudante"] }).map(a => a.href))
      .toEqual(["/portal", "/requerimentos", "/meu-perfil"]);
  });

  it("nunca passa de 6", () => {
    const g: NavGroup = { label: "Tudo", icon: X, color: "#000", bgColor: "", items:
      ORDEM_ATALHOS.padrao.map(href => ({ name: href, href, icon: X })) };
    expect(montarAtalhos({ groups: [g], portalHomeUrl: "/", roles: [] })).toHaveLength(6);
  });
});

describe("tamanhoAmpliado", () => {
  it("amplia perto do cursor", () => {
    expect(tamanhoAmpliado(0, 44)).toBe(68);
    expect(tamanhoAmpliado(65, 44)).toBe(56);
    expect(tamanhoAmpliado(200, 44)).toBe(44);
  });
});
