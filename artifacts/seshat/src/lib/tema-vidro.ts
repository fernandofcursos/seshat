import { useEffect, useLayoutEffect, useState } from "react";

export type TemaVidro = "escuro" | "claro";

/** Padrão escuro: só a classe `a11y-light` em <html> leva ao claro (a preferência do aparelho é ignorada). */
export function resolverTema(input: { classesHtml: string[] }): TemaVidro {
  return input.classesHtml.includes("a11y-light") ? "claro" : "escuro";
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

/** Observa as classes de <html> (e a media query, se houver); chama `atualizar` a cada mudança. */
function observar(query: string | null, atualizar: () => void): () => void {
  let mql: MediaQueryList | null = null;
  try {
    mql = query !== null && typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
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

const QUERY_MOVIMENTO = "(prefers-reduced-motion: reduce)";

function temaAtual(): TemaVidro {
  return resolverTema({ classesHtml: classesDoHtml() });
}

/** Resolve o tema e grava `data-vd-tema` em <html>. Nunca mexe na classe `dark`. */
export function useTemaVidro(): TemaVidro {
  const [tema, setTema] = useState<TemaVidro>(temaAtual);

  useEffect(() => {
    const atualizar = () => setTema(temaAtual());
    atualizar();
    return observar(null, atualizar);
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
