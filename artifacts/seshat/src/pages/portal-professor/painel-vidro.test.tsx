import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PainelVidro } from "./painel-vidro";
import type { Dashboard, Ocorrencia, ProfMe } from "./painel-helpers";

const estado = vi.hoisted(() => ({
  permitido: true,
  estudantes: [] as { id: string; nome: string; fotoUrl: string | null }[],
  turmaPedida: undefined as string | undefined,
  opcoes: undefined as { query?: { enabled?: boolean } } | undefined,
}));

vi.mock("@/contexts/auth", () => ({ useHasPermission: () => estado.permitido }));
vi.mock("@workspace/api-client-react", () => ({
  getListEstudantesQueryKey: (params?: object) => ["/api/estudantes", params],
  useListEstudantes: (params?: { turmaId?: string }, opcoes?: { query?: { enabled?: boolean } }) => {
    estado.turmaPedida = params?.turmaId;
    estado.opcoes = opcoes;
    return { data: estado.estudantes, isLoading: false };
  },
}));
vi.mock("@/components/avisos-widget", () => ({ AvisosWidget: () => <div>avisos</div> }));
vi.mock("@/components/cardapio-widget", () => ({ CardapioWidget: () => <div>cardapio</div> }));

function renderPainel(dash: Dashboard, me: ProfMe | undefined, ocorrencias: Ocorrencia[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(["prof-ocorrencias"], ocorrencias);
  const ui = (d: Dashboard, m: ProfMe | undefined) => (
    <QueryClientProvider client={qc}>
      <PainelVidro dash={d} me={m} />
    </QueryClientProvider>
  );
  const r = render(ui(dash, me));
  return { ...r, rerenderCom: (d: Dashboard, m: ProfMe | undefined) => r.rerender(ui(d, m)) };
}

const dashVazio: Dashboard = {
  hoje: "2026-11-28", diaSemana: 6,
  horariosDisponiveis: false, horariosPorCurso: [],
  cardapioDisponivel: false, cardapio: [], avisos: [],
};

const dashCheio: Dashboard = {
  ...dashVazio,
  hoje: "2026-11-24", diaSemana: 2, horariosDisponiveis: true,
  horariosPorCurso: [{
    cursoId: "c", cursoNome: "Informática", turnoId: "t", turnoNome: "Matutino",
    agenda: [
      { dia: 2, diaNome: "Terça", aulas: [{ horaInicio: "07:30", horaFim: "08:20", disciplinaNome: "Redes I", disciplinaSigla: "RED", turmaSigla: "2A", sala: "Lab 1" }] },
      { dia: 3, diaNome: "Quarta", aulas: [{ horaInicio: "07:30", horaFim: "08:20", disciplinaNome: "Lógica de Programação", disciplinaSigla: "LP", turmaSigla: "2A", sala: "Lab 2" }] },
    ],
  }],
};

const meCheio: ProfMe = {
  id: "p", nome: "Ana", fotoUrl: null,
  disciplinas: [{
    ofertaId: "o", disciplinaId: "d", disciplinaNome: "Redes I", disciplinaSigla: "RED",
    cursoId: "c", cursoNome: "Informática", turnoId: "t", turnoNome: "Matutino",
    turmaId: "t-2A", turmaSigla: "2A",
  }],
};

const pendente: Ocorrencia = {
  id: "o1", estudanteId: "e1", estudanteNome: "Lucas Martins", tipoDescricao: "Atraso recorrente",
  disciplinaNome: null, dataOcorrencia: "2026-11-24T00:00:00.000Z", observacao: null,
  cienteEm: null, criadoEm: "2026-11-24",
};

describe("PainelVidro", () => {
  beforeEach(() => {
    estado.permitido = true;
    estado.estudantes = [];
    estado.turmaPedida = undefined;
    estado.opcoes = undefined;
  });
  afterEach(() => vi.useRealTimers());

  it("professor sem dados não quebra", () => {
    renderPainel(dashVazio, { id: "p", nome: null, fotoUrl: null, disciplinas: [] }, []);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite)$/);
    expect(screen.getByText("Horários ainda não disponíveis.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma ocorrência aguardando ciência.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma turma vinculada às suas disciplinas.")).toBeInTheDocument();
    expect(estado.opcoes?.query?.enabled).toBe(false);
  });

  it("tile mostra o total aguardando ciência; a lista mostra só 5", () => {
    const sete = Array.from({ length: 7 }, (_, i) => ({
      ...pendente, id: `p${i}`, estudanteNome: `Estudante ${i}`, dataOcorrencia: `2026-11-1${i}`,
    }));
    renderPainel(dashCheio, meCheio, [...sete, { ...pendente, id: "c", cienteEm: "2026-11-24T10:00:00Z" }]);
    expect(screen.getByText("aguardando ciência").previousElementSibling).toHaveTextContent("7");
    expect(screen.getAllByText(/^Estudante \d$/)).toHaveLength(5);
  });

  it("turma padrão não muda sozinha num refetch depois da troca de aula", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T09:40:00"));
    const disc = meCheio.disciplinas[0];
    const me2: ProfMe = { ...meCheio, disciplinas: [disc, { ...disc, ofertaId: "o2", turmaId: "t-1B", turmaSigla: "1B" }] };
    const aulas = [
      { horaInicio: "09:20", horaFim: "10:10", disciplinaNome: "Redes I", disciplinaSigla: "RED", turmaSigla: "2A", sala: null },
      { horaInicio: "13:30", horaFim: "14:20", disciplinaNome: "Redes I", disciplinaSigla: "RED", turmaSigla: "1B", sala: null },
    ];
    const dash: Dashboard = { ...dashCheio, horariosPorCurso: [{ ...dashCheio.horariosPorCurso[0], agenda: [{ dia: 2, diaNome: "Terça", aulas }] }] };
    const { rerenderCom } = renderPainel(dash, me2, []);
    expect(estado.turmaPedida).toBe("t-2A");
    vi.setSystemTime(new Date("2026-11-24T13:40:00"));
    rerenderCom({ ...dash }, { ...me2 });
    expect(estado.turmaPedida).toBe("t-2A");
    expect(screen.getByRole("heading", { name: "Carômetro · 2A" })).toBeInTheDocument();
  });

  it("lista de ocorrências do professor não tem botão Dar ciência", () => {
    renderPainel(dashCheio, meCheio, [pendente]);
    expect(screen.getByText("Lucas Martins")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/, Ana$/);
    expect(screen.queryByRole("button", { name: /Dar ciência/ })).toBeNull();
  });

  it("trocar o dia da agenda mostra as aulas daquele dia", async () => {
    renderPainel(dashCheio, meCheio, []);
    expect(screen.getByText("Redes I")).toBeInTheDocument();
    expect(screen.getByText("2A · Lab 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Qua" }));
    expect(screen.getByText("Lógica de Programação")).toBeInTheDocument();
    expect(screen.queryByText("Redes I")).toBeNull();
    expect(screen.getByRole("button", { name: "Qua" })).toHaveAttribute("aria-pressed", "true");
  });

  it("carômetro mostra os estudantes da turma com link para o detalhe", () => {
    estado.estudantes = [
      { id: "e1", nome: "Lucas Martins", fotoUrl: null },
      { id: "e2", nome: "Beatriz Souza", fotoUrl: "/foto/e2.jpg" },
    ];
    renderPainel(dashCheio, meCheio, []);
    expect(estado.turmaPedida).toBe("t-2A");
    expect(screen.getByRole("heading", { name: "Carômetro · 2A" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lucas Martins" })).toHaveAttribute("href", "/estudantes/e1");
    expect(screen.getByText("LM")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Beatriz Souza" })).toHaveAttribute("src", "/foto/e2.jpg");
  });

  it("sem permissão não mostra o carômetro", () => {
    estado.permitido = false;
    renderPainel(dashCheio, meCheio, []);
    expect(screen.queryByRole("heading", { name: /Carômetro/ })).toBeNull();
  });
});
