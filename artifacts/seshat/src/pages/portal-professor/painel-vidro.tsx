import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { getListEstudantesQueryKey, useListEstudantes } from "@workspace/api-client-react";
import { useHasPermission } from "@/contexts/auth";
import {
  GlassCard, GlassCardContent, GlassCardHeader, GlassCardTitle, GlassPanel, StatTile,
} from "@/components/vidro/glass";
import { WeekChart } from "@/components/vidro/week-chart";
import { contarPorDiaDaSemana } from "@/lib/semana";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { AvisosWidget } from "@/components/avisos-widget";
import { CardapioWidget } from "@/components/cardapio-widget";
import {
  aulasDoDia, iniciais, pendentesDeCiencia, saudacao, turmaPadrao, turmasDoProfessor,
  type Dashboard, type Ocorrencia, type ProfMe,
} from "./painel-helpers";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

/** Mesma consulta da aba Ocorrências: a lista é compartilhada pelo cache. */
export const profOcorrenciasQuery = {
  queryKey: ["prof-ocorrencias"],
  queryFn: async (): Promise<Ocorrencia[]> => {
    const r = await fetch(`${BASE}/api/portal-professor/ocorrencias`, { credentials: "include" });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
};

/** Campos do estudante usados no carômetro. */
type EstudanteRosto = { id: string; nome: string; fotoUrl?: string | null };

const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
const suave = { color: "var(--vd-texto-suave)" } as const;
const grade = "grid grid-cols-1 gap-3.5 min-[860px]:grid-cols-12";

function dataCurta(data: string) {
  return new Date(`${data.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function horaAgora() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ── Minha agenda ──────────────────────────────────────────────────────────────

function Agenda({ dash }: { dash: Dashboard }) {
  const [dia, setDia] = useState(dash.diaSemana >= 1 && dash.diaSemana <= 5 ? dash.diaSemana : 1);
  const aulas = aulasDoDia(dash.horariosPorCurso, dia);

  return (
    <GlassCard className="min-[860px]:col-span-7">
      <GlassCardHeader>
        <GlassCardTitle>Minha agenda</GlassCardTitle>
      </GlassCardHeader>
      <GlassCardContent>
        <div role="group" aria-label="Dia da semana" className="flex flex-wrap gap-1.5 pb-1">
          {DIAS.map((rotulo, i) => (
            <button
              key={rotulo}
              type="button"
              aria-pressed={dia === i + 1}
              onClick={() => setDia(i + 1)}
              className="vd-pilula px-3 py-1.5 text-xs font-semibold"
            >
              {rotulo}
            </button>
          ))}
        </div>
        {!dash.horariosDisponiveis ? (
          <p className="pt-3 text-sm" style={suave}>Horários ainda não disponíveis.</p>
        ) : aulas.length === 0 ? (
          <p className="pt-3 text-sm" style={suave}>Nenhuma aula neste dia.</p>
        ) : (
          <ul className="mt-2">
            {aulas.map((a, i) => (
              <li key={`${a.horaInicio}-${i}`} className="vd-divisor grid grid-cols-[auto_1fr] items-center gap-3 py-2.5">
                <span className="vd-mono text-xs">{a.horaInicio}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{a.disciplinaNome}</p>
                  <p className="text-xs" style={suave}>{a.sala ? `${a.turmaSigla} · ${a.sala}` : a.turmaSigla}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

// ── Ocorrências da semana ─────────────────────────────────────────────────────

function OcorrenciasSemana({ dash, ocorrencias }: { dash: Dashboard; ocorrencias: Ocorrencia[] }) {
  const pendentes = pendentesDeCiencia(ocorrencias);
  const valores = contarPorDiaDaSemana(ocorrencias.map((o) => o.dataOcorrencia.slice(0, 10)), dash.hoje);

  return (
    <GlassCard spotlight className="min-[860px]:col-span-5">
      <GlassCardHeader>
        <GlassCardTitle>Ocorrências · semana</GlassCardTitle>
      </GlassCardHeader>
      <GlassCardContent>
        <WeekChart valores={valores} />
        <h4 className="mt-3 text-xs font-semibold" style={suave}>Aguardando ciência da família</h4>
        {pendentes.length === 0 ? (
          <p className="pt-2 text-sm" style={suave}>Nenhuma ocorrência aguardando ciência.</p>
        ) : (
          <ul className="mt-1">
            {pendentes.map((o) => (
              <li key={o.id} className="vd-divisor py-2.5">
                <p className="text-sm font-semibold">{o.estudanteNome ?? "Estudante"}</p>
                <p className="text-xs" style={suave}>
                  {o.tipoDescricao} · <span className="vd-mono">{dataCurta(o.dataOcorrencia)}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

// ── Carômetro da turma ────────────────────────────────────────────────────────

function Carometro({ dash, me }: { dash: Dashboard; me: ProfMe | undefined }) {
  const disciplinas = me?.disciplinas ?? [];
  const turmas = turmasDoProfessor(disciplinas);
  const calcularPadrao = () =>
    turmaPadrao({ aulasHoje: aulasDoDia(dash.horariosPorCurso, dash.diaSemana), agora: horaAgora(), disciplinas });
  // Turma padrão fixada na primeira vez em que há dados: um refetch depois da troca de aula não muda o carômetro.
  const [padrao, setPadrao] = useState<string | null>(calcularPadrao);
  if (padrao === null && disciplinas.some((d) => d.turmaId)) setPadrao(calcularPadrao());
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const turmaId = escolhida ?? padrao;
  const sigla = turmas.find((t) => t.id === turmaId)?.sigla;
  const params = { turmaId: turmaId ?? undefined };
  const { data: estudantes = [], isLoading } = useListEstudantes(params, {
    query: { queryKey: getListEstudantesQueryKey(params), enabled: !!turmaId },
  });

  return (
    <GlassCard className="min-[860px]:col-span-12">
      <GlassCardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <GlassCardTitle>{sigla ? `Carômetro · ${sigla}` : "Carômetro"}</GlassCardTitle>
        {turmas.length > 1 && turmaId && (
          <Select value={turmaId} onValueChange={setEscolhida}>
            <SelectTrigger aria-label="Turma" className="vd-pilula h-8 w-auto min-w-28 gap-2 px-3 text-xs font-semibold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {turmas.map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.sigla}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </GlassCardHeader>
      <GlassCardContent>
        {!turmaId ? (
          <p className="text-sm" style={suave}>Nenhuma turma vinculada às suas disciplinas.</p>
        ) : isLoading ? (
          <p className="text-sm" style={suave}>Carregando...</p>
        ) : estudantes.length === 0 ? (
          <p className="text-sm" style={suave}>Nenhum estudante nesta turma.</p>
        ) : (
          <ul className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(54px,1fr))]">
            {estudantes.map((e: EstudanteRosto) => (
              <li key={e.id}>
                <Link
                  href={`/estudantes/${e.id}`}
                  aria-label={e.nome}
                  title={e.nome}
                  className="vd-rosto grid aspect-square place-items-center overflow-hidden text-sm font-bold"
                >
                  {e.fotoUrl ? (
                    <img src={e.fotoUrl} alt={e.nome} className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden="true">{iniciais(e.nome)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

// ── Painel ────────────────────────────────────────────────────────────────────

export function PainelVidro({ dash, me }: { dash: Dashboard; me: ProfMe | undefined }) {
  const { data: ocorrencias = [] } = useQuery(profOcorrenciasQuery);
  const podeVerCarometro = useHasPermission("carometro:view", "estudantes:view");
  const ola = saudacao(new Date().getHours());
  const dataExtenso = new Date(`${dash.hoje}T12:00:00`).toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long",
  });

  return (
    <div className="space-y-3.5" style={{ color: "var(--vd-texto)" }}>
      <GlassPanel className="flex flex-wrap items-end justify-between gap-3 p-[18px]">
        <div>
          <p className="text-sm first-letter:uppercase" style={suave}>{dataExtenso}</p>
          <h2 className="text-2xl font-bold leading-tight">{me?.nome ? `${ola}, ${me.nome}` : ola}</h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <div className="vd-bloco min-w-[110px] px-3.5 py-2.5">
            <StatTile valor={aulasDoDia(dash.horariosPorCurso, dash.diaSemana).length} rotulo="aulas hoje" />
          </div>
          <div className="vd-bloco min-w-[110px] px-3.5 py-2.5">
            <StatTile valor={ocorrencias.filter((o) => o.cienteEm === null).length} rotulo="aguardando ciência" />
          </div>
        </div>
      </GlassPanel>

      <div className={grade}>
        <Agenda dash={dash} />
        <OcorrenciasSemana dash={dash} ocorrencias={ocorrencias} />
        {podeVerCarometro && <Carometro dash={dash} me={me} />}
        <GlassCard className="p-2 min-[860px]:col-span-12">
          <AvisosWidget perfil="professores" limite={5} />
        </GlassCard>
        <GlassCard className="p-2 min-[860px]:col-span-12">
          <CardapioWidget />
        </GlassCard>
      </div>
    </div>
  );
}
