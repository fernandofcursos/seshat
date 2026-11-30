import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OcorrenciasSlide } from "./ocorrencias-slide";

const fetchMock = vi.fn();

const semestres = [{ ano: 2026, semestre: 2, inicio: "2026-07-27", fim: "2026-12-18" }];

function servir(opts: { ocorrencias?: unknown; ocorrenciasStatus?: number; semestresStatus?: number }) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/api/calendario/semestres")) {
      return new Response(JSON.stringify(semestres), { status: opts.semestresStatus ?? 200 });
    }
    if (url.includes("/api/ocorrencias?estudanteId=")) {
      return new Response(JSON.stringify(opts.ocorrencias ?? []), { status: opts.ocorrenciasStatus ?? 200 });
    }
    return new Response("{}", { status: 404 });
  });
}

function renderSlide(props: Partial<Parameters<typeof OcorrenciasSlide>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onVer = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <OcorrenciasSlide estudanteId="e1" onVer={onVer} {...props} />
    </QueryClientProvider>,
  );
  return { onVer };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("OcorrenciasSlide", () => {
  it("busca as ocorrências do estudante e o calendário, mostra a contagem do semestre", async () => {
    servir({ ocorrencias: [
      { tipoDescricao: "Atraso", dataOcorrencia: "2026-09-01" },
      { tipoDescricao: "Atraso", dataOcorrencia: "2026-03-01" },
    ] });
    renderSlide();
    expect(await screen.findByText("Ocorrências em 2026.2: Atraso 1")).toBeInTheDocument();
  });

  it("'Ver ocorrências' chama onVer", async () => {
    servir({});
    const { onVer } = renderSlide();
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole("button", { name: "Ver ocorrências" }));
    expect(onVer).toHaveBeenCalledTimes(1);
  });

  it("erro na busca de ocorrências: linha omitida, botão continua", async () => {
    servir({ ocorrenciasStatus: 500 });
    renderSlide();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/ocorrencias?estudanteId=e1"), expect.anything()));
    await waitFor(() => expect(screen.queryByText(/Carregando ocorrências/)).toBeNull());
    expect(screen.queryByText(/Ocorrências em|Nenhuma ocorrência/)).toBeNull();
    expect(screen.getByRole("button", { name: "Ver ocorrências" })).toBeInTheDocument();
  });

  it("calendário indisponível usa jan–jun/jul–dez", async () => {
    servir({ semestresStatus: 500, ocorrencias: [{ tipoDescricao: "Atraso", dataOcorrencia: "2026-08-01" }] });
    renderSlide();
    expect(await screen.findByText("Ocorrências em 2026.2: Atraso 1")).toBeInTheDocument();
  });

  it("pré-carrega o próximo estudante", async () => {
    servir({});
    renderSlide({ proximoId: "e2" });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/ocorrencias?estudanteId=e2"), expect.anything()),
    );
  });
});
