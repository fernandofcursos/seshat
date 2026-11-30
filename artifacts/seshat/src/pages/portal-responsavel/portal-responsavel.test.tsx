import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PortalResponsavelPage from "./index";

vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn() } }));
vi.mock("@/components/avisos-widget", () => ({ AvisosWidget: () => <div>avisos</div> }));
vi.mock("@/components/cardapio-widget", () => ({ CardapioWidget: () => <div>cardapio</div> }));

type Fixtures = Record<string, unknown>;

const estA = {
  id: "e1", nome: "Ana Lima", registro: "R001", fotoUrl: null,
  turmaId: "t1", turmaSigla: "2A", turmaDescricao: "2º A",
  cursoNome: "Técnico em Informática", moduloMenor: false,
  turnos: [{ id: "tn1", nome: "Matutino" }],
};
const estB = { ...estA, id: "e2", nome: "Bruno Lima", registro: "R002", turmaSigla: "1B", cursoNome: "Técnico em Redes" };

const meCheio = { usuario: { id: "u1", nome: "Carla Lima", fotoUrl: null }, estudantes: [estA, estB] };

const cheio: Fixtures = {
  "/api/portal-responsavel/me": meCheio,
  "/api/portal-responsavel/carteiras/e1": [
    { id: "k1", tipo: "carteira", ano: 2026, semestre: 2, horarioSaida: null, status: "ativa", token: "abc.def" },
  ],
  "/api/portal-responsavel/ocorrencias/e1": [
    { id: "o1", tipoOcorrenciaDescricao: "Atraso recorrente", dataOcorrencia: "2026-11-20", observacao: null, cienteEm: null, cientePorId: null },
    { id: "o2", tipoOcorrenciaDescricao: "Uso de celular", dataOcorrencia: "2026-11-18", observacao: null, cienteEm: "2026-11-19", cientePorId: "u1" },
  ],
  "/api/portal-responsavel/cartoes-saida/e1": [],
  "/api/portal-responsavel/atestados/e1": [
    { id: "at1", dataInicio: "2026-11-10", dataFim: "2026-11-12", nomeArquivo: "atestado.pdf", mimeType: "application/pdf", tamanhoBytes: 2048, criadoEm: "2026-11-10" },
  ],
};

const vazio: Fixtures = {
  "/api/portal-responsavel/me": { ...meCheio, estudantes: [estA] },
  "/api/portal-responsavel/carteiras/e1": [],
  "/api/portal-responsavel/ocorrencias/e1": [],
  "/api/portal-responsavel/cartoes-saida/e1": [],
  "/api/portal-responsavel/atestados/e1": [],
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
    if (url.startsWith("/api/portal-responsavel/ocorrencias/")) {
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
      <PortalResponsavelPage />
    </QueryClientProvider>,
  );
}

/** O bloco está num cartão de vidro (GlassCard/GlassPanel ou ui/card na área de vidro). */
function noVidro(el: HTMLElement) {
  expect(el.closest('[data-slot="card"], .vd-glass'), el.textContent ?? "").not.toBeNull();
}

function chamou(trecho: string) {
  return fetchMock.mock.calls.some(([url]) => String(url).includes(trecho));
}

async function abrirAba(user: ReturnType<typeof userEvent.setup>, nome: string) {
  await user.click(screen.getByRole("tab", { name: nome }));
}

describe("Portal do Responsável — layout G", () => {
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

  it("barra de saudação: h1 com o nome e o número de estudantes vinculados", async () => {
    servir(cheio);
    renderPortal();
    const h1 = await screen.findByRole("heading", { level: 1 });
    noVidro(h1);
    expect(h1).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Carla Lima$/);
    const tile = screen.getByText("estudantes vinculados").closest(".vd-bloco") as HTMLElement;
    expect(tile).not.toBeNull();
    within(tile).getByText("2");
    noVidro(tile);
  });

  it("sem nome, a saudação usa \"Responsável\" como antes", async () => {
    servir({ ...cheio, "/api/portal-responsavel/me": { ...meCheio, usuario: { ...meCheio.usuario, nome: null } } });
    renderPortal();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Responsável$/);
  });

  it("um bloco por filho: o primeiro abre sozinho, com as abas de antes", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    const gatilhoA = await screen.findByRole("button", { name: /Ana Lima/ });
    const gatilhoB = screen.getByRole("button", { name: /Bruno Lima/ });
    noVidro(gatilhoA);
    noVidro(gatilhoB);
    await vi.waitFor(() => expect(gatilhoA).toHaveAttribute("aria-expanded", "true"));
    expect(gatilhoB).toHaveAttribute("aria-expanded", "false");

    // Só o primeiro filho está aberto: um conjunto de abas, só a aba "Dados" montada.
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Dados", "Ocorrências", "Cartão de Liberação", "Atestados",
    ]);
    expect(screen.getByRole("tab", { name: "Dados" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(chamou("/ocorrencias/")).toBe(false);
    expect(chamou("/atestados/")).toBe(false);
    expect(chamou("/e2")).toBe(false);

    // Abrir o segundo filho mostra as abas dele também.
    await user.click(gatilhoB);
    await vi.waitFor(() => expect(screen.getAllByRole("tablist")).toHaveLength(2));

    noVidro(screen.getByText("avisos"));
    noVidro(screen.getByText("cardapio"));
  });

  it("cada aba mostra seus blocos em cartões de vidro", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    await vi.waitFor(() => expect(screen.getAllByRole("tabpanel")).toHaveLength(1));
    const abas: [string, string[]][] = [
      ["Dados", ["R001", "Carteira de Estudante", "Imprimir carteira"]],
      ["Ocorrências", ["Atraso recorrente", "Uso de celular"]],
      ["Cartão de Liberação", ["Nenhum cartão de liberação semestral ativo"]],
      ["Atestados", ["atestado.pdf", "Enviar atestado"]],
    ];
    for (const [aba, textos] of abas) {
      await abrirAba(user, aba);
      const painel = screen.getByRole("tabpanel");
      for (const t of textos) {
        for (const el of await within(painel).findAllByText(t)) noVidro(el);
      }
    }
  });

  it("o responsável dá ciência: o pedido vai ao servidor e a lista se atualiza", async () => {
    servir(cheio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    await vi.waitFor(() => expect(screen.getAllByRole("tabpanel")).toHaveLength(1));
    await abrirAba(user, "Ocorrências");
    await user.click(await screen.findByRole("button", { name: "Dar ciência" }));
    const dialogo = await screen.findByRole("alertdialog");
    await user.click(within(dialogo).getByRole("button", { name: "Confirmar ciência" }));
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/portal-responsavel/ocorrencias/o1/ciencia", expect.objectContaining({ method: "POST" })),
    );
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Dar ciência" })).toBeNull());
    expect(screen.getByText(/Ciente em 24\/11\/2026/)).toBeInTheDocument();
  });

  it("sem filhos vinculados: o estado vazio de antes, sem número", async () => {
    servir({ ...cheio, "/api/portal-responsavel/me": { ...meCheio, estudantes: [] } });
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    for (const el of screen.getAllByText("Nenhum estudante vinculado")) noVidro(el);
    noVidro(screen.getByText(/Solicite ao coordenador que vincule sua conta/));
    expect(screen.queryByText(/^estudantes? vinculados?$/)).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("estados vazios atuais aparecem nos cartões", async () => {
    servir(vazio);
    const user = userEvent.setup();
    renderPortal();
    await screen.findByRole("heading", { level: 1 });
    within(screen.getByText("estudante vinculado").closest(".vd-bloco") as HTMLElement).getByText("1");
    await vi.waitFor(() => expect(screen.getAllByRole("tabpanel")).toHaveLength(1));
    noVidro(await screen.findByText("Nenhuma carteira emitida. A carteira é gerada automaticamente ao enturmar."));
    const abas: [string, string][] = [
      ["Ocorrências", "Nenhuma ocorrência registrada."],
      ["Cartão de Liberação", "Nenhum cartão de liberação semestral ativo"],
      ["Atestados", "Nenhum atestado enviado."],
    ];
    for (const [aba, texto] of abas) {
      await abrirAba(user, aba);
      noVidro(await screen.findByText(texto));
    }
  });

  describe("cartão de liberação diário sem cartão ativo", () => {
    const MENSAGEM = "Nenhum cartão de liberação diário aprovado";
    // O relógio do teste é 24/11/2026 10:00; um cartão de hoje às 09:00 já passou da janela de ±5 minutos.
    const expiradoHoje = {
      id: "c1", dataSaida: "2026-11-24", horarioSaida: "09:00", motivo: "Consulta", status: "aprovado",
      aprovadoEm: null, observacaoAprovador: null, token: "tok.en", criadoEm: "2026-11-23T10:00:00.000Z",
    };

    async function abrirDiario(cartoes: unknown[]) {
      servir({ ...cheio, "/api/portal-responsavel/cartoes-saida/e1": cartoes });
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
