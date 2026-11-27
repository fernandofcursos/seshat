import type { NavGroup, NavItem } from "@/components/navegacao/use-nav-groups";

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Filtra grupos por nome do item ou rótulo do grupo, sem acento e sem caixa. */
export function filtrarGrupos(groups: NavGroup[], termo: string): NavGroup[] {
  const t = normalizar(termo);
  if (!t) return groups;
  const bate = (s: string) => normalizar(s).includes(t);
  const itens = (items: NavItem[]) => items.filter((i) => bate(i.name));

  return groups.flatMap((g) => {
    if (bate(g.label)) return [g];
    const subGroups = (g.subGroups ?? [])
      .map((s) => (bate(s.label) ? s : { ...s, items: itens(s.items) }))
      .filter((s) => s.items.length > 0);
    const items = itens(g.items);
    if (items.length === 0 && subGroups.length === 0) return [];
    return [{ ...g, items, subGroups: g.subGroups ? subGroups : undefined }];
  });
}
