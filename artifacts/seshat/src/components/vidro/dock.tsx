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

function baseTamanho(): number {
  return typeof window !== "undefined" && window.innerWidth < 560 ? 36 : 44;
}

type Dica = { rotulo: string; x: number };

export function Dock({ atalhos, isActive, onTodosModulos }: DockProps) {
  const movimento = useMovimentoPermitido();
  const raiz = React.useRef<HTMLDivElement>(null);
  const itens = React.useRef<(HTMLElement | null)[]>([]);
  // Centros (X) dos tiles medidos sem ampliação: evita laço de realimentação.
  const centros = React.useRef<number[] | null>(null);
  const quadro = React.useRef<number | null>(null);
  const [tamanhos, setTamanhos] = React.useState<number[] | null>(null);
  const [dica, setDica] = React.useState<Dica | null>(null);
  const [dicaEsq, setDicaEsq] = React.useState(0);
  const dicaRef = React.useRef<HTMLSpanElement>(null);
  const base = baseTamanho();

  const medirCentros = () =>
    itens.current.slice(0, atalhos.length + 1).map((el) => {
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    });

  const cancelarQuadro = () => {
    if (quadro.current !== null) cancelAnimationFrame(quadro.current);
    quadro.current = null;
  };
  React.useEffect(() => cancelarQuadro, []);

  const aoEntrar = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") centros.current = medirCentros();
  };

  const aoMover = (e: React.PointerEvent<HTMLElement>) => {
    if (!movimento || e.pointerType !== "mouse") return;
    const x = e.clientX;
    if (!centros.current) centros.current = medirCentros();
    cancelarQuadro();
    quadro.current = requestAnimationFrame(() => {
      quadro.current = null;
      const c = centros.current;
      if (c) setTamanhos(c.map((cx) => tamanhoAmpliado(Math.abs(x - cx), base)));
    });
  };

  const aoSair = () => {
    cancelarQuadro();
    centros.current = null;
    setTamanhos(null);
    setDica(null);
  };

  const mostrarDica = (rotulo: string, el: HTMLElement | null) => {
    if (!el || !raiz.current) return;
    const r = el.getBoundingClientRect();
    const rr = raiz.current.getBoundingClientRect();
    setDica({ rotulo, x: r.left + r.width / 2 - rr.left });
  };
  const esconderDica = () => setDica(null);

  // Mantém a dica dentro da largura do dock (sem depender do contêiner rolável).
  React.useLayoutEffect(() => {
    if (!dica || !dicaRef.current || !raiz.current) return;
    const w = dicaRef.current.offsetWidth;
    const total = raiz.current.offsetWidth;
    setDicaEsq(Math.max(0, Math.min(dica.x - w / 2, total - w)));
  }, [dica]);

  const tamanho = (i: number) => (movimento ? tamanhos?.[i] : undefined) ?? base;
  const estilo = (i: number): React.CSSProperties => ({
    width: tamanho(i),
    height: tamanho(i),
    transition: movimento ? "width 80ms, height 80ms" : undefined,
  });

  return (
    <div
      ref={raiz}
      className="fixed bottom-2 left-1/2 z-40 max-w-[calc(100vw-16px)] -translate-x-1/2"
    >
      {dica && (
        <span
          ref={dicaRef}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full mb-2 whitespace-nowrap rounded-md bg-black/80 px-2 py-1 text-xs text-white"
          style={{ left: dicaEsq }}
        >
          {dica.rotulo}
        </span>
      )}
      <nav
        aria-label="Navegação principal"
        onPointerEnter={aoEntrar}
        onPointerMove={aoMover}
        onPointerLeave={aoSair}
        onScroll={() => { centros.current = null; }}
        className="vd-glass flex items-end gap-2 overflow-x-auto px-3 pt-8"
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
              onPointerEnter={(e: React.PointerEvent<HTMLElement>) => mostrarDica(a.rotulo, e.currentTarget)}
              onPointerLeave={esconderDica}
              onFocus={(e: React.FocusEvent<HTMLElement>) => mostrarDica(a.rotulo, e.currentTarget)}
              onBlur={esconderDica}
              className={tileClasse}
              style={{ ...estilo(i), background: a.cor }}
            >
              <Icone className="h-1/2 w-1/2" aria-hidden="true" />
              {ativo && (
                <span aria-hidden="true" className="absolute -bottom-1.5 h-1 w-1 rounded-full bg-[color:var(--vd-texto)]" />
              )}
            </Link>
          );
        })}
        <span aria-hidden="true" className="mx-1 h-8 w-px shrink-0 self-center bg-current opacity-30" />
        <button
          type="button"
          aria-label="Todos os módulos"
          onClick={onTodosModulos}
          ref={(el) => { itens.current[atalhos.length] = el; }}
          onPointerEnter={(e) => mostrarDica("Todos os módulos", e.currentTarget)}
          onPointerLeave={esconderDica}
          onFocus={(e) => mostrarDica("Todos os módulos", e.currentTarget)}
          onBlur={esconderDica}
          className={tileClasse}
          style={{ ...estilo(atalhos.length), background: CORES_DOCK.todos }}
        >
          <Menu className="h-1/2 w-1/2" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
