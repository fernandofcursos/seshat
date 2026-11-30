import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Params = { busca?: string; pagina?: number; porPagina?: number; emailPendente?: boolean };
type Resposta = { itens: unknown[]; total: number; pagina: number; porPagina: number };

const estado = vi.hoisted(() => ({
  chamadas: [] as Params[],
  resetar: { ok: true, senhaGerada: "Abc12345", semEmail: false } as { ok: boolean; senhaGerada: string; semEmail: boolean },
  responder: (_p: Params): { data?: Resposta; isLoading: boolean; isError: boolean; isPlaceholderData?: boolean } => ({ isLoading: true, isError: false }),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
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
    useUploadFotoUsuario: mutacao, useSetUsuarioRoles: mutacao, useResetarSenhaUsuario: () => ({
      mutate: (_v: unknown, o: { onSuccess: (d: unknown) => void }) => o.onSuccess(estado.resetar),
      isPending: false,
    }),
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

describe("UsuariosPage — e-mail pendente", () => {
  const pendente = {
    id: "p1", nome: "Servidor Pendente", email: "", emailPendente: true, codigoAcesso: "CP1", dataNascimento: null,
    primeiroAcesso: true, fotoUrl: null, roles: [], disciplinas: [], cursosCoordenados: [], criadoEm: "2026-01-01",
  };
  const normal = { ...pendente, id: "n1", nome: "Servidor Normal", email: "normal@ex.com", emailPendente: false, codigoAcesso: "CN1" };
  const lista = (p: Params) => ({
    data: { itens: p.emailPendente ? [pendente] : [pendente, normal], total: p.emailPendente ? 1 : 2, pagina: p.pagina ?? 1, porPagina: 20 },
    isLoading: false, isError: false,
  });

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    estado.chamadas = [];
    estado.responder = lista;
    estado.resetar = { ok: true, senhaGerada: "Abc12345", semEmail: false };
  });

  afterEach(() => vi.unstubAllGlobals());

  it("mostra a etiqueta 'E-mail pendente' só no usuário pendente, sem endereço", () => {
    renderPagina();
    const linhas = screen.getByTestId("lista-usuarios").children;
    expect(within(linhas[0] as HTMLElement).getByText("E-mail pendente")).toBeInTheDocument();
    expect(within(linhas[1] as HTMLElement).queryByText("E-mail pendente")).toBeNull();
    expect(within(linhas[1] as HTMLElement).getByText("normal@ex.com")).toBeInTheDocument();
  });

  it("o interruptor 'Só e-mail pendente' manda emailPendente=true e volta à página 1", () => {
    estado.responder = (p) => ({ ...lista(p), data: { ...lista(p).data, total: 100 } });
    renderPagina();
    expect(ultima().emailPendente).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(ultima()).toMatchObject({ pagina: 2 });
    fireEvent.click(screen.getByRole("switch", { name: "Só e-mail pendente" }));
    expect(ultima()).toMatchObject({ pagina: 1, emailPendente: "true" });
    fireEvent.click(screen.getByRole("switch", { name: "Só e-mail pendente" }));
    expect(ultima().emailPendente).toBeUndefined();
  });

  it("filtro ligado sem resultados mostra mensagem própria", () => {
    estado.responder = () => ({ data: { itens: [], total: 0, pagina: 1, porPagina: 20 }, isLoading: false, isError: false });
    renderPagina();
    fireEvent.click(screen.getByRole("switch", { name: "Só e-mail pendente" }));
    expect(screen.getByText("Nenhum usuário com e-mail pendente.")).toBeInTheDocument();
  });

  it("edição de pendente: campo de e-mail vazio com a ajuda", () => {
    renderPagina();
    const linha = screen.getByTestId("lista-usuarios").children[0] as HTMLElement;
    fireEvent.click(within(linha).getByTitle("Editar"));
    expect(screen.getByLabelText(/^E-mail/)).toHaveValue("");
    expect(screen.getByText("E-mail pendente — informe o e-mail real")).toBeInTheDocument();
  });

  it("reset de usuário sem e-mail mostra a instrução de entrega pessoal", () => {
    estado.resetar = { ok: true, senhaGerada: "Abc12345", semEmail: true };
    renderPagina();
    const linha = screen.getByTestId("lista-usuarios").children[0] as HTMLElement;
    fireEvent.click(within(linha).getByTitle("Editar"));
    fireEvent.click(screen.getByRole("button", { name: "Resetar Senha" }));
    expect(screen.getByText("Abc12345")).toBeInTheDocument();
    expect(screen.getByText("Usuário sem e-mail: entregue o código de acesso e esta senha pessoalmente.")).toBeInTheDocument();
  });

  it("reset com e-mail mantém o texto de envio por e-mail", () => {
    renderPagina();
    const linha = screen.getByTestId("lista-usuarios").children[1] as HTMLElement;
    fireEvent.click(within(linha).getByTitle("Editar"));
    expect(screen.getByText(/envia por e-mail ao usuário/)).toBeInTheDocument();
    expect(screen.queryByText(/entregue o código de acesso/)).toBeNull();
  });
});

describe("UsuariosPage — copiar código de acesso", () => {
  const usuario = {
    id: "n1", nome: "Servidor Normal", email: "normal@ex.com", emailPendente: false, codigoAcesso: "CN1", dataNascimento: null,
    primeiroAcesso: true, fotoUrl: null, roles: [], disciplinas: [], cursosCoordenados: [], criadoEm: "2026-01-01",
  };
  const definirClipboard = (valor: unknown) =>
    Object.defineProperty(navigator, "clipboard", { value: valor, configurable: true });

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    toast.mockClear();
    estado.chamadas = [];
    estado.responder = () => ({ data: { itens: [usuario], total: 1, pagina: 1, porPagina: 20 }, isLoading: false, isError: false });
  });
  afterEach(() => { vi.unstubAllGlobals(); definirClipboard(undefined); });

  it("copiou: copia o código e avisa 'Código copiado!'", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    definirClipboard({ writeText });
    renderPagina();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "CN1" })); });
    expect(writeText).toHaveBeenCalledWith("CN1");
    expect(toast).toHaveBeenCalledWith({ title: "Código copiado!" });
  });

  it("não conseguiu copiar (sem área de transferência): não diz 'copiado' e orienta copiar à mão", async () => {
    definirClipboard(undefined);
    renderPagina();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "CN1" })); });
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalledWith({ title: "Código copiado!" });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("permissão negada (writeText rejeita): também avisa a falha", async () => {
    definirClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException("negado", "NotAllowedError")) });
    renderPagina();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "CN1" })); });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });
});
