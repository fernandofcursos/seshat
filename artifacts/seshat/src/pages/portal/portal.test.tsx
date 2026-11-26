import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PortalEstudantePage from "./index";

vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn() } }));
vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/components/avisos-widget", () => ({ AvisosWidget: () => <div>avisos</div> }));
vi.mock("@/components/cardapio-widget", () => ({ CardapioWidget: () => <div>cardapio</div> }));

type Fixtures = Record<string, unknown>;

const meCheio = {
  usuario: {
    id: "u1", nome: "Maria Souza", codigoAcesso: "EST123",
    dataNascimento: "2005-03-10", fotoUrl: null, isMaior: true,
  },
  matriculas: [{
    id: "m1", turmaId: "t1", turmaSigla: "2A", turmaDescricao: "2º A",
    cursoId: "c1", cursoNome: "Técnico em Informática", moduloMenor: false,
    turnoId: "tn1", turnoNome: "Matutino", registro: "R001", ano: 2026, semestre: 2,
  }],
  disciplinas: [{ disciplinaOfertaId: "d1", disciplinaNome: "Redes I", cursoNome: "Técnico em Informática", turnoNome: "Matutino" }],
};

const cheio: Fixtures = {
  "/api/portal/me": meCheio,
  "/api/portal/carteiras": [
    { id: "k1", tipo: "carteira", ano: 2026, semestre: 2, horarioSaida: null, status: "ativa", token: "abc.def", criadoEm: "2026-08-01" },
  ],
  "/api/portal/ocorrencias": [
    { id: "o1", tipoOcorrenciaDescricao: "Atraso recorrente", dataOcorrencia: "2026-11-20", observacao: null, cienteEm: null, cientePorId: null },
    { id: "o2", tipoOcorrenciaDescricao: "Uso de celular", dataOcorrencia: "2026-11-18", observacao: null, cienteEm: "2026-11-19", cientePorId: "u1" },
  ],
  "/api/portal/cartoes-saida": [],
  "/api/soe/portal/meus-atendimentos": {
    atendimentos: [{ id: "a1", dataAtendimento: "2026-11-10", tipo: "individual", motivo: "Acompanhamento escolar", status: "em_andamento" }],
  },
  "/api/soe/portal/minhas-acoes": { acoes: [{ id: "ac1", titulo: "Rotina de estudos", status: "pendente" }] },
  "/api/sala-recursos/portal/plano": {
    plano: { id: "p1", objetivos: "Ampliar a leitura", estrategias: "Leitura guiada", avaliacao: "Portfólio", prazo: "12/2026", status: "ativo", ano: 2026, semestre: 2 },
  },
};

const vazio: Fixtures = {
  "/api/portal/me": { ...meCheio, matriculas: [], disciplinas: [] },
  "/api/portal/carteiras": [],
  "/api/portal/ocorrencias": [],
  "/api/portal/cartoes-saida": [],
  "/api/soe/portal/meus-atendimentos": { atendimentos: [] },
  "/api/soe/portal/minhas-acoes": { acoes: [] },
  "/api/sala-recursos/portal/plano": { plano: null },
};

const fetchMock = vi.fn();

function servir(fixtures: Fixtures) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return new Response(JSON.stringify({ ok: true }), { status: 200 });
    if (!(url in fixtures)) return new Response(JSON.stringify({ error: url }), { status: 404 });
    return new Response(JSON.stringify(fixtures[url]), { status: 200 });
  });
}

function renderPortal() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PortalEstudantePage />
    </QueryClientProvider>,
  );
}

/** O bloco está num cartão de vidro (GlassCard/GlassPanel ou ui/card na área de vidro). */
function noVidro(el: HTMLElement) {
  expect(el.closest('[data-slot="card"], .vd-glass'), el.textContent ?? "").not.toBeNull();
}

describe("Portal do Estudante — layout G", () => {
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

  it("barra de saudação com nome e números que a tela já mostra", async () => {
    servir(cheio);
    renderPortal();
    const h2 = await screen.findByRole("heading", { level: 2, name: /, Maria Souza$/ });
    noVidro(h2);
    expect(h2).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Maria Souza$/);
    expect(screen.getByText("Código: EST123")).toBeInTheDocument();
    expect(await screen.findByText("aguardando ciência")).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByText("aguardando ciência").previousElementSibling).toHaveTextContent("1"));
    expect(screen.getByText("disciplinas").previousElementSibling).toHaveTextContent("1");
  });

  it("todos os blocos aparecem juntos, cada um num cartão de vidro", async () => {
    servir(cheio);
    renderPortal();
    await screen.findByRole("heading", { level: 2 });
    for (const titulo of ["Minha enturmação", "Ocorrências", "Carteira de Estudante", "Cartão de Liberação", "SOE", "Plano AEE"]) {
      noVidro(screen.getByRole("heading", { name: titulo }));
    }
    for (const texto of [
      "Técnico em Informática", "Disciplinas cursadas", "Meus atendimentos", "Acompanhamento escolar",
      "Minhas ações", "Rotina de estudos", "Ampliar a leitura", "Leitura guiada", "Portfólio", "avisos", "cardapio",
    ]) {
      for (const el of await screen.findAllByText(texto)) noVidro(el);
    }
    noVidro(await screen.findByText("Atraso recorrente"));
    noVidro(screen.getByText("Imprimir carteira"));
    noVidro(screen.getByText("Nenhum cartão de liberação semestral ativo"));
  });

  it("estudante maior continua dando ciência", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await user.click(await screen.findByRole("button", { name: "Dar ciência" }));
    const dialogo = await screen.findByRole("alertdialog");
    await user.click(within(dialogo).getByRole("button", { name: "Confirmar ciência" }));
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/portal/ocorrencias/o1/ciencia", expect.objectContaining({ method: "POST" })),
    );
    expect(screen.getByText(/Ciente em 19\/11\/2026/)).toBeInTheDocument();
  });

  it("estudante menor só visualiza as ocorrências", async () => {
    servir({ ...cheio, "/api/portal/me": { ...meCheio, usuario: { ...meCheio.usuario, isMaior: false } } });
    renderPortal();
    noVidro(await screen.findByText("Menor — visualização apenas"));
    expect(screen.queryByRole("button", { name: "Dar ciência" })).toBeNull();
    noVidro(screen.getByText(/Você é menor de idade/));
    expect(screen.getByText("Menor de idade")).toBeInTheDocument();
  });

  it("estados vazios atuais aparecem nos cartões", async () => {
    servir(vazio);
    renderPortal();
    await screen.findByRole("heading", { level: 2 });
    for (const texto of [
      "Nenhuma enturmação ativa.",
      "Nenhuma ocorrência registrada.",
      "Nenhuma carteira emitida. A carteira é gerada automaticamente ao enturmar.",
      "Nenhum cartão de liberação semestral ativo",
      "Nenhum atendimento registrado.",
      "Nenhum Plano de AEE ativo no momento.",
    ]) {
      noVidro(await screen.findByText(texto));
    }
    expect(screen.queryByText("Disciplinas cursadas")).toBeNull();
    expect(screen.queryByText("Minhas ações")).toBeNull();
    expect(screen.getByText("aguardando ciência").previousElementSibling).toHaveTextContent("0");
  });
});
