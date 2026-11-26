// ── Tipos do Portal do Professor ──────────────────────────────────────────────

export type ProfMe = {
  id: string; nome: string | null; fotoUrl: string | null;
  disciplinas: {
    ofertaId: string; disciplinaId: string; disciplinaNome: string; disciplinaSigla: string;
    cursoId: string; cursoNome: string; turnoId: string; turnoNome: string;
    turmaId: string | null; turmaSigla: string | null;
  }[];
};

export type AulaSlot = {
  horaInicio: string; horaFim: string;
  disciplinaNome: string; disciplinaSigla: string; turmaSigla: string; sala: string | null;
};

export type AgendaDia = { dia: number; diaNome: string; aulas: AulaSlot[] };

export type HorarioCurso = {
  cursoId: string; cursoNome: string; turnoId: string; turnoNome: string;
  agenda: AgendaDia[];
};

export type CardapioItem = { refeicao: string; descricao: string };
export type CardapioDia = { dia: number; diaNome: string; data: string; itens: CardapioItem[] };

export type AvisoDash = {
  id: string; titulo: string; conteudo: string; tipo: string;
  publicoAlvo: string; turmaSigla: string | null; criadoEm: string;
};

export type Dashboard = {
  hoje: string; diaSemana: number;
  horariosDisponiveis: boolean; horariosPorCurso: HorarioCurso[];
  cardapioDisponivel: boolean; cardapio: CardapioDia[];
  avisos: AvisoDash[];
};

export type Ocorrencia = {
  id: string; estudanteId: string; estudanteNome: string | null;
  tipoDescricao: string; disciplinaNome: string | null;
  dataOcorrencia: string; observacao: string | null;
  cienteEm: string | null; criadoEm: string;
};

// ── Regras do painel ──────────────────────────────────────────────────────────

export function saudacao(hora: number): "Bom dia" | "Boa tarde" | "Boa noite" {
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

/** Aulas de um dia (1 = seg … 5 = sex) de todos os cursos, por horário de início. */
export function aulasDoDia(horarios: HorarioCurso[], dia: number): AulaSlot[] {
  return horarios
    .flatMap((h) => h.agenda.filter((a) => a.dia === dia).flatMap((a) => a.aulas))
    .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
}

/** Turma da aula em andamento, senão da próxima aula do dia, senão a primeira turma das disciplinas. */
export function turmaPadrao(input: {
  aulasHoje: AulaSlot[];
  agora: string;
  disciplinas: ProfMe["disciplinas"];
}): string | null {
  const { aulasHoje, agora, disciplinas } = input;
  const idDaSigla = (sigla: string) =>
    disciplinas.find((d) => d.turmaSigla === sigla && d.turmaId)?.turmaId ?? null;
  const ordenadas = [...aulasHoje].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  const emAndamento = ordenadas.find((a) => a.horaInicio <= agora && agora < a.horaFim);
  const proxima = ordenadas.find((a) => a.horaInicio > agora);
  for (const aula of [emAndamento, proxima]) {
    const id = aula ? idDaSigla(aula.turmaSigla) : null;
    if (id) return id;
  }
  return disciplinas.find((d) => d.turmaId)?.turmaId ?? null;
}

export function turmasDoProfessor(disciplinas: ProfMe["disciplinas"]): { id: string; sigla: string }[] {
  const mapa = new Map<string, string>();
  for (const d of disciplinas) {
    if (d.turmaId && !mapa.has(d.turmaId)) mapa.set(d.turmaId, d.turmaSigla ?? d.turmaId);
  }
  return [...mapa.entries()]
    .map(([id, sigla]) => ({ id, sigla }))
    .sort((a, b) => a.sigla.localeCompare(b.sigla, "pt-BR"));
}

/** Ocorrências sem ciência da família, mais recentes primeiro, no máximo 5. */
export function pendentesDeCiencia(ocorrencias: Ocorrencia[]): Ocorrencia[] {
  return ocorrencias
    .filter((o) => o.cienteEm === null)
    .sort((a, b) => b.dataOcorrencia.localeCompare(a.dataOcorrencia))
    .slice(0, 5);
}

/** Primeira e última inicial do nome, em maiúsculas. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (primeira + ultima).toUpperCase();
}
