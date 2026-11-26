import { useEffect, useLayoutEffect, useState } from "react";

export type TemaVidro = "escuro" | "claro";

export function resolverTema(input: {
  aparelhoEscuro: boolean;
  classesHtml: string[];
}): TemaVidro {
  if (input.classesHtml.includes("a11y-light")) return "claro";
  if (input.classesHtml.includes("dark")) return "escuro";
  return input.aparelhoEscuro ? "escuro" : "claro";
}

export function movimentoPermitido(input: {
  reduzMovimento: boolean;
  classesHtml: string[];
}): boolean {
  if (input.reduzMovimento) return false;
  return !input.classesHtml.includes("a11y-pause-animations");
}

function classesDoHtml(): string[] {
  return Array.from(document.documentElement.classList);
}

function consultaMedia(query: string): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

/** Observa a media query e as classes de <html>; chama `atualizar` a cada mudança. */
function observar(query: string, atualizar: () => void): () => void {
  let mql: MediaQueryList | null = null;
  try {
    mql = typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
  } catch {
    mql = null;
  }
  mql?.addEventListener?.("change", atualizar);
  const observer = new MutationObserver(atualizar);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    mql?.removeEventListener?.("change", atualizar);
    observer.disconnect();
  };
}

const QUERY_ESCURO = "(prefers-color-scheme: dark)";
const QUERY_MOVIMENTO = "(prefers-reduced-motion: reduce)";

function temaAtual(): TemaVidro {
  return resolverTema({
    aparelhoEscuro: consultaMedia(QUERY_ESCURO),
    classesHtml: classesDoHtml(),
  });
}

/** Resolve o tema e grava `data-vd-tema` em <html>. Nunca mexe na classe `dark`. */
export function useTemaVidro(): TemaVidro {
  const [tema, setTema] = useState<TemaVidro>(temaAtual);

  useEffect(() => {
    const atualizar = () => setTema(temaAtual());
    atualizar();
    return observar(QUERY_ESCURO, atualizar);
  }, []);

  // Layout effect: grava o tema antes da primeira pintura (sem quadro sem tema).
  useLayoutEffect(() => {
    document.documentElement.dataset.vdTema = tema;
  }, [tema]);

  return tema;
}

function movimentoAtual(): boolean {
  return movimentoPermitido({
    reduzMovimento: consultaMedia(QUERY_MOVIMENTO),
    classesHtml: classesDoHtml(),
  });
}

export function useMovimentoPermitido(): boolean {
  const [permitido, setPermitido] = useState<boolean>(movimentoAtual);

  useEffect(() => {
    const atualizar = () => setPermitido(movimentoAtual());
    atualizar();
    return observar(QUERY_MOVIMENTO, atualizar);
  }, []);

  return permitido;
}
