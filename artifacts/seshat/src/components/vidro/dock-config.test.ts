import { describe, it, expect, afterEach } from "vitest";
import type { NavGroup } from "@/components/navegacao/use-nav-groups";
import { CORES_DOCK, montarAtalhos, ORDEM_ATALHOS, tamanhoAmpliado } from "./dock-config";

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
    expect(montarAtalhos({ groups: [grupoProf], inicioHref: "/portal-professor", perfil: "professor" }).map(a => a.href))
      .toEqual(["/portal-professor", "/carometro", "/ocorrencias", "/portal-almoxarifado", "/meu-perfil"]));

  it("cores da paleta e da origem", () => {
    const a = montarAtalhos({ groups: [grupoProf], inicioHref: "/portal-professor", perfil: "professor" });
    expect(a.find(x => x.href === "/carometro")!.cor).toBe("#3b82f6");
    expect(a.find(x => x.href === "/portal-almoxarifado")!.cor).toBe("#16a34a");
  });

  it("estudante com poucas rotas: sem buracos", () => {
    const g: NavGroup = { label: "Portal", icon: X, color: "#0ea5e9", bgColor: "", items: [
      { name: "Requerimentos", href: "/requerimentos", icon: X },
      { name: "Meu Perfil", href: "/meu-perfil", icon: X },
    ] };
    expect(montarAtalhos({ groups: [g], inicioHref: "/portal", perfil: "estudante" }).map(a => a.href))
      .toEqual(["/portal", "/requerimentos", "/meu-perfil"]);
  });

  it("Início usa o destino recebido", () =>
    expect(montarAtalhos({ groups: [grupoProf], inicioHref: "/", perfil: "professor" })[0])
      .toMatchObject({ rotulo: "Início", href: "/" }));

  describe("ordem pelo perfil ativo", () => {
    afterEach(() => { delete ORDEM_ATALHOS.teste; });
    it("usa a ordem do perfil informado e cai no padrão se não houver", () => {
      ORDEM_ATALHOS.teste = ["/meu-perfil", "/carometro"];
      expect(montarAtalhos({ groups: [grupoProf], inicioHref: "/", perfil: "teste" }).map(a => a.href))
        .toEqual(["/", "/meu-perfil", "/carometro"]);
      expect(montarAtalhos({ groups: [grupoProf], inicioHref: "/", perfil: "inexistente" }).map(a => a.href))
        .toEqual(["/", "/carometro", "/ocorrencias", "/portal-almoxarifado", "/meu-perfil"]);
    });
  });

  it("paleta com contraste de elemento gráfico (âmbar e verde escurecidos)", () => {
    expect(CORES_DOCK["/avisos"]).toBe("#d97706");
    expect(CORES_DOCK["/horarios"]).toBe("#059669");
  });

  it("nunca passa de 6", () => {
    const g: NavGroup = { label: "Tudo", icon: X, color: "#000", bgColor: "", items:
      ORDEM_ATALHOS.padrao.map(href => ({ name: href, href, icon: X })) };
    expect(montarAtalhos({ groups: [g], inicioHref: "/" })).toHaveLength(6);
  });
});

describe("tamanhoAmpliado", () => {
  it("amplia perto do cursor", () => {
    expect(tamanhoAmpliado(0, 44)).toBe(68);
    expect(tamanhoAmpliado(65, 44)).toBe(56);
    expect(tamanhoAmpliado(200, 44)).toBe(44);
  });
});
