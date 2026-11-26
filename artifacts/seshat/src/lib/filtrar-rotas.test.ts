import { describe, it, expect } from "vitest";
import { filtrarGrupos } from "./filtrar-rotas";
import type { NavGroup } from "@/components/navegacao/use-nav-groups";

const X = () => null;
const it_ = (name: string, href: string) => ({ name, href, icon: X });
const groups: NavGroup[] = [
  { label: "Gestão", icon: X, color: "#000", bgColor: "#fff", items: [it_("Ocorrências", "/ocorrencias"), it_("Carômetro", "/carometro")] },
  {
    label: "Portal do Professor", icon: X, color: "#000", bgColor: "#fff",
    items: [1, 2, 3].map((n) => it_(`P${n}`, `/p${n}`)),
    subGroups: [{ label: "Extras", icon: X, items: [it_("P4", "/p4"), it_("P5", "/p5")] }],
  },
];
const nomes = (gs: NavGroup[]) => gs.flatMap((g) => [...g.items, ...(g.subGroups ?? []).flatMap((s) => s.items)].map((i) => i.name));

describe("filtrarGrupos", () => {
  it("acha sem acento e sem caixa", () => expect(nomes(filtrarGrupos(groups, "ocorrencia"))).toContain("Ocorrências"));
  it("rótulo do grupo traz todos os itens", () => expect(nomes(filtrarGrupos(groups, "portal do professor"))).toHaveLength(5));
  it("termo sem resultado devolve []", () => expect(filtrarGrupos(groups, "xyz")).toEqual([]));
  it("termo vazio devolve tudo", () => expect(filtrarGrupos(groups, "  ")).toEqual(groups));
  it("filtra subgrupos e descarta vazios", () => {
    const r = filtrarGrupos(groups, "p5");
    expect(r).toHaveLength(1);
    expect(r[0].items).toEqual([]);
    expect(nomes(r)).toEqual(["P5"]);
  });
});
