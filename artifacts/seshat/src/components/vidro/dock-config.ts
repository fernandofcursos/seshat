import { Home } from "lucide-react";
import { todasAsRotas, type NavGroup } from "@/components/navegacao/use-nav-groups";

export type Atalho = { rotulo: string; href: string; icon: React.ElementType; cor: string };

const ORDEM_PADRAO = [
  "/carometro", "/ocorrencias", "/horarios", "/avisos",
  "/requerimentos", "/portal-almoxarifado", "/meu-perfil",
];

/** Ordem dos atalhos por perfil (chave = role ou "padrao"). */
export const ORDEM_ATALHOS: Record<string, string[]> = {
  padrao: ORDEM_PADRAO,
  professor: ORDEM_PADRAO,
};

/** Paleta do dock (chave = href; "inicio" e "todos" para os botões fixos). */
export const CORES_DOCK: Record<string, string> = {
  inicio: "#2c3e5a",
  "/carometro": "#3b82f6",
  "/ocorrencias": "#ef4444",
  "/horarios": "#059669",
  "/avisos": "#d97706",
  "/requerimentos": "#a855f7",
  todos: "#64748b",
};

const MAX_ATALHOS = 6;

function corDoGrupoDeOrigem(groups: NavGroup[], href: string): string {
  for (const g of groups) {
    const nosItens = g.items.some((i) => i.href === href);
    const nosSub = g.subGroups?.some((s) => s.items.some((i) => i.href === href));
    if (nosItens || nosSub) return g.color;
  }
  return CORES_DOCK.todos;
}

export function montarAtalhos(input: {
  groups: NavGroup[];
  /** Destino do Início (portal do perfil ou "/" para admin). */
  inicioHref: string;
  /** Nome do perfil ativo (chave de ORDEM_ATALHOS). */
  perfil?: string;
}): Atalho[] {
  const { groups, inicioHref, perfil } = input;
  const rotas = new Map(todasAsRotas(groups).map((r) => [r.href, r]));
  const ordem = (perfil && ORDEM_ATALHOS[perfil]) || ORDEM_ATALHOS.padrao;

  const atalhos: Atalho[] = [
    { rotulo: "Início", href: inicioHref, icon: Home, cor: CORES_DOCK.inicio },
  ];
  for (const href of ordem) {
    if (atalhos.length >= MAX_ATALHOS) break;
    const rota = rotas.get(href);
    if (!rota) continue;
    atalhos.push({
      rotulo: rota.name,
      href,
      icon: rota.icon,
      cor: CORES_DOCK[href] ?? corDoGrupoDeOrigem(groups, href),
    });
  }
  return atalhos;
}

export function tamanhoAmpliado(distancia: number, base: number): number {
  return base + Math.max(0, 1 - distancia / 130) * 24;
}
