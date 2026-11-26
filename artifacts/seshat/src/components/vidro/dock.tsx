import * as React from "react";
import { Link } from "wouter";
import { Menu } from "lucide-react";

import { cn } from "@/lib/utils";
import { useMovimentoPermitido } from "@/lib/tema-vidro";
import { CORES_DOCK, tamanhoAmpliado, type Atalho } from "./dock-config";

export interface DockProps {
  atalhos: Atalho[];
  isActive: (href: string) => boolean;
  onTodosModulos: () => void;
}

const tileClasse =
  "relative flex shrink-0 items-center justify-center rounded-[14px] text-white shadow-md outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40";
const dicaClasse =
  "pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/80 px-2 py-1 text-xs text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100";

function baseTamanho(): number {
  return typeof window !== "undefined" && window.innerWidth < 560 ? 36 : 44;
}

export function Dock({ atalhos, isActive, onTodosModulos }: DockProps) {
  const movimento = useMovimentoPermitido();
  const itens = React.useRef<(HTMLElement | null)[]>([]);
  const [tamanhos, setTamanhos] = React.useState<number[] | null>(null);
  const base = baseTamanho();

  const aoMover = (e: React.PointerEvent<HTMLElement>) => {
    if (!movimento || e.pointerType !== "mouse") return;
    setTamanhos(
      itens.current.map((el) => {
        if (!el) return base;
        const r = el.getBoundingClientRect();
        return tamanhoAmpliado(Math.abs(e.clientX - (r.left + r.width / 2)), base);
      }),
    );
  };
  const aoSair = () => setTamanhos(null);
  const tamanho = (i: number) => tamanhos?.[i] ?? base;
  const estilo = (i: number): React.CSSProperties => ({
    width: tamanho(i),
    height: tamanho(i),
    transition: movimento ? "width 80ms, height 80ms" : undefined,
  });

  return (
    <nav
      aria-label="Navegação principal"
      onPointerMove={aoMover}
      onPointerLeave={aoSair}
      className="vd-glass fixed bottom-2 left-1/2 z-40 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-end gap-2 overflow-x-auto px-3 pt-8"
      style={{ paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom))" }}
    >
      {atalhos.map((a, i) => {
        const ativo = isActive(a.href);
        const Icone = a.icon;
        return (
          <Link
            key={a.href}
            href={a.href}
            aria-label={a.rotulo}
            aria-current={ativo ? "page" : undefined}
            ref={(el: HTMLAnchorElement | null) => { itens.current[i] = el; }}
            className={cn(tileClasse, "group")}
            style={{ ...estilo(i), background: a.cor }}
          >
            <Icone className="h-1/2 w-1/2" aria-hidden="true" />
            <span aria-hidden="true" className={dicaClasse}>{a.rotulo}</span>
            {ativo && (
              <span aria-hidden="true" className="absolute -bottom-1.5 h-1 w-1 rounded-full bg-white" />
            )}
          </Link>
        );
      })}
      <span aria-hidden="true" className="mx-1 h-8 w-px shrink-0 self-center bg-white/30" />
      <button
        type="button"
        aria-label="Todos os módulos"
        onClick={onTodosModulos}
        ref={(el) => { itens.current[atalhos.length] = el; }}
        className={cn(tileClasse, "group")}
        style={{ ...estilo(atalhos.length), background: CORES_DOCK.todos }}
      >
        <Menu className="h-1/2 w-1/2" aria-hidden="true" />
        <span aria-hidden="true" className={dicaClasse}>Todos os módulos</span>
      </button>
    </nav>
  );
}
