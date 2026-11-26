import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MIGRACAO } from "@/components/vidro/migracao";
import CalendarioPage from "./index";

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** Novembro de 2026 (1º de novembro é domingo); 2º semestre termina em 20/11. */
const novembro = {
  ano: 2026,
  semestres: [
    { semestre: 1, inicio: "2026-02-02", fim: "2026-07-11" },
    { semestre: 2, inicio: "2026-08-10", fim: "2026-11-20" },
  ],
  meses: [{
    mes: 11, mesNome: "Novembro",
    dias: Array.from({ length: 30 }, (_, i) => ({
      data: `2026-11-${String(i + 1).padStart(2, "0")}`,
      diaSemana: i % 7,
      eventos: i === 19
        ? [{ id: "ev1", categoria: "feriado_distrital", titulo: "Consciência Negra", descricao: null, cor: "#fb923c", icone: "🏛️", iconeOverride: null }]
        : [],
    })),
  }],
};

// ── Infra ─────────────────────────────────────────────────────────────────────

const fetchMock = vi.fn();

function servir(fixtures: Record<string, unknown>) {
  fetchMock.mockImplementation(async (url: string) => {
    if (!(url in fixtures)) return new Response(JSON.stringify({ error: url }), { status: 404 });
    return new Response(JSON.stringify(fixtures[url]), { status: 200 });
  });
}

function renderCalendario() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <CalendarioPage />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

/** O bloco está num cartão de vidro (GlassCard/GlassPanel ou ui/card na área de vidro). */
function noVidro(el: HTMLElement) {
  expect(el.closest('[data-slot="card"], .vd-glass'), el.textContent ?? "").not.toBeNull();
}

function celula(data: string) {
  const el = document.querySelector(`[data-data="${data}"]`);
  expect(el, data).not.toBeNull();
  return el as HTMLElement;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T10:00:00"));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ── Testes ────────────────────────────────────────────────────────────────────

describe("Calendário — layout G", () => {
  it("está no manifesto de migração", () => {
    expect(MIGRACAO).toContainEqual({ rota: "/calendario", arquivos: ["src/pages/calendario/index.tsx"] });
  });

  it("título único, navegação de ano, semestres, legenda e meses em cartões de vidro", async () => {
    servir({ "/api/calendario?ano=2026": novembro });
    renderCalendario();

    const h1 = await screen.findByRole("heading", { level: 1, name: "Calendário Escolar" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    noVidro(h1);
    noVidro(screen.getByText("Gestão do calendário pedagógico anual"));
    noVidro(screen.getByText("2026"));
    noVidro(screen.getByRole("button", { name: /Importar SEEDF/ }));

    noVidro(await screen.findByText("1º Semestre:"));
    noVidro(screen.getByText("2º Semestre:"));
    expect(screen.getByText("10/08/2026 — 20/11/2026")).toBeInTheDocument();
    noVidro(screen.getByRole("button", { name: "Configurar" }));

    noVidro(screen.getByText(/Feriado nacional/));
    noVidro(screen.getByText(/Semana pedagógica/));

    const mes = await screen.findByRole("heading", { level: 3, name: "Novembro" });
    noVidro(mes);
    noVidro(celula("2026-11-24"));
  });

  it("dias fora do semestre e fins de semana usam o texto suave, sem opacidade", async () => {
    servir({ "/api/calendario?ano=2026": novembro });
    renderCalendario();
    await screen.findByRole("heading", { level: 3, name: "Novembro" });

    for (const data of ["2026-11-23", "2026-11-22", "2026-11-19"]) {
      // 23: fora do semestre (seg.); 22: domingo; 19: dia letivo (qui.)
      expect(celula(data).className).not.toMatch(/opacity/);
    }
    const numero = (data: string) => within(celula(data)).getByText(String(Number(data.slice(8))));
    expect(numero("2026-11-23").closest("[style]")?.getAttribute("style")).toContain("--vd-texto-suave");
    expect(numero("2026-11-22").closest("[style]")?.getAttribute("style")).toContain("--vd-texto-suave");
    expect(numero("2026-11-19").closest("[style*='--vd-texto-suave']")).toBeNull();
  });

  it("sem dados: semestres \"não configurado\" como antes, legenda e cabeçalho em vidro", async () => {
    servir({ "/api/calendario?ano=2026": { ano: 2026, semestres: [], meses: [] } });
    renderCalendario();
    const vazios = await screen.findAllByText("não configurado");
    expect(vazios).toHaveLength(2);
    vazios.forEach(noVidro);
    noVidro(screen.getByText(/Dia não letivo/));
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("a barra de seleção é de vidro e fica acima do dock", async () => {
    servir({ "/api/calendario?ano=2026": novembro });
    const user = userEvent.setup();
    renderCalendario();
    await screen.findByRole("heading", { level: 3, name: "Novembro" });

    expect(screen.queryByText(/selecionado/)).toBeNull();
    await user.click(celula("2026-11-19"));
    const rotulo = screen.getByText("19/11/2026 selecionado");
    const barra = rotulo.closest(".vd-glass") as HTMLElement;
    expect(barra).not.toBeNull();
    expect(barra).toHaveClass("fixed");
    expect(barra).not.toHaveClass("bottom-4");
    expect(barra.getAttribute("style")).toMatch(/bottom:\s*calc\(var\(--vd-dock-altura\) \+ 8px \+ env\(safe-area-inset-bottom\)\)/);
    expect(within(barra).getByRole("button", { name: /Limpar/ })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: /Adicionar evento/ })).toBeInTheDocument();

    await user.click(within(barra).getByRole("button", { name: /Limpar/ }));
    expect(screen.queryByText(/selecionado/)).toBeNull();
  });
});
