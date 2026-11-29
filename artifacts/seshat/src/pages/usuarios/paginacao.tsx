import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";

export type ItemPaginacao = number | "…";

/**
 * Números de página a exibir: primeira, última e vizinhas da atual, com reticências nos buracos.
 * Até 7 páginas mostra todas; perto das pontas mantém sempre 7 posições para o layout não pular.
 */
export function paginasVisiveis(atual: number, totalPaginas: number): ItemPaginacao[] {
  if (totalPaginas <= 7) return Array.from({ length: totalPaginas }, (_, i) => i + 1);
  if (atual <= 4) return [1, 2, 3, 4, 5, "…", totalPaginas];
  if (atual >= totalPaginas - 3) {
    return [1, "…", ...Array.from({ length: 5 }, (_, i) => totalPaginas - 4 + i)];
  }
  return [1, "…", atual - 1, atual, atual + 1, "…", totalPaginas];
}

const formatar = (n: number) => n.toLocaleString("pt-BR");

/** "Mostrando 21–40 de 1.100" */
export function faixaMostrando(pagina: number, porPagina: number, total: number): string {
  const inicio = (pagina - 1) * porPagina + 1;
  const fim = Math.min(pagina * porPagina, total);
  return `Mostrando ${formatar(inicio)}–${formatar(fim)} de ${formatar(total)}`;
}

export function Paginacao({
  pagina, porPagina, total, onMudar, carregando = false,
}: { pagina: number; porPagina: number; total: number; onMudar: (pagina: number) => void; carregando?: boolean }) {
  if (total <= porPagina) return null;
  const totalPaginas = Math.ceil(total / porPagina);

  return (
    <div className="flex flex-col items-center gap-2 pt-2">
      <Pagination aria-label="Paginação">
        <PaginationContent className="flex-wrap justify-center">
          <PaginationItem>
            <Button
              variant="ghost" size="icon" className="vd-foco"
              aria-label="Página anterior" disabled={pagina <= 1}
              onClick={() => onMudar(pagina - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          </PaginationItem>
          {paginasVisiveis(pagina, totalPaginas).map((p, i) =>
            p === "…" ? (
              <PaginationItem key={`reticencias-${i}`}>
                <span className="flex h-9 w-6 items-center justify-center text-muted-foreground">
                  <span aria-hidden>…</span>
                  <span className="sr-only">Mais páginas</span>
                </span>
              </PaginationItem>
            ) : (
              <PaginationItem key={p}>
                <Button
                  variant={p === pagina ? "default" : "ghost"} size="icon" className="vd-foco tabular-nums"
                  aria-label={`Página ${p}`} aria-current={p === pagina ? "page" : undefined}
                  onClick={() => onMudar(p)}
                >
                  {p}
                </Button>
              </PaginationItem>
            ),
          )}
          <PaginationItem>
            <Button
              variant="ghost" size="icon" className="vd-foco"
              aria-label="Próxima página" disabled={pagina >= totalPaginas}
              onClick={() => onMudar(pagina + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </PaginationItem>
        </PaginationContent>
      </Pagination>
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {faixaMostrando(pagina, porPagina, total)}
      </p>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {carregando ? "Carregando…" : ""}
      </p>
    </div>
  );
}
