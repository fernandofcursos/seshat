/**
 * Repositório Drizzle do escopo do carômetro (banco simulado; a consulta real foi verificada em Postgres).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeQuery } from "./helpers/db-mock.js";

const tx = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@workspace/db", () => ({
  db: {},
  coordenadorCursosTable: { usuarioId: "usuarioId", cursoId: "cursoId", escolaId: "escolaId" },
  servidoresTable: { id: "id", usuarioId: "usuarioId", escolaId: "escolaId", deletadoEm: "deletadoEm" },
  servidorVinculosTable: { servidorId: "servidorId", turmaId: "turmaId", disciplinaOfertaId: "disciplinaOfertaId", escolaId: "escolaId" },
  disciplinaOfertasTable: { id: "id", cursoId: "cursoId", turnoId: "turnoId" },
  usuarioDisciplinasTable: { usuarioId: "usuarioId", disciplinaOfertaId: "disciplinaOfertaId" },
  turmasTable: { id: "id", cursoId: "cursoId", escolaId: "escolaId", deletadoEm: "deletadoEm" },
  turmaTurnosTable: { turmaId: "turmaId", turnoId: "turnoId" },
  eq: vi.fn(() => "eq"), and: vi.fn(() => "and"), isNull: vi.fn(() => "isNull"),
}));
vi.mock("../middleware/tenant.js", () => ({
  withTenant: vi.fn(async (_e: string, fn: (t: typeof tx) => unknown) => fn(tx)),
}));
const { buscarRoles, buscarPermissoes } = vi.hoisted(() => ({ buscarRoles: vi.fn(), buscarPermissoes: vi.fn() }));
vi.mock("../lib/permissions.js", () => ({ buscarRoles, buscarPermissoes }));

import { criarRepositorioEscopo } from "../lib/escopo-carometro-repositorio";

const repo = criarRepositorioEscopo();

describe("criarRepositorioEscopo", () => {
  beforeEach(() => { tx.select.mockReset(); buscarRoles.mockReset(); buscarPermissoes.mockReset(); });

  it("papeis e permissoes vêm do cache de permissões", async () => {
    buscarRoles.mockResolvedValue(["professor"]);
    buscarPermissoes.mockResolvedValue(["carometro:view"]);
    expect(await repo.papeis("u1")).toEqual(["professor"]);
    expect(await repo.permissoes("u1", "escola-1")).toEqual(["carometro:view"]);
  });

  it("cursosCoordenados devolve os ids de coordenador_cursos", async () => {
    tx.select.mockReturnValueOnce(makeQuery([{ cursoId: "c1" }, { cursoId: "c2" }]));
    expect(await repo.cursosCoordenados("u1", "esc-1")).toEqual(["c1", "c2"]);
  });

  it("professor com vínculos do servidor: usa exatamente esses pares (sem duplicar)", async () => {
    tx.select
      .mockReturnValueOnce(makeQuery([{ id: "s1" }]))
      .mockReturnValueOnce(makeQuery([
        { turmaId: "t1", turnoId: "m" }, { turmaId: "t1", turnoId: "m" }, { turmaId: "t2", turnoId: "v" },
      ]));
    expect(await repo.turmaTurnosDoProfessor("u1", "esc-1")).toEqual([
      { turmaId: "t1", turnoId: "m" }, { turmaId: "t2", turnoId: "v" },
    ]);
    expect(tx.select).toHaveBeenCalledTimes(2); // não cai no legado
  });

  it("sem servidor ligado: legado (turmas do curso da oferta no turno da oferta)", async () => {
    tx.select
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ turmaId: "t9", turnoId: "n" }]));
    expect(await repo.turmaTurnosDoProfessor("u1", "esc-1")).toEqual([{ turmaId: "t9", turnoId: "n" }]);
  });

  it("servidor sem vínculos no semestre: também cai no legado", async () => {
    tx.select
      .mockReturnValueOnce(makeQuery([{ id: "s1" }]))
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ turmaId: "t3", turnoId: "m" }]));
    expect(await repo.turmaTurnosDoProfessor("u1", "esc-1")).toEqual([{ turmaId: "t3", turnoId: "m" }]);
  });

  it("sem nenhum vínculo: lista vazia (nunca 'tudo')", async () => {
    tx.select
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([]));
    expect(await repo.turmaTurnosDoProfessor("u1", "esc-1")).toEqual([]);
  });
});
