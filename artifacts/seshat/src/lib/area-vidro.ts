import { useLayoutEffect } from "react";
import { usaAreaVidro } from "@/components/vidro/migracao";

/** Grava `data-vd-area="vidro"` em <html> (antes da pintura) em toda rota; remove no unmount. */
export function useAreaVidro(location: string): void {
  const ativa = usaAreaVidro(location);
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    if (ativa) raiz.dataset.vdArea = "vidro";
    else delete raiz.dataset.vdArea;
    return () => {
      delete raiz.dataset.vdArea;
    };
  }, [ativa]);
}
