import { useLayoutEffect } from "react";

/** Grava `data-vd-area="vidro"` em <html> (antes da pintura) em toda rota; remove no unmount. */
export function useAreaVidro(): void {
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    raiz.dataset.vdArea = "vidro";
    return () => {
      delete raiz.dataset.vdArea;
    };
  }, []);
}
