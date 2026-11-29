import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Params = { busca?: string; pagina?: number; porPagina?: number };
type Resposta = { itens: unknown[]; total: number; pagina: number; porPagina: number };

const estado = vi.hoisted(() => ({
  chamadas: [] as Params[],
  responder: (_p: Params): { data?: Resposta; isLoading: boolean; isError: boolean; isPlaceholderData?: boolean } => ({ isLoading: true, isError: false }),
}));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/camera-capture", () => ({ CameraCapture: () => null }));
vi.mock("@workspace/api-client-react", () => {
  const mutacao = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false });
  return {
    useListUsuarios: (params: Params) => {
      estado.chamadas.push(params);
      return { isPlaceholderData: false, ...estado.responder(params) };
    },
    getListUsuariosQueryKey: (params?: Params) => ["/api/usuarios", ...(params ? [params] : [])],
    useListRolesDisponiveis: () => ({ data: [] }),
    useListRoles: () => ({ data: [] }),
    useListDisciplinas: () => ({ data: [] }),
    useGetMe: () => ({ data: { id: "eu" } }),
    useCreateUsuario: mutacao, useUpdateUsuario: mutacao, useDeleteUsuario: mutacao,
    useUploadFotoUsuario: mutacao, useSetUsuarioRoles: mutacao, useResetarSenhaUsuario: mutacao,
  };
});

import UsuariosPage from "./index";

const TOTAL = 1100;
const NOMES = Array.from({ length: TOTAL }, (_, i) => `Usuário ${String(i + 1).padStart(4, "0")}`);

function servidorFalso(p: Params) {
  const pagina = p.pagina ?? 1;
  const porPagina = p.porPagina ?? 20;
  const filtrados = p.busca ? NOMES.filter((n) => n.toLowerCase().includes(p.busca!.toLowerCase())) : NOMES;
  const itens = filtrados.slice((pagina - 1) * porPagina, pagina * porPagina).map((nome, i) => ({
    id: `id-${pagina}-${i}`, nome, email: `${i}@ex.com`, codigoAcesso: `C${i}`, dataNascimento: null,
    primeiroAcesso: false, fotoUrl: null, roles: [], disciplinas: [], cursosCoordenados: [], criadoEm: "2026-01-01",
  }));
  return { data: { itens, total: filtrados.length, pagina, porPagina }, isLoading: false, isError: false };
}

const ultima = () => estado.chamadas[estado.chamadas.length - 1];

function renderPagina() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = () => <QueryClientProvider client={qc}><UsuariosPage /></QueryClientProvider>;
  const r = render(ui());
  return { ...r, rerenderPagina: () => r.rerender(ui()) };
}

describe("UsuariosPage — busca e paginação", () => {
  beforeEach(() => {
    estado.chamadas = [];
    estado.responder = servidorFalso;
  });
  afterEach(() => vi.useRealTimers());

  it("pede a página 1 com 20 por página e mostra o texto 'Mostrando…' formatado em pt-BR", () => {
    renderPagina();
    expect(ultima()).toMatchObject({ pagina: 1, porPagina: 20 });
    expect(ultima().busca).toBeUndefined();
    expect(screen.getByText("Mostrando 1–20 de 1.100")).toBeInTheDocument();
    expect(screen.getAllByText(/^Usuário \d{4}$/)).toHaveLength(20);
  });

  it("digitar no campo de busca filtra após 300 ms e volta para a página 1", () => {
    vi.useFakeTimers();
    renderPagina();
    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(ultima()).toMatchObject({ pagina: 2 });

    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "  0042 " } });
    act(() => { vi.advanceTimersByTime(299); });
    expect(ultima().busca).toBeUndefined();
    act(() => { vi.advanceTimersByTime(1); });
    expect(ultima()).toMatchObject({ busca: "0042", pagina: 1 });
    expect(screen.getByText("Usuário 0042")).toBeInTheDocument();
  });

  it("trocar de página manda `pagina` e marca a atual com aria-current", () => {
    renderPagina();
    const nav = screen.getByRole("navigation", { name: "Paginação" });
    expect(within(nav).getByRole("button", { name: "Página 1" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("button", { name: "Página anterior" })).toBeDisabled();

    fireEvent.click(within(nav).getByRole("button", { name: "Página 55" }));
    expect(ultima()).toMatchObject({ pagina: 55 });
    expect(screen.getByText("Mostrando 1.081–1.100 de 1.100")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Página 55" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("button", { name: "Próxima página" })).toBeDisabled();

    fireEvent.click(within(nav).getByRole("button", { name: "Página anterior" }));
    expect(ultima()).toMatchObject({ pagina: 54 });
    expect(screen.getByText("Mostrando 1.061–1.080 de 1.100")).toBeInTheDocument();
  });

  it("paginação some quando cabe tudo em uma página", () => {
    estado.responder = (p) => ({ ...servidorFalso({ ...p, busca: "Usuário 000" }) }); // 9 usuários
    renderPagina();
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
    expect(screen.queryByText(/^Mostrando/)).toBeNull();
  });

  it("sem usuários e sem busca → mensagem atual com botão de criar", () => {
    estado.responder = (p) => ({ data: { itens: [], total: 0, pagina: p.pagina ?? 1, porPagina: 20 }, isLoading: false, isError: false });
    renderPagina();
    expect(screen.getByText("Nenhum usuário cadastrado.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Criar primeiro usuário/ })).toBeInTheDocument();
  });

  it("sem resultados para a busca → mensagem com o termo e sem botão de criar", () => {
    vi.useFakeTimers();
    renderPagina();
    fireEvent.change(screen.getByLabelText("Buscar por nome"), { target: { value: "zzz" } });
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.getByText("Nenhum usuário encontrado para “zzz”.")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum usuário cadastrado.")).toBeNull();
    expect(screen.queryByRole("button", { name: /Criar primeiro usuário/ })).toBeNull();
  });

  it("página atual vazia depois de excluir volta para a última página existente", () => {
    const { rerenderPagina } = renderPagina();
    fireEvent.click(screen.getByRole("button", { name: "Página 55" }));
    expect(ultima()).toMatchObject({ pagina: 55 });
    // simula a exclusão do último item: o servidor passa a ter 1080 usuários
    estado.responder = (p) => {
      const r = servidorFalso(p);
      const total = 1080;
      const itens = (p.pagina ?? 1) > 54 ? [] : r.data.itens;
      return { ...r, data: { ...r.data, total, itens } };
    };
    rerenderPagina();
    expect(ultima()).toMatchObject({ pagina: 54 });
  });

  it("página atual tem estilo preenchido (primário), não só contorno", () => {
    renderPagina();
    const atual = screen.getByRole("button", { name: "Página 1" });
    expect(atual).toHaveClass("bg-primary", "text-primary-foreground");
    expect(screen.getByRole("button", { name: "Página 2" })).not.toHaveClass("bg-primary");
  });

  it("reticências têm texto para leitor de tela", () => {
    renderPagina();
    const nav = screen.getByRole("navigation", { name: "Paginação" });
    expect(within(nav).getByText("Mais páginas")).toHaveClass("sr-only");
  });

  it("enquanto a nova página carrega (dados anteriores), a lista fica aria-busy e mostra 'Carregando…'", () => {
    estado.responder = (p) => ({ ...servidorFalso(p), isPlaceholderData: true });
    const { rerenderPagina } = renderPagina();
    expect(screen.getByTestId("lista-usuarios")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    estado.responder = servidorFalso;
    rerenderPagina();
    expect(screen.getByTestId("lista-usuarios")).toHaveAttribute("aria-busy", "false");
    expect(screen.queryByText("Carregando…")).toBeNull();
  });

  it("carregando não mostra lista nem paginação; erro mostra a mensagem atual", () => {
    estado.responder = () => ({ isLoading: true, isError: false });
    const { rerenderPagina } = renderPagina();
    expect(screen.queryByText(/^Usuário \d{4}$/)).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
    estado.responder = () => ({ isLoading: false, isError: true });
    rerenderPagina();
    expect(screen.getByText("Erro ao carregar usuários.")).toBeInTheDocument();
  });
});
