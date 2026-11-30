/**
 * Escopo do carômetro por papel: total, coordenador, professor ou bloqueado.
 */
import { describe, it, expect, vi } from "vitest";
import { resolverEscopo, type RepositorioEscopo } from "../lib/escopo-carometro";

const PARES = [{ turmaId: "t1", turnoId: "m" }, { turmaId: "t2", turnoId: "v" }];

function repo(papeis: string[], permissoes: string[] = [], cursos: string[] = ["c1", "c2"], pares = PARES) {
  return {
    papeis: vi.fn(async () => papeis),
    permissoes: vi.fn(async () => permissoes),
    cursosCoordenados: vi.fn(async () => cursos),
    turmaTurnosDoProfessor: vi.fn(async () => pares),
  } satisfies RepositorioEscopo;
}
const tipo = async (papeis: string[], permissoes: string[] = []) =>
  (await resolverEscopo(repo(papeis, permissoes), "u1", "esc-1")).tipo;

describe("resolverEscopo", () => {
  it.each([
    "administrador", "administrador_escola", "equipe_gestora", "secretaria", "soe", "aee",
    "supervisao_pedagogica", "administracao", "educador",
  ])("papel %s vê tudo (total)", async (papel) => {
    expect(await tipo([papel])).toBe("total");
  });

  it.each(["usuarios:manage", "roles:manage", "soe:gestao", "aee:view", "eeaa:analisar", "sala_recursos:view"])(
    "permissão %s dá acesso total", async (perm) => {
      expect(await tipo(["papel_personalizado"], [perm])).toBe("total");
    },
  );

  it("papel personalizado com carometro:view segue total (compatibilidade)", async () => {
    expect(await tipo(["papel_personalizado"], ["carometro:view"])).toBe("total");
  });

  it("coordenador: devolve os cursos coordenados e não restringe pares", async () => {
    const e = await resolverEscopo(repo(["coordenador"]), "u1", "esc-1");
    expect(e).toEqual({ tipo: "coordenador", cursoIds: ["c1", "c2"], turmaTurnos: [] });
  });

  it("coordenador sem cursos vinculados: lista vazia, sem erro", async () => {
    const e = await resolverEscopo(repo(["coordenador"], [], []), "u1", "esc-1");
    expect(e).toMatchObject({ tipo: "coordenador", cursoIds: [] });
  });

  it("professor: devolve os pares turma/turno", async () => {
    const e = await resolverEscopo(repo(["professor"]), "u1", "esc-1");
    expect(e).toEqual({ tipo: "professor", cursoIds: [], turmaTurnos: PARES });
  });

  it("professor sem nenhum vínculo: pares vazios (nunca 'tudo')", async () => {
    const e = await resolverEscopo(repo(["professor"], [], [], []), "u1", "esc-1");
    expect(e).toEqual({ tipo: "professor", cursoIds: [], turmaTurnos: [] });
  });

  it("coordenador que também é professor: vale coordenador", async () => {
    expect(await tipo(["professor", "coordenador"])).toBe("coordenador");
  });

  it("papel de acesso total vence professor e coordenador", async () => {
    expect(await tipo(["professor", "coordenador", "soe"])).toBe("total");
  });

  it("pai/responsável que também é professor: vira professor, não bloqueado", async () => {
    expect(await tipo(["pai_responsavel", "professor"])).toBe("professor");
  });

  it.each([["estudante"], ["pai_responsavel"], ["estudante", "pai_responsavel"]])(
    "só %s: bloqueado", async (...papeis) => {
      expect(await tipo(papeis.flat())).toBe("bloqueado");
    },
  );

  it("estudante mesmo com permissão carometro:view segue bloqueado", async () => {
    expect(await tipo(["estudante"], ["carometro:view"])).toBe("bloqueado");
  });

  it("não consulta cursos/pares quando não são necessários", async () => {
    const r = repo(["secretaria"]);
    await resolverEscopo(r, "u1", "esc-1");
    expect(r.cursosCoordenados).not.toHaveBeenCalled();
    expect(r.turmaTurnosDoProfessor).not.toHaveBeenCalled();
  });
});
