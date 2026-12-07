// Escopo do carômetro por papel (regra decidida no servidor; o front só reflete).
// Spec: docs/superpowers/specs/2026-11-29-carometro-escopo-por-papel-design.md
export type EscopoCarometro = {
  tipo: "bloqueado" | "total" | "coordenador" | "professor";
  /** Cursos coordenados (só no tipo "coordenador"): são o padrão inicial; os demais ficam como opção. */
  cursoIds: string[];
  /** Pares turma/turno do professor (só no tipo "professor"): a API restringe a eles. */
  turmaTurnos: { turmaId: string; turnoId: string }[];
};

export interface RepositorioEscopo {
  papeis(usuarioId: string): Promise<string[]>;
  permissoes(usuarioId: string, escolaId: string): Promise<string[]>;
  cursosCoordenados(usuarioId: string, escolaId: string): Promise<string[]>;
  turmaTurnosDoProfessor(usuarioId: string, escolaId: string): Promise<{ turmaId: string; turnoId: string }[]>;
}

const PAPEIS_ACESSO_TOTAL = new Set([
  "administrador", "administrador_escola", "equipe_gestora", "secretaria", "soe", "aee",
  "supervisao_pedagogica", "administracao", "educador",
]);
const PERMISSOES_ADMIN = new Set(["usuarios:manage", "roles:manage"]);
const RECURSOS_ACESSO_TOTAL = new Set(["soe", "aee", "eeaa", "sala_recursos"]);
const PAPEIS_BLOQUEADOS = new Set(["estudante", "pai_responsavel"]);

const SEM_ESCOPO = { cursoIds: [] as string[], turmaTurnos: [] as { turmaId: string; turnoId: string }[] };

export async function resolverEscopo(repo: RepositorioEscopo, usuarioId: string, escolaId: string): Promise<EscopoCarometro> {
  const [papeis, permissoes] = await Promise.all([repo.papeis(usuarioId), repo.permissoes(usuarioId, escolaId)]);
  const tem = (p: string) => papeis.includes(p);

  const acessoTotal =
    papeis.some((p) => PAPEIS_ACESSO_TOTAL.has(p)) ||
    permissoes.some((p) => PERMISSOES_ADMIN.has(p) || RECURSOS_ACESSO_TOTAL.has(p.split(":")[0]));
  if (acessoTotal) return { tipo: "total", ...SEM_ESCOPO };

  if (tem("coordenador")) {
    return { tipo: "coordenador", cursoIds: await repo.cursosCoordenados(usuarioId, escolaId), turmaTurnos: [] };
  }
  if (tem("professor")) {
    return { tipo: "professor", cursoIds: [], turmaTurnos: await repo.turmaTurnosDoProfessor(usuarioId, escolaId) };
  }
  if (papeis.some((p) => PAPEIS_BLOQUEADOS.has(p))) return { tipo: "bloqueado", ...SEM_ESCOPO };

  // Papel personalizado criado pela escola: mantém o comportamento atual (a rota ainda exige carometro:view).
  return { tipo: "total", ...SEM_ESCOPO };
}
