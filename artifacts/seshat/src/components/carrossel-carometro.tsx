import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Presentation, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { iniciais, type ItemCarrossel } from "@/lib/carrossel-carometro";

const CHAVE_SEGUNDOS = "seshat:carrossel:segundos";
const SEGUNDOS_PADRAO = 5;
const LIMIAR_DESLIZE_PX = 50;

function lerSegundos(): number {
  try {
    const n = Number(localStorage.getItem(CHAVE_SEGUNDOS));
    return Number.isInteger(n) && n >= 1 ? n : SEGUNDOS_PADRAO;
  } catch {
    return SEGUNDOS_PADRAO;
  }
}

function gravarSegundos(n: number) {
  try {
    localStorage.setItem(CHAVE_SEGUNDOS, String(n));
  } catch {
    /* armazenamento indisponível: vale só nesta sessão */
  }
}

export function BotaoCarrossel({ onClick, desabilitado }: { onClick: () => void; desabilitado?: boolean }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={desabilitado}>
      <Presentation className="mr-2 h-4 w-4" aria-hidden="true" />
      Carrossel
    </Button>
  );
}

export function CarrosselCarometro({
  itens,
  titulo,
  aberto,
  onFechar,
  indiceInicial,
  extra,
  bloqueado,
}: {
  itens: ItemCarrossel[];
  titulo: string;
  aberto: boolean;
  onFechar: () => void;
  indiceInicial?: number;
  extra?: (item: ItemCarrossel) => ReactNode;
  bloqueado?: boolean;
}) {
  const [indice, setIndice] = useState(indiceInicial ?? 0);
  const [automatico, setAutomatico] = useState(false);
  const [segundos, setSegundos] = useState(lerSegundos);
  const [rascunho, setRascunho] = useState(() => String(lerSegundos()));
  const [fotosComErro, setFotosComErro] = useState<Set<string>>(() => new Set());
  const total = itens.length;
  const atual = Math.min(indice, Math.max(0, total - 1));
  const item: ItemCarrossel | undefined = itens[atual];

  const botaoFecharRef = useRef<HTMLButtonElement>(null);
  const onFecharRef = useRef(onFechar);
  onFecharRef.current = onFechar;
  const inicioDeslizeRef = useRef<number | null>(null);
  const dialogoRef = useRef<HTMLDivElement>(null);
  const indiceInicialRef = useRef(indiceInicial);
  indiceInicialRef.current = indiceInicial;

  // Ao abrir: recomeça do início, sem automático e sem erros de foto antigos.
  useEffect(() => {
    if (!aberto) return;
    setIndice(indiceInicialRef.current ?? 0);
    setAutomatico(false);
    setFotosComErro(new Set());
  }, [aberto]);

  const proximo = useCallback(() => setIndice(total === 0 ? 0 : (atual + 1) % total), [atual, total]);
  const anterior = useCallback(() => setIndice(total === 0 ? 0 : (atual - 1 + total) % total), [atual, total]);

  // Teclado (inativo com modal por cima).
  useEffect(() => {
    if (!aberto || bloqueado) return;
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo instanceof HTMLInputElement && e.key !== "Tab" && e.key !== "Escape") return;
      switch (e.key) {
        case "Tab": {
          const focaveis = Array.from(
            dialogoRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])") ?? [],
          );
          if (focaveis.length === 0) break;
          const primeiro = focaveis[0];
          const ultimo = focaveis[focaveis.length - 1];
          const ativo = document.activeElement;
          const dentro = !!ativo && !!dialogoRef.current?.contains(ativo);
          if (e.shiftKey && (!dentro || ativo === primeiro)) {
            e.preventDefault();
            ultimo.focus();
          } else if (!e.shiftKey && (!dentro || ativo === ultimo)) {
            e.preventDefault();
            primeiro.focus();
          }
          break;
        }
        case "ArrowRight":
        case "PageDown":
          proximo();
          break;
        case "ArrowLeft":
        case "PageUp":
          anterior();
          break;
        case " ":
          e.preventDefault();
          setAutomatico((a) => !a);
          break;
        case "Escape":
          onFecharRef.current();
          break;
      }
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, bloqueado, proximo, anterior]);

  // Automático: um timer por pessoa, recriado ao navegar (reinicia a contagem).
  useEffect(() => {
    if (bloqueado) setAutomatico(false);
  }, [bloqueado]);
  useEffect(() => {
    if (!aberto || !automatico || bloqueado || total === 0) return;
    const t = setTimeout(proximo, segundos * 1000);
    return () => clearTimeout(t);
  }, [aberto, automatico, bloqueado, segundos, total, proximo]);

  // Tela cheia da página inteira (portais do Radix no body continuam visíveis).
  useEffect(() => {
    if (!aberto) return;
    let estevaEmTelaCheia = false;
    const aoMudar = () => {
      if (document.fullscreenElement) estevaEmTelaCheia = true;
      else if (estevaEmTelaCheia) onFecharRef.current();
    };
    document.addEventListener("fullscreenchange", aoMudar);
    document.documentElement.requestFullscreen?.()?.catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", aoMudar);
      if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {});
    };
  }, [aberto]);

  // Foco: entra no ✕ e devolve ao fechar.
  useEffect(() => {
    if (!aberto) return;
    const anteriorFocado = document.activeElement as HTMLElement | null;
    botaoFecharRef.current?.focus();
    return () => anteriorFocado?.focus?.();
  }, [aberto]);

  // Pré-carrega a foto do próximo.
  useEffect(() => {
    if (!aberto || total < 2) return;
    const foto = itens[(atual + 1) % total]?.fotoUrl;
    if (foto) new Image().src = foto;
  }, [aberto, atual, total, itens]);

  if (!aberto) return null;

  const confirmarSegundos = (texto: string) => {
    const n = Number(texto);
    if (texto.trim() !== "" && Number.isInteger(n) && n >= 1) {
      setSegundos(n);
      gravarSegundos(n);
    }
  };

  const semFoto = !item?.fotoUrl || fotosComErro.has(item.id);

  return (
    <div
      ref={dialogoRef}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="dark fixed inset-0 z-[45] flex flex-col bg-background text-foreground"
    >
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <h1 className="mr-auto text-xl font-semibold">{titulo}</h1>
        <span className="text-lg tabular-nums">{total === 0 ? "0 / 0" : `${atual + 1} / ${total}`}</span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setAutomatico((a) => !a)}
          aria-label={automatico ? "Pausar automático" : "Iniciar automático"}
        >
          {automatico ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <label className="flex items-center gap-2 text-sm">
          Segundos por pessoa
          <input
            type="number"
            min={1}
            value={rascunho}
            onChange={(e) => {
              setRascunho(e.target.value);
              confirmarSegundos(e.target.value);
            }}
            onBlur={() => setRascunho(String(segundos))}
            className="h-9 w-20 rounded-md border border-input bg-background px-2"
          />
        </label>
        <Button ref={botaoFecharRef} type="button" variant="ghost" size="icon" onClick={onFechar} aria-label="Fechar carrossel">
          <X className="h-5 w-5" aria-hidden="true" />
        </Button>
      </header>

      <div
        data-testid="carrossel-palco"
        className="relative flex flex-1 touch-pan-y items-center justify-center gap-8 overflow-hidden px-16 py-6 select-none"
        onPointerDown={(e) => { inicioDeslizeRef.current = e.clientX; }}
        onPointerUp={(e) => {
          const inicio = inicioDeslizeRef.current;
          inicioDeslizeRef.current = null;
          if (inicio == null) return;
          const dx = e.clientX - inicio;
          if (dx <= -LIMIAR_DESLIZE_PX) proximo();
          else if (dx >= LIMIAR_DESLIZE_PX) anterior();
        }}
        onPointerCancel={() => { inicioDeslizeRef.current = null; }}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute left-3 top-1/2 h-14 w-14 -translate-y-1/2"
          onClick={anterior}
          aria-label="Anterior"
        >
          <ChevronLeft className="h-10 w-10" aria-hidden="true" />
        </Button>

        {item && (
          <div key={item.id} className="flex max-h-full items-center gap-10 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
            {semFoto ? (
              <div className="flex h-[60vh] aspect-[3/4] items-center justify-center rounded-lg bg-muted text-8xl font-semibold text-muted-foreground">
                {iniciais(item.nome)}
              </div>
            ) : (
              <img
                src={item.fotoUrl ?? undefined}
                alt={item.nome}
                className="h-[60vh] aspect-[3/4] rounded-lg object-cover"
                onError={() => setFotosComErro((s) => new Set(s).add(item.id))}
              />
            )}
            <div className="max-w-[40vw] space-y-3">
              <h2 className="text-5xl font-bold">{item.nome}</h2>
              {item.linhas.map((l, i) => (
                <p key={i} className="text-2xl text-muted-foreground">{l}</p>
              ))}
              {extra?.(item)}
            </div>
          </div>
        )}
        <div aria-live="polite" className="sr-only">{item?.nome}</div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-3 top-1/2 h-14 w-14 -translate-y-1/2"
          onClick={proximo}
          aria-label="Próximo"
        >
          <ChevronRight className="h-10 w-10" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
