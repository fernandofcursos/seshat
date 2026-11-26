import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OcorrenciasTab } from "./index";

function ocorrencia(id: string, dataOcorrencia: string) {
  return {
    id, estudanteId: `e-${id}`, estudanteNome: `Estudante ${id}`,
    tipoDescricao: "Atraso", disciplinaNome: null,
    dataOcorrencia, observacao: null, cienteEm: null,
    criadoEm: "2026-11-24T10:00:00.000Z",
  };
}

function renderComOcorrencias(lista: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(lista), {
    status: 200, headers: { "Content-Type": "application/json" },
  })));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><OcorrenciasTab /></QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

describe("OcorrenciasTab — data da ocorrência", () => {
  it("mostra a data em pt-BR quando a API manda só a data (YYYY-MM-DD)", async () => {
    renderComOcorrencias([ocorrencia("1", "2026-11-24")]);
    expect(await screen.findByText("24/11/2026")).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });

  it("mostra a data em pt-BR quando a API manda um timestamp ISO", async () => {
    renderComOcorrencias([ocorrencia("2", "2026-11-24T10:00:00.000Z")]);
    expect(await screen.findByText("24/11/2026")).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });
});
