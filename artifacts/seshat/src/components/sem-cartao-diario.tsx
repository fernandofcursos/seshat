import type { ReactNode } from "react";
import { Fingerprint } from "lucide-react";

export const MENSAGEM_CARTAO_EXPIRADO = "Seu cartão expirou. Solicite novo cartão, caso necessário.";

/**
 * Caixa do cartão de liberação diário quando não há cartão para exibir.
 * `expirado`: havia cartão aprovado para hoje, mas a janela de ±5 min já terminou.
 * Caso contrário mostra `children` (orientação própria de cada portal).
 */
export function SemCartaoDiario({ expirado, children }: Readonly<{ expirado: boolean; children: ReactNode }>) {
  return (
    <div className="rounded-xl border border-dashed border-muted p-6 text-center flex flex-col gap-2 items-center">
      <Fingerprint className="w-8 h-8 text-muted-foreground" />
      {expirado ? <p className="text-sm font-medium">{MENSAGEM_CARTAO_EXPIRADO}</p> : children}
    </div>
  );
}
