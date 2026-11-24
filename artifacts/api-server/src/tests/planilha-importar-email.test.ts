/**
 * Professor criado pela importação da planilha grava o e-mail no mesmo formato cifrado do
 * resto do sistema ("iv:cifra" em hex), para que descriptografarEmail consiga lê-lo.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { makeQuery } from "./helpers/db-mock.js";

const gravados: { tabela: string; valores: Record<string, unknown> }[] = [];
const tabela = (nome: string) => new Proxy({ __nome: nome } as Record<string, unknown>, {
  get: (t, k) => (k in t ? t[k as string] : `${nome}.${String(k)}`),
});

const mockDb = {
  select: vi.fn(() => makeQuery([])),
  insert: vi.fn((t: { __nome: string }) => {
    const q = makeQuery([{ id: "u-novo" }]) as Record<string, unknown>;
    q.values = (v: Record<string, unknown>) => { gravados.push({ tabela: t.__nome, valores: v }); return q; };
    return q;
  }),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  cursosTable: tabela("cursos"), turmasTable: tabela("turmas"), turmaTurnosTable: tabela("turma_turnos"),
  turnosTable: tabela("turnos"), disciplinasTable: tabela("disciplinas"), disciplinaOfertasTable: tabela("disciplina_ofertas"),
  usuariosTable: tabela("usuarios"), rolesTable: tabela("roles"), usuariosRolesTable: tabela("usuarios_roles"),
  usuarioDisciplinasTable: tabela("usuario_disciplinas"),
  eq: vi.fn(() => "eq"), and: vi.fn(() => "and"), isNull: vi.fn(() => "isNull"),
}));

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "a".repeat(64);
});

describe("importação da planilha — e-mail do professor", () => {
  it("grava o e-mail cifrado em texto que descriptografarEmail lê", async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([]))                     // turnos
      .mockReturnValueOnce(makeQuery([]))                     // cursos
      .mockReturnValueOnce(makeQuery([{ id: "role-prof" }])); // role professor
    const { importarProfessores } = await import("../lib/planilha-importar.js");
    const { descriptografarEmail } = await import("../lib/crypto.js");

    const r = await importarProfessores([{ email: "prof@exemplo.com", nome: "Prof", disciplinas: [] }], 0, false);

    expect(r.erros).toEqual([]);
    const usuario = gravados.find((g) => g.tabela === "usuarios")!.valores;
    expect(typeof usuario.emailEncrypted).toBe("string");
    expect(descriptografarEmail(usuario.emailEncrypted as string)).toBe("prof@exemplo.com");
  });
});
