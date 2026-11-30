export type ItemCarrossel = { id: string; nome: string; fotoUrl: string | null; linhas: string[] };
export type SemestreCalendario = { ano: number; semestre: number; inicio: string; fim: string };
export type PeriodoLetivo = { rotulo: string; inicio: string; fim: string };

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" no fuso local. */
export function dataLocalIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const paraPeriodo = (s: SemestreCalendario): PeriodoLetivo => ({
  rotulo: `${s.ano}.${s.semestre}`,
  inicio: s.inicio,
  fim: s.fim,
});

/** Semestre que contém hoje; no recesso, o último que já terminou; sem isso, jan–jun / jul–dez. */
export function semestreAtual(hoje: Date, semestres: SemestreCalendario[]): PeriodoLetivo {
  const iso = dataLocalIso(hoje);
  const atual = semestres.find((s) => s.inicio <= iso && iso <= s.fim);
  if (atual) return paraPeriodo(atual);
  const terminados = semestres.filter((s) => s.fim < iso);
  if (terminados.length > 0) {
    return paraPeriodo(terminados.reduce((a, b) => (b.fim > a.fim ? b : a), terminados[0]));
  }
  const ano = hoje.getFullYear();
  return hoje.getMonth() < 6
    ? { rotulo: `${ano}.1`, inicio: `${ano}-01-01`, fim: `${ano}-06-30` }
    : { rotulo: `${ano}.2`, inicio: `${ano}-07-01`, fim: `${ano}-12-31` };
}

export function contarOcorrenciasPorTipo(
  ocorrencias: { tipoDescricao: string | null; dataOcorrencia: string }[],
  periodo: PeriodoLetivo,
): { tipo: string; quantidade: number }[] {
  const contagem = new Map<string, number>();
  for (const o of ocorrencias) {
    const data = o.dataOcorrencia.slice(0, 10);
    if (data < periodo.inicio || data > periodo.fim) continue;
    const tipo = o.tipoDescricao ?? "Ocorrência";
    contagem.set(tipo, (contagem.get(tipo) ?? 0) + 1);
  }
  return [...contagem.entries()]
    .map(([tipo, quantidade]) => ({ tipo, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.tipo.localeCompare(b.tipo, "pt-BR"));
}

export function textoOcorrencias(contagem: { tipo: string; quantidade: number }[], periodo: PeriodoLetivo): string {
  if (contagem.length === 0) return `Nenhuma ocorrência em ${periodo.rotulo}`;
  return `Ocorrências em ${periodo.rotulo}: ${contagem.map((c) => `${c.tipo} ${c.quantidade}`).join(" · ")}`;
}

/** Primeira letra da primeira e da última palavra, maiúsculas; "?" se vazio. */
export function iniciais(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return "?";
  const primeira = palavras[0][0];
  const ultima = palavras.length > 1 ? palavras[palavras.length - 1][0] : "";
  return (primeira + ultima).toUpperCase();
}

export type GrupoEstudantes = {
  turmaSigla: string;
  turnoNome: string;
  cursoNome: string;
  estudantes: { id: string; nome: string; fotoUrl: string | null; registro: string }[];
};

export function itensEstudantes(gruposNaOrdemDaGrade: GrupoEstudantes[]): ItemCarrossel[] {
  return gruposNaOrdemDaGrade.flatMap((g) =>
    g.estudantes.map((e) => ({
      id: e.id,
      nome: e.nome,
      fotoUrl: e.fotoUrl,
      linhas: [`${g.turmaSigla} · ${g.turnoNome} · ${g.cursoNome}`, `Registro ${e.registro}`],
    })),
  );
}

export type UsuarioEquipe = {
  id: string;
  nome: string | null;
  email: string;
  fotoUrl: string | null;
  roles: { nome: string }[];
  cursosCoordenados?: { nome: string }[];
  disciplinas?: string[];
};

export function itensEquipe(usuariosNaOrdemDaGrade: UsuarioEquipe[]): ItemCarrossel[] {
  const vistos = new Set<string>();
  const itens: ItemCarrossel[] = [];
  for (const u of usuariosNaOrdemDaGrade) {
    if (vistos.has(u.id)) continue;
    vistos.add(u.id);
    const linhas: string[] = [];
    if (u.roles.length > 0) linhas.push(u.roles.map((r) => r.nome).join(" · "));
    if (u.cursosCoordenados && u.cursosCoordenados.length > 0) {
      linhas.push(`Coordena: ${u.cursosCoordenados.map((c) => c.nome).join(" · ")}`);
    } else if (u.disciplinas && u.disciplinas.length > 0) {
      linhas.push(u.disciplinas.join(" · "));
    }
    itens.push({ id: u.id, nome: u.nome ?? u.email, fotoUrl: u.fotoUrl, linhas });
  }
  return itens;
}
