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
let cientes: string[] = [];

function servir(fixtures: Fixtures) {
  cientes = [];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const id = url.match(/ocorrencias\/([^/]+)\/ciencia$/)?.[1];
      if (id) cientes.push(id);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (!(url in fixtures)) return new Response(JSON.stringify({ error: url }), { status: 404 });
    let dados = fixtures[url];
    // O servidor registra a ciência: na próxima leitura a ocorrência vem com cienteEm.
    if (url === "/api/portal/ocorrencias") {
      dados = (dados as { id: string; cienteEm: string | null }[]).map((o) =>
        cientes.includes(o.id) ? { ...o, cienteEm: "2026-11-24T10:00:00.000Z" } : o);
    }
    return new Response(JSON.stringify(dados), { status: 200 });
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

/** Bloco do número (StatTile) pelo rótulo. */
function tile(rotulo: string) {
  const el = screen.getByText(rotulo).closest(".vd-bloco");
  expect(el, rotulo).not.toBeNull();
  return within(el as HTMLElement);
}

async function abrirAba(user: ReturnType<typeof userEvent.setup>, nome: string) {
  await user.click(screen.getByRole("tab", { name: nome }));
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

  it("barra de saudação: h1 com nome e números que a tela já mostra", async () => {
    servir(cheio);
    renderPortal();
    const h1 = await screen.findByRole("heading", { level: 1 });
    noVidro(h1);
    expect(h1).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Maria Souza$/);
    expect(screen.getByText("Código: EST123")).toBeInTheDocument();
    await vi.waitFor(() => tile("aguardando ciência").getByText("1"));
    tile("disciplinas").getByText("1");
  });

  it("sem nome, a saudação usa \"Estudante\" como antes", async () => {
    servir({ ...cheio, "/api/portal/me": { ...meCheio, usuario: { ...meCheio.usuario, nome: null } } });
    renderPortal();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Estudante$/);
  });

  it("abas como antes: só a aba ativa fica montada", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Minha enturmação", "Ocorrências", "Carteira", "Cartão de Liberação", "SOE", "Plano AEE",
    ]);
    expect(screen.getByRole("tab", { name: "Minha enturmação" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    noVidro(screen.getByRole("heading", { name: "Minha enturmação" }));
    expect(screen.queryByText("Atraso recorrente")).toBeNull();
    expect(screen.queryByText("Imprimir carteira")).toBeNull();
    expect(screen.queryByText("Acompanhamento escolar")).toBeNull();
    expect(screen.queryByText("Ampliar a leitura")).toBeNull();

    await abrirAba(user, "Carteira");
    noVidro(await screen.findByText("Imprimir carteira"));
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Minha enturmação" })).toBeNull();
    // Comunicados & Cardápio ficam fora das abas, como antes.
    noVidro(screen.getByText("avisos"));
    noVidro(screen.getByText("cardapio"));
  });

  it("cada aba mostra seus blocos em cartões de vidro", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    for (const t of ["Técnico em Informática", "Disciplinas cursadas", "Redes I · Técnico em Informática · Matutino"]) {
      for (const el of screen.getAllByText(t)) noVidro(el);
    }
    const abas: [string, string[]][] = [
      ["Ocorrências", ["Ocorrências", "Atraso recorrente", "Uso de celular"]],
      ["Carteira", ["Carteira de Estudante", "Imprimir carteira"]],
      ["Cartão de Liberação", ["Nenhum cartão de liberação semestral ativo"]],
      ["SOE", ["Meus atendimentos", "Acompanhamento escolar", "Minhas ações", "Rotina de estudos"]],
      ["Plano AEE", ["Ampliar a leitura", "Leitura guiada", "Portfólio"]],
    ];
    for (const [aba, textos] of abas) {
      await abrirAba(user, aba);
      const painel = screen.getByRole("tabpanel");
      for (const t of textos) {
        for (const el of await within(painel).findAllByText(t)) noVidro(el);
      }
    }
  });

  it("estudante maior dá ciência: o pedido vai ao servidor e a lista e o número se atualizam", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    await vi.waitFor(() => tile("aguardando ciência").getByText("1"));
    await abrirAba(user, "Ocorrências");
    await user.click(await screen.findByRole("button", { name: "Dar ciência" }));
    const dialogo = await screen.findByRole("alertdialog");
    await user.click(within(dialogo).getByRole("button", { name: "Confirmar ciência" }));
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/portal/ocorrencias/o1/ciencia", expect.objectContaining({ method: "POST" })),
    );
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Dar ciência" })).toBeNull());
    expect(screen.getByText(/Ciente em 24\/11\/2026/)).toBeInTheDocument();
    await vi.waitFor(() => tile("aguardando ciência").getByText("0"));
  });

  it("estudante menor só visualiza as ocorrências e não vê o número de ciência", async () => {
    servir({ ...cheio, "/api/portal/me": { ...meCheio, usuario: { ...meCheio.usuario, isMaior: false } } });
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("Menor de idade")).toBeInTheDocument();
    expect(screen.queryByText("aguardando ciência")).toBeNull();
    tile("disciplinas").getByText("1");
    await abrirAba(user, "Ocorrências");
    noVidro(await screen.findByText("Menor — visualização apenas"));
    expect(screen.queryByRole("button", { name: "Dar ciência" })).toBeNull();
    noVidro(screen.getByText(/Você é menor de idade/));
  });

  it("estados vazios atuais aparecem nos cartões", async () => {
    servir(vazio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    noVidro(screen.getByText("Nenhuma enturmação ativa."));
    expect(screen.queryByText("Disciplinas cursadas")).toBeNull();
    await vi.waitFor(() => tile("aguardando ciência").getByText("0"));
    const abas: [string, string][] = [
      ["Ocorrências", "Nenhuma ocorrência registrada."],
      ["Carteira", "Nenhuma carteira emitida. A carteira é gerada automaticamente ao enturmar."],
      ["Cartão de Liberação", "Nenhum cartão de liberação semestral ativo"],
      ["SOE", "Nenhum atendimento registrado."],
      ["Plano AEE", "Nenhum Plano de AEE ativo no momento."],
    ];
    for (const [aba, texto] of abas) {
      await abrirAba(user, aba);
      noVidro(await screen.findByText(texto));
    }
    expect(screen.queryByText("Minhas ações")).toBeNull();
  });

  describe("cartão de liberação diário sem cartão ativo", () => {
    const MENSAGEM = "Nenhum cartão de liberação diário aprovado";
    // O relógio do teste é 24/11/2026 10:00; um cartão de hoje às 09:00 já passou da janela de ±5 minutos.
    const expiradoHoje = {
      id: "c1", dataSaida: "2026-11-24", horarioSaida: "09:00", motivo: "Consulta", status: "aprovado",
      aprovadoEm: null, observacaoAprovador: null, token: "tok.en", criadoEm: "2026-11-23T10:00:00.000Z",
    };

    async function abrirDiario(cartoes: unknown[]) {
      servir({ ...cheio, "/api/portal/cartoes-saida": cartoes });
      const user = userEvent.setup();
      renderPortal();
      await screen.findByRole("heading", { level: 1 });
      await abrirAba(user, "Cartão de Liberação");
      await user.click(await screen.findByRole("button", { name: "Diário" }));
      return within(screen.getByRole("tabpanel"));
    }

    it("sem nenhum cartão diário: orienta a solicitar a liberação", async () => {
      const painel = await abrirDiario([]);
      expect(await painel.findByText(MENSAGEM)).toBeInTheDocument();
    });

    it("cartão de hoje que já expirou: avisa que expirou e orienta a solicitar novo", async () => {
      const painel = await abrirDiario([expiradoHoje]);
      expect(await painel.findByText("Seu cartão expirou. Solicite novo cartão, caso necessário.")).toBeInTheDocument();
      expect(painel.queryByText(MENSAGEM)).toBeNull();
    });
  });
});
