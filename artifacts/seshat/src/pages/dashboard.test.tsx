import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "./dashboard";

type Usuario = { id: string; nome: string | null; roles: string[] };

const auth = vi.hoisted(() => ({
  user: null as Usuario | null,
  perms: [] as string[],
  stats: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: auth.user }),
  useHasPermission: (p: string) => auth.perms.includes(p),
}));
vi.mock("@workspace/api-client-react", () => ({
  useGetStats: () => ({ data: auth.stats, isLoading: false }),
}));
vi.mock("@/components/avisos-widget", () => ({
  AvisosWidget: ({ perfil }: { perfil: string }) => <div>avisos {perfil}</div>,
}));
vi.mock("@/components/cardapio-widget", () => ({ CardapioWidget: () => <div>cardapio</div> }));

type Fixtures = Record<string, unknown>;

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** Novembro de 2026 (1º de novembro é domingo). */
const novembro = {
  ano: 2026,
  semestres: [{ semestre: 2, inicio: "2026-07-27", fim: "2026-12-18" }],
  meses: [{
    mes: 11, mesNome: "Novembro",
    dias: Array.from({ length: 30 }, (_, i) => ({
      data: `2026-11-${String(i + 1).padStart(2, "0")}`,
      diaSemana: i % 7,
      eventos: i === 19 ? [{ id: "ev1", categoria: "feriado", titulo: "Consciência Negra", cor: "#dc2626", icone: "🎉" }] : [],
    })),
  }],
};

const agenda = [
  { dia: 2, diaNome: "Terça", aulas: [{ horaInicio: "07:30:00", horaFim: "08:20:00", disciplinaNome: "Redes I", disciplinaSigla: "RED1", sala: "Lab 3" }] },
];

const resumo = [
  { tipoId: "t1", tipoDescricao: "Atraso recorrente", total: 2, semCiencia: 2, ids: ["o1", "o2"] },
  { tipoId: "t2", tipoDescricao: "Uso de celular", total: 1, semCiencia: 0, ids: ["o3"] },
];

const dashEstudante = {
  hoje: "2026-11-24", diaSemana: 2,
  ocorrencias: { resumo, totalGeral: 3 },
  agendaDisponivel: true, agenda,
};

const estA = {
  id: "e1", nome: "Ana Lima", fotoUrl: null, turmaSigla: "2A", cursoNome: "Técnico em Informática",
  agendaDisponivel: true, agenda, ocorrencias: { resumo, totalGeral: 3 },
};
const estB = {
  ...estA, id: "e2", nome: "Bruno Lima", turmaSigla: "1B", cursoNome: "Técnico em Redes",
  agendaDisponivel: false, agenda: [], ocorrencias: { resumo: [], totalGeral: 0 },
};

const adminDash = {
  kpis: { totalEscolas: 3, escolasAtivas: 2, totalUsuarios: 412, semJwt: 1, porPlano: { pro: 2, basico: 1 } },
  escolas: [
    { id: "s1", nome: "CEP Alfa", sigla: "CEPA", plano: "pro", ativo: true, signingPublicKey: null, semJwt: true, semAdmin: false },
    { id: "s2", nome: "CEP Beta", sigla: "CEPB", plano: "basico", ativo: false, signingPublicKey: "k", semJwt: false, semAdmin: false },
  ],
};

// ── Infra ─────────────────────────────────────────────────────────────────────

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
    return new Response(JSON.stringify(fixtures[url]), { status: 200 });
  });
}

function renderDashboard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <Dashboard />
      </TooltipProvider>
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

async function h1Unico() {
  const h1 = await screen.findByRole("heading", { level: 1 });
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  noVidro(h1);
  return h1;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T10:00:00"));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  try { localStorage.clear(); } catch { /* sem storage */ }
  auth.user = null;
  auth.perms = [];
  auth.stats = undefined;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ── Super-admin ───────────────────────────────────────────────────────────────

describe("Painel geral — super-admin, layout G", () => {
  beforeEach(() => {
    auth.user = { id: "u0", nome: "Root", roles: ["super_admin"] };
    auth.perms = ["admin-escolas:manage"];
  });

  it("título, números da plataforma, alertas e escolas em vidro; lista vazia como antes", async () => {
    servir({ "/api/admin/dashboard": adminDash });
    renderDashboard();
    expect(await h1Unico()).toHaveTextContent(/^Plataforma$/);
    noVidro(screen.getByText("Visão geral do ambiente SaaS."));
    tile("Escolas ativas").getByText("2");
    tile("Usuários total").getByText("412");
    tile("Sem chave JWT").getByText("1");
    tile("Por plano").getByText("2 pro · 1 basico");
    noVidro(screen.getByText(/1 escola precisam de atenção/));
    noVidro(screen.getByRole("heading", { name: "Escolas" }));
    for (const t of ["CEP Alfa", "CEP Beta", "Pro", "Básico", "Inativa", "Sem JWT", "JWT OK", "Admin OK"]) {
      for (const el of screen.getAllByText(t)) noVidro(el);
    }
    // Escola inativa: sem opacidade (deixava o texto abaixo de 4.5:1); o chip "Inativa" marca o estado.
    expect(screen.getByText("CEP Beta").closest(".vd-bloco")).not.toHaveClass("opacity-60");

    servir({ "/api/admin/dashboard": { kpis: { ...adminDash.kpis, semJwt: 0, porPlano: {} }, escolas: [] } });
    renderDashboard();
    noVidro(await screen.findByText("Nenhuma escola cadastrada."));
  });
});

// ── Admin ─────────────────────────────────────────────────────────────────────

describe("Painel geral — admin, layout G", () => {
  beforeEach(() => {
    auth.user = { id: "u1", nome: "Admin", roles: ["admin"] };
    auth.perms = ["usuarios:manage"];
    auth.stats = {
      totalEstudantes: 40, totalCursos: 3, totalTurmas: 8, totalTurnos: 2, comFoto: 30, semFoto: 10,
      porPapel: { professores: 55, supervisores: 2, coordenadores: 6, equipeGestora: 4, secretaria: 3, administrativo: 9 },
    };
  });

  it("título, números, cobertura, calendário, avisos e cardápio em vidro; estados vazios", async () => {
    servir({ "/api/hoje": { hoje: "2026-11-24" }, "/api/calendario?ano=2026": novembro });
    renderDashboard();
    expect(await h1Unico()).toHaveTextContent(/^Painel$/);
    noVidro(screen.getByText("Visão geral do sistema de registros."));
    tile("Estudantes").getByText("40");
    tile("Cursos").getByText("3");
    tile("Turmas").getByText("8");
    tile("Turnos").getByText("2");
    tile("Com Foto").getByText("30");
    for (const [rotulo, valor] of [
      ["Professores", "55"], ["Supervisores", "2"], ["Coordenadores", "6"],
      ["Equipe gestora", "4"], ["Secretaria", "3"], ["Administrativo", "9"],
    ]) tile(rotulo).getByText(valor);
    noVidro(screen.getByText("Consentimento de Dados · LGPD"));
    noVidro(screen.getByText("Cobertura Fotográfica"));
    noVidro(screen.getByText("75% concluído"));
    noVidro(screen.getByText("Faltam fotos de 10 estudantes no sistema."));
    noVidro(await screen.findByText(/Novembro 2026/));
    noVidro(screen.getByText("Ver completo"));
    noVidro(screen.getByText("avisos todos"));
    noVidro(screen.getByText("cardapio"));
    // O painel do admin nunca teve o rótulo "Comunicados & Cardápio".
    expect(screen.queryByText("Comunicados & Cardápio")).toBeNull();

    auth.stats = { totalEstudantes: 0, totalCursos: 0, totalTurmas: 0, totalTurnos: 0, comFoto: 0, semFoto: 0 };
    servir({ "/api/hoje": { hoje: "2026-11-24" }, "/api/calendario?ano=2026": { ano: 2026, semestres: [], meses: [] } });
    const { container } = renderDashboard();
    const tela = within(container);
    noVidro(await tela.findByText("Calendário não configurado para 2026."));
    noVidro(tela.getByText("Todos os estudantes possuem foto."));
  });
});

describe("Painel geral — admin, contagem por papel", () => {
  beforeEach(() => {
    auth.user = { id: "u1", nome: "Admin", roles: ["admin"] };
    auth.perms = ["usuarios:manage"];
  });

  it("sem porPapel na resposta, os seis papéis mostram 0", async () => {
    auth.stats = { totalEstudantes: 5, totalCursos: 1, totalTurmas: 1, totalTurnos: 1, comFoto: 5, semFoto: 0 };
    servir({ "/api/hoje": { hoje: "2026-11-24" }, "/api/calendario?ano=2026": { ano: 2026, semestres: [], meses: [] } });
    renderDashboard();
    await h1Unico();
    for (const rotulo of ["Professores", "Supervisores", "Coordenadores", "Equipe gestora", "Secretaria", "Administrativo"]) {
      tile(rotulo).getByText("0");
    }
  });
});

// ── Estudante ─────────────────────────────────────────────────────────────────

describe("Painel geral — estudante, layout G", () => {
  beforeEach(() => {
    auth.user = { id: "u2", nome: "Maria Souza", roles: ["estudante"] };
  });

  it("saudação, horários, ocorrências com ciência, calendário, comunicados e atalho em vidro; vazios", async () => {
    servir({ "/api/portal/dashboard": dashEstudante, "/api/calendario?ano=2026": novembro });
    const user = userEvent.setup();
    renderDashboard();
    const h1 = await h1Unico();
    expect(h1).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Maria Souza$/);
    expect(h1).toHaveClass("capitalize");
    noVidro(screen.getByText(/terça-feira, 24 de novembro de 2026/i));
    tile("pendentes").getByText("2");
    noVidro(screen.getByText("Quadro de Horários"));
    noVidro(screen.getByText("RED1"));
    noVidro(screen.getByText("Ocorrências"));
    noVidro(screen.getByText("2 pendentes"));
    for (const t of ["Atraso recorrente", "Uso de celular"]) noVidro(screen.getByText(t));
    noVidro(screen.getByText("Comunicados & Cardápio"));
    noVidro(screen.getByText("avisos estudantes"));
    noVidro(screen.getByText("cardapio"));
    noVidro(await screen.findByText(/Novembro 2026/));
    const atalho = screen.getByText(/Meu Perfil — carteira, cartão de liberação e mais/);
    noVidro(atalho);
    expect(atalho.closest("a")).toHaveAttribute("href", "/portal");

    // "Dar ciência" continua para o estudante.
    await user.click(screen.getByRole("button", { name: "Ciência (2)" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/confirmar ciência em 2 ocorrências/)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Confirmar ciência" }));
    await vi.waitFor(() => expect(cientes).toEqual(["o1", "o2"]));
    expect(fetchMock).toHaveBeenCalledWith("/api/portal/ocorrencias/o1/ciencia", expect.objectContaining({ method: "POST" }));
  });

  it("sem nome usa \"Estudante\"; estados vazios atuais aparecem nos cartões", async () => {
    auth.user = { id: "u2", nome: null, roles: ["estudante"] };
    servir({
      "/api/portal/dashboard": { ...dashEstudante, agendaDisponivel: false, agenda: [], ocorrencias: { resumo: [], totalGeral: 0 } },
      "/api/calendario?ano=2026": { ano: 2026, semestres: [], meses: [] },
    });
    renderDashboard();
    expect(await h1Unico()).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Estudante$/);
    // Sem pendências, o número não aparece (antes só havia o selo quando > 0).
    expect(screen.queryByText("pendentes")).toBeNull();
    expect(screen.queryByText("pendente")).toBeNull();
    noVidro(screen.getByText("Quadro de horários não disponível ainda."));
    noVidro(screen.getByText("Em breve"));
    noVidro(screen.getByText("Nenhuma ocorrência registrada"));
    expect(screen.queryByText(/^\d+ pendentes?$/)).toBeNull();
    noVidro(await screen.findByText("Calendário não configurado para 2026."));
  });
});

// ── Responsável ───────────────────────────────────────────────────────────────

describe("Painel geral — responsável, layout G", () => {
  beforeEach(() => {
    auth.user = { id: "u3", nome: "Carla Lima", roles: ["pai_responsavel"] };
  });

  it("saudação, seletor de filhos, cartão do filho com abas e ciência, comunicados e calendário em vidro", async () => {
    servir({
      "/api/portal-responsavel/dashboard": { hoje: "2026-11-24", diaSemana: 2, estudantes: [estA, estB] },
      "/api/calendario?ano=2026": novembro,
    });
    const user = userEvent.setup();
    renderDashboard();
    expect(await h1Unico()).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Carla Lima$/);
    tile("filhos vinculados").getByText("2");
    // Seletor (mais de um filho) e cartão do selecionado.
    const ana = screen.getByRole("button", { name: /^Ana/ });
    expect(ana).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Bruno/ })).toHaveAttribute("aria-pressed", "false");
    noVidro(screen.getByText("Ana Lima"));
    noVidro(screen.getByText("2A · Técnico em Informática"));
    noVidro(screen.getByText("RED1"));
    noVidro(screen.getByText("Comunicados & Cardápio"));
    noVidro(screen.getByText("avisos responsaveis"));
    noVidro(screen.getByText("cardapio"));
    noVidro(await screen.findByText(/Novembro 2026/));

    await user.click(screen.getByRole("button", { name: /Ocorrências/ }));
    noVidro(screen.getByText("Atraso recorrente"));
    await user.click(screen.getByRole("button", { name: "Ciência (2)" }));
    const dialogo = await screen.findByRole("dialog");
    await user.click(within(dialogo).getByRole("button", { name: "Confirmar ciência" }));
    await vi.waitFor(() => expect(cientes).toEqual(["o1", "o2"]));
    expect(fetchMock).toHaveBeenCalledWith("/api/portal-responsavel/ocorrencias/o1/ciencia", expect.objectContaining({ method: "POST" }));

    // Outro filho: estados vazios atuais.
    await user.click(screen.getByRole("button", { name: /^Bruno/ }));
    noVidro(screen.getByText("Bruno Lima"));
    noVidro(screen.getByText("Quadro de horários não disponível ainda."));
    await user.click(screen.getByRole("button", { name: /Ocorrências/ }));
    noVidro(screen.getByText("Nenhuma ocorrência registrada"));
  });

  it("sem filhos: aviso atual em vidro, sem número, comunicados ou calendário; sem nome usa \"Responsável\"", async () => {
    auth.user = { id: "u3", nome: null, roles: ["pai_responsavel"] };
    servir({ "/api/portal-responsavel/dashboard": { hoje: "2026-11-24", diaSemana: 2, estudantes: [] } });
    renderDashboard();
    expect(await h1Unico()).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Responsável$/);
    noVidro(screen.getByText("Nenhum estudante vinculado"));
    noVidro(screen.getByText("Entre em contato com a coordenação para registrar o vínculo."));
    expect(screen.queryByText(/filhos? vinculados?$/)).toBeNull();
    expect(screen.queryByText("Comunicados & Cardápio")).toBeNull();
    expect(screen.queryByText("cardapio")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/calendario"), expect.anything());
  });
});

// ── Redirecionamentos de perfil (inalterados) ─────────────────────────────────

describe("Painel geral — perfis de portal continuam redirecionados", () => {
  it.each([
    ["professor", "/portal-professor"],
    ["coordenador", "/portal-coordenador"],
    ["equipe_gestora", "/portal-gestora"],
    ["secretaria", "/portal-secretaria"],
  ])("%s vai para %s, sem painel", (papel, destino) => {
    window.history.replaceState(null, "", "/");
    auth.user = { id: "u4", nome: "Fulano", roles: [papel] };
    const { container } = renderDashboard();
    expect(window.location.pathname).toBe(destino);
    expect(container).toBeEmptyDOMElement();
  });
});
