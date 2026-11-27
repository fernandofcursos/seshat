/** Telas já migradas para o vidro (renderizam direto sobre a aurora). */
export const ROTAS_MIGRADAS: readonly string[] = ["/portal-professor"];

export function rotaMigrada(location: string): boolean {
  return ROTAS_MIGRADAS.some((r) => location === r || location.startsWith(r + "/"));
}

/** Folha sólida onde as telas ainda não migradas ficam legíveis sobre a aurora. */
export function FolhaLeitura({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-folha-leitura=""
      className="rounded-[22px] bg-background p-4 text-foreground shadow md:p-8"
    >
      {children}
    </div>
  );
}
