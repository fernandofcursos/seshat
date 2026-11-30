import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Carometro from "./seshat";

const estado = vi.hoisted(() => ({
  perms: [] as string[],
  grupos: [] as unknown[],
}));

vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: { id: "u1", nome: "Prof", disciplinas: [] } }),
  useHasPermission: (p: string) => estado.perms.includes(p),
  useHasRole: () => false,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@workspace/api-client-react", () => ({
  // A página espera o escopo do servidor antes de montar os filtros.
  customFetch: async () => ({ tipo: "total", cursoIds: [] }),
  getListTurnosQueryKey: () => ["turnos"],
  getListCursosQueryKey: () => ["cursos"],
  getListTurmasQueryKey: () => ["turmas"],
  useGetCarometro: () => ({ data: estado.grupos, isLoading: false }),
  useListTurnos: () => ({ data: [] }),
  useListCursos: () => ({ data: [] }),
  useListTurmas: () => ({ data: [] }),
  useListTiposOcorrencias: () => ({ data: [] }),
}));

const est = (id: string, nome: string, registro: string) => ({
  id, nome, registro, dataNascimento: "2000-01-01", fotoUrl: null,
});
const grupo = (turmaId: string, sigla: string, estudantes: unknown[]) => ({
  turmaId, turmaSigla: sigla, turmaDescricao: "", cursoId: "c1", cursoNome: "Informática",
  turnoId: "t1", turnoNome: "Manhã", estudantes,
});
const doisGrupos = [
  grupo("g1", "1A", [est("e1", "Ana Lima", "001"), est("e2", "Bruno Dias", "002")]),
  grupo("g2", "1B", [est("e3", "Carla Souza", "003")]),
];

const fetchMock = vi.fn();

function renderPagina() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Carometro />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28));
  estado.perms = [];
  estado.grupos = doisGrupos;
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/api/calendario/semestres")) return new Response("[]", { status: 200 });
    return new Response("[]", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("Carômetro de estudantes — carrossel", () => {
  it("botão Carrossel abre com os estudantes na ordem da grade", async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole("button", { name: "Carrossel" }));
    expect(screen.getByRole("heading", { name: "Ana Lima" })).toBeInTheDocument();
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("sem ocorrencias:view: nem contagem nem 'Ver ocorrências'", async () => {
    renderPagina();
    await userEvent.click(await screen.findByRole("button", { name: "Carrossel" }));
    await screen.findByRole("heading", { name: "Ana Lima" });
    expect(screen.queryByText(/Ocorrências em|Nenhuma ocorrência/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver ocorrências" })).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/api/ocorrencias"))).toBe(false);
  });

  it("'Ver ocorrências' abre o modal do estudante atual e bloqueia o carrossel", async () => {
    estado.perms = ["ocorrencias:view"];
    const user = userEvent.setup();
    renderPagina();
    await user.click(await screen.findByRole("button", { name: "Carrossel" }));
    expect(await screen.findByText("Nenhuma ocorrência em 2026.2", { exact: false })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver ocorrências" }));
    // O carrossel é um dialog nomeado; o modal do estudante (Radix) não tem nome.
    const dialogo = await waitFor(() => {
      const d = screen.getAllByRole("dialog").find((el) => !el.hasAttribute("aria-label"));
      expect(d).toBeDefined();
      return d as HTMLElement;
    });
    expect(within(dialogo).getByText("Ana Lima")).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("1 / 3", { selector: "*" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(dialogo).not.toBeInTheDocument());
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByText("2 / 3")).toBeInTheDocument();
  });

  it("lista vazia: botão Carrossel desabilitado", async () => {
    estado.grupos = [];
    renderPagina();
    expect(await screen.findByRole("button", { name: "Carrossel" })).toBeDisabled();
  });

  it("cursos em ordem alfabética do português (acento e maiúscula), igual na grade e no carrossel", async () => {
    const curso = (cursoId: string, cursoNome: string, nome: string) => ({
      turmaId: `g-${cursoId}`, turmaSigla: cursoId.toUpperCase(), turmaDescricao: "", cursoId, cursoNome,
      turnoId: "t1", turnoNome: "Manhã", estudantes: [est(`e-${cursoId}`, nome, cursoId)],
    });
    // Ordem padrão do JS: "Redes" < "informática" < "Édificações"; em português: Édificações, informática, Redes.
    estado.grupos = [curso("r", "Redes", "Ana"), curso("e", "Édificações", "Bia"), curso("i", "informática", "Carla")];
    const user = userEvent.setup();
    renderPagina();
    await screen.findByRole("button", { name: "Carrossel" });
    const naGrade = screen.getAllByText(/^(Ana|Bia|Carla)$/).map((el) => el.textContent);
    expect(naGrade).toEqual(["Bia", "Carla", "Ana"]);
    await user.click(screen.getByRole("button", { name: "Carrossel" }));
    expect(await screen.findByRole("heading", { name: "Bia" })).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByRole("heading", { name: "Carla" })).toBeInTheDocument();
  });
});
