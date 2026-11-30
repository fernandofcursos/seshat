/**
 * Carômetro: o front segue o escopo decidido pelo servidor (/api/carometro/escopo).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  escopo: { tipo: "total", cursoIds: [] as string[] } as { tipo: string; cursoIds: string[] } | { bloqueado: true },
  grupos: [] as unknown[],
  customFetch: vi.fn(),
  useGetCarometro: vi.fn(),
  useListTurnos: vi.fn(),
  useListCursos: vi.fn(),
  useListTurmas: vi.fn(),
}));

vi.mock("@/contexts/auth", () => ({
  useAuth: () => ({ user: { id: "u1", nome: "U", disciplinas: [] } }),
  useHasPermission: () => false,
  useHasRole: () => false,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("wouter", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  Redirect: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div>,
}));
vi.mock("@workspace/api-client-react", () => ({
  customFetch: h.customFetch,
  useGetCarometro: h.useGetCarometro,
  useListTurnos: h.useListTurnos,
  useListCursos: h.useListCursos,
  useListTurmas: h.useListTurmas,
  useListTiposOcorrencias: () => ({ data: [] }),
  getListTurnosQueryKey: () => ["turnos"],
  getListCursosQueryKey: () => ["cursos"],
  getListTurmasQueryKey: (p?: unknown) => ["turmas", p],
}));

import Carometro from "./seshat";

const est = (id: string, nome: string) => ({ id, nome, registro: id, dataNascimento: null, fotoUrl: null });
const grupo = (turmaId: string, sigla: string, cursoId: string, cursoNome: string, turnoId: string, turnoNome: string, e: unknown[]) => ({
  turmaId, turmaSigla: sigla, turmaDescricao: "", cursoId, cursoNome, turnoId, turnoNome, estudantes: e,
});

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Carometro />
    </QueryClientProvider>,
  );
}
const ultimosParams = () => h.useGetCarometro.mock.calls.at(-1)?.[0];

// O Radix Select precisa destas APIs de ponteiro, que o jsdom não implementa.
beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  h.grupos = [
    grupo("g1", "1A", "c1", "Informática", "m", "Manhã", [est("e1", "Ana Lima"), est("e2", "Bruno Dias")]),
    grupo("g2", "2B", "c2", "Redes", "v", "Tarde", [est("e3", "Carla Souza")]),
  ];
  h.escopo = { tipo: "total", cursoIds: [] };
  h.customFetch.mockReset().mockImplementation(async () => {
    if ("bloqueado" in h.escopo) throw Object.assign(new Error("403"), { status: 403 });
    return h.escopo;
  });
  h.useGetCarometro.mockReset().mockImplementation(() => ({ data: h.grupos, isLoading: false }));
  h.useListTurnos.mockReset().mockImplementation(() => ({ data: [{ id: "m", nome: "Manhã" }, { id: "x", nome: "Noite" }] }));
  h.useListCursos.mockReset().mockImplementation(() => ({ data: [{ id: "c1", nome: "Informática" }, { id: "c2", nome: "Redes" }, { id: "c3", nome: "Edificações" }] }));
  h.useListTurmas.mockReset().mockImplementation(() => ({ data: [{ id: "g1", sigla: "1A", cursoId: "c1" }, { id: "g2", sigla: "2B", cursoId: "c2" }, { id: "g3", sigla: "3C", cursoId: "c3" }] }));
});

describe("Carômetro guiado pelo escopo", () => {
  it("estudante/responsável (escopo 403): redireciona e nunca busca estudantes", async () => {
    h.escopo = { bloqueado: true };
    montar();
    expect(await screen.findByTestId("redirect")).toHaveTextContent("/");
    expect(h.useGetCarometro).not.toHaveBeenCalled();
  });

  it("coordenador começa em 'Meus cursos': a busca leva cursoId=c1,c2", async () => {
    h.escopo = { tipo: "coordenador", cursoIds: ["c1", "c2"] };
    montar();
    await waitFor(() => expect(ultimosParams()).toEqual({ cursoId: "c1,c2" }));
    expect(screen.getByRole("combobox", { name: /Curso/ })).toHaveTextContent("Meus cursos");
  });

  it("coordenador escolhe 'Todos os cursos': o filtro de curso sai da busca", async () => {
    h.escopo = { tipo: "coordenador", cursoIds: ["c1"] };
    montar();
    await waitFor(() => expect(ultimosParams()).toEqual({ cursoId: "c1" }));
    await userEvent.click(screen.getByRole("combobox", { name: /Curso/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Todos os cursos" }));
    await waitFor(() => expect(ultimosParams()).toBeUndefined());
  });

  it("coordenador sem curso vinculado: começa em 'Todos os cursos' (sem 'Meus cursos')", async () => {
    h.escopo = { tipo: "coordenador", cursoIds: [] };
    montar();
    await waitFor(() => expect(h.useGetCarometro).toHaveBeenCalled());
    expect(ultimosParams()).toBeUndefined();
    expect(screen.getByRole("combobox", { name: /Curso/ })).toHaveTextContent("Todos os cursos");
  });

  it("professor: opções de curso vêm dos dados do servidor e as listas globais não são buscadas", async () => {
    h.escopo = { tipo: "professor", cursoIds: [] };
    montar();
    await screen.findByText("Ana Lima");
    expect(ultimosParams()).toBeUndefined(); // base sem filtros; filtra no cliente
    for (const hook of [h.useListTurnos, h.useListCursos, h.useListTurmas]) {
      expect(hook.mock.calls.at(-1)?.[hook === h.useListTurmas ? 1 : 0]?.query?.enabled).toBe(false);
    }
    await userEvent.click(screen.getByRole("combobox", { name: /Curso/ }));
    const opcoes = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(opcoes).toEqual(["Todos os cursos", "Informática", "Redes"]); // sem "Edificações" (fora do vínculo)
  });

  it("professor: a busca por nome filtra no cliente, sem nova chamada ao servidor", async () => {
    h.escopo = { tipo: "professor", cursoIds: [] };
    montar();
    await screen.findByText("Ana Lima");
    const chamadas = h.useGetCarometro.mock.calls.length;
    await userEvent.type(screen.getByPlaceholderText("Buscar estudante..."), "carla");
    await waitFor(() => expect(screen.queryByText("Ana Lima")).toBeNull());
    expect(screen.getByText("Carla Souza")).toBeInTheDocument();
    expect(h.useGetCarometro.mock.calls.slice(chamadas).every((c) => c[0] === undefined)).toBe(true);
  });

  it("equipe/total: comportamento atual — listas globais e filtros no servidor", async () => {
    h.escopo = { tipo: "total", cursoIds: [] };
    montar();
    await screen.findByText("Ana Lima");
    expect(ultimosParams()).toBeUndefined();
    expect(h.useListTurnos.mock.calls.at(-1)?.[0]?.query?.enabled).toBe(true);
    await userEvent.type(screen.getByPlaceholderText("Buscar estudante..."), "ana");
    await waitFor(() => expect(ultimosParams()).toEqual({ busca: "ana" }));
  });
});
