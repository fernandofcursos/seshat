import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useGetStats } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Users, Building, Clock, Camera, BookOpen, AlertTriangle, CheckCircle2, GraduationCap, UserCircle, CalendarDays, ChevronRight, TableProperties, School, KeyRound, UserPlus, ShieldAlert, ClipboardCheck, Compass, ShieldCheck, FileText, Briefcase } from "lucide-react";
import { LgpdBanner } from "@/components/lgpd-banner";
import { Link, useLocation } from "wouter";
import { useAuth, useHasPermission } from "@/contexts/auth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useState, useEffect } from "react";
import {
  GlassCard, GlassCardContent, GlassCardHeader, GlassCardTitle,
} from "@/components/vidro/glass";
import { saudacao } from "@/pages/portal-professor/painel-helpers";
import {
  BarraSaudacao, BlocoComunicados, Carregando, COR_ICONE, ErroPainel, Numero, avisoAtencao, grade, suave,
} from "./dashboard-vidro";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

// ─────────────────────────── tipos ───────────────────────────────────────────

type OcorrenciaResumo = {
  tipoId: string; tipoDescricao: string;
  total: number; semCiencia: number; ids: string[];
};
type AulaItem = { horaInicio: string; horaFim: string; disciplinaNome: string; disciplinaSigla: string; sala: string | null };
type DiaAgenda = { dia: number; diaNome: string; aulas: AulaItem[] };
type DashboardData = {
  hoje: string; diaSemana: number;
  ocorrencias: { resumo: OcorrenciaResumo[]; totalGeral: number };
  agendaDisponivel: boolean; agenda: DiaAgenda[];
};

// ─────────────────────────── utilitários ─────────────────────────────────────

function formatarHoje(d: string): string {
  return new Date(d + "T12:00:00").toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  });
}

// ─────────────────────────── OcorrenciasWidget ───────────────────────────────

function OcorrenciasWidget({
  resumo, podeDarCiencia, onDarCiencia,
}: { resumo: OcorrenciaResumo[]; podeDarCiencia: boolean; onDarCiencia: (ids: string[]) => void }) {
  if (resumo.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <CheckCircle2 className="w-8 h-8 text-green-600 dark:text-green-300 [.a11y-high-contrast_&]:text-green-300" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Nenhuma ocorrência registrada</p>
      </div>
    );

  return (
    <div className="space-y-2">
      {resumo.map((r) => (
        <div
          key={r.tipoId}
          className={cn(
            "vd-bloco flex items-center justify-between gap-2 px-4 py-3",
            r.semCiencia > 0
              ? "border-red-300! dark:border-red-400/70! [.a11y-high-contrast_&]:border-red-400!"
              : "border-green-300! dark:border-green-400/60! [.a11y-high-contrast_&]:border-green-400!",
          )}
        >
          <div className="min-w-0">
            <p className="font-medium text-sm">{r.tipoDescricao}</p>
            <p className="text-xs" style={suave}>{r.total} ocorrência{r.total !== 1 ? "s" : ""}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              className="text-xs"
              style={{
                background: r.semCiencia > 0 ? "#fee2e2" : "#dcfce7",
                color: r.semCiencia > 0 ? "#b91c1c" : "#166534",
                border: "none",
              }}
            >
              {r.total}
            </Badge>
            {podeDarCiencia && r.semCiencia > 0 && (
              <Button size="sm" variant="outline" className="vd-foco text-xs h-7" onClick={() => onDarCiencia(r.ids)}>
                Ciência ({r.semCiencia})
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────── CardapioWidget ──────────────────────────────────

// ─────────────────────────── QuadroHorariosWidget ────────────────────────────

const COR_DIA_BG: Record<number, string> = {
  1: "bg-blue-50 text-blue-800 border-blue-200",
  2: "bg-violet-50 text-violet-800 border-violet-200",
  3: "bg-emerald-50 text-emerald-800 border-emerald-200",
  4: "bg-amber-50 text-amber-800 border-amber-200",
  5: "bg-rose-50 text-rose-800 border-rose-200",
};
const COR_DIA_HEADER: Record<number, string> = {
  1: "bg-blue-600 text-white",
  2: "bg-violet-600 text-white",
  3: "bg-emerald-700 text-white",
  4: "bg-amber-700 text-white",
  5: "bg-rose-600 text-white",
};
const DIAS_ABREV = ["", "Seg", "Ter", "Qua", "Qui", "Sex"] as const;

function QuadroHorariosWidget({
  agenda, agendaDisponivel, diaSemana,
}: { agenda: DiaAgenda[]; agendaDisponivel: boolean; diaSemana: number }) {
  // Constrói mapa: "dia-horaInicio" → AulaItem
  const aulaMap = new Map<string, AulaItem>();
  // Coleta todos os horários únicos presentes em qualquer dia
  const slotsSet = new Map<string, { horaInicio: string; horaFim: string }>();
  for (const d of agenda) {
    for (const a of d.aulas) {
      const hi = String(a.horaInicio).slice(0, 5);
      const hf = String(a.horaFim).slice(0, 5);
      aulaMap.set(`${d.dia}-${hi}`, a);
      if (!slotsSet.has(hi)) slotsSet.set(hi, { horaInicio: hi, horaFim: hf });
    }
  }
  const linhas = [...slotsSet.values()].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

  if (!agendaDisponivel || linhas.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <TableProperties className="w-8 h-8 opacity-60" style={suave} aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Quadro de horários não disponível ainda.</p>
        <p className="text-xs text-muted-foreground">Em breve a grade horária será publicada.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full border-collapse text-xs min-w-[480px]">
        <thead>
          <tr>
            <th className="py-2 px-2 text-left text-muted-foreground font-medium w-24 text-[11px]">
              <Clock className="w-3 h-3 inline mr-1 opacity-50" />Horário
            </th>
            {[1, 2, 3, 4, 5].map((dia) => (
              <th
                key={dia}
                className={cn(
                  "py-1.5 px-1 text-center text-[11px] font-semibold rounded-t",
                  COR_DIA_HEADER[dia],
                  dia === diaSemana && "ring-2 ring-offset-0 ring-white/60",
                )}
              >
                {DIAS_ABREV[dia]}
                {dia === diaSemana && <span className="ml-0.5 opacity-80">★</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, i) => (
            <tr key={linha.horaInicio} className={i % 2 === 0 ? "bg-muted" : ""}>
              <td className="py-1.5 px-2 align-middle whitespace-nowrap text-[11px] text-muted-foreground font-medium">
                {linha.horaInicio}–{linha.horaFim}
              </td>
              {[1, 2, 3, 4, 5].map((dia) => {
                const aula = aulaMap.get(`${dia}-${linha.horaInicio}`);
                const isHoje = dia === diaSemana;
                return (
                  <td
                    key={dia}
                    className={cn(
                      "py-1 px-1 align-middle text-center",
                      isHoje && "bg-indigo-500/15",
                    )}
                  >
                    {aula ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div
                            className={cn(
                              "rounded px-1.5 py-1 leading-tight border text-[11px] font-medium cursor-default",
                              COR_DIA_BG[dia],
                            )}
                          >
                            <div className="truncate max-w-[80px] mx-auto font-bold">
                              {aula.disciplinaSigla ?? aula.disciplinaNome}
                            </div>
                            {aula.sala && (
                              <div className="opacity-80 truncate max-w-[80px] mx-auto text-[10px]">
                                {aula.sala}
                              </div>
                            )}
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[200px] text-xs">
                          <p className="font-semibold">{aula.disciplinaNome}</p>
                          {aula.sala && <p className="opacity-70">Sala: {aula.sala}</p>}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span className="text-[10px]" style={suave}>—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────── DashboardEstudante ──────────────────────────────

function DashboardEstudante({ user }: { user: ReturnType<typeof useAuth>["user"] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cienciaIds, setCienciaIds] = useState<string[] | null>(null);
  const isEstudante = (user?.roles ?? []).includes("estudante");
  const isPaiResponsavel = (user?.roles ?? []).includes("pai_responsavel");

  const { data, isLoading, isError } = useQuery<DashboardData>({
    queryKey: ["portal-dashboard"],
    queryFn: async () => {
      const res = await fetch(`${BASE}/api/portal/dashboard`, { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar dashboard");
      return res.json();
    },
  });

  const cienciaMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${BASE}/api/portal/ocorrencias/${id}/ciencia`, {
        method: "POST", credentials: "include",
      });
      if (!res.ok) throw new Error("Erro ao registrar ciência");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["portal-dashboard"] }),
    onError: () => toast({ title: "Erro ao registrar ciência", variant: "destructive" }),
  });

  const darCienciaEmTodos = async (ids: string[]) => {
    for (const id of ids) await cienciaMut.mutateAsync(id);
    setCienciaIds(null);
    toast({ title: "Ciência registrada com sucesso!" });
  };

  if (isLoading) return <Carregando />;
  if (isError || !data) return <ErroPainel />;

  const { hoje, diaSemana, ocorrencias, agenda, agendaDisponivel } = data;
  const podeDarCiencia = isPaiResponsavel || isEstudante; // isMaior é verificado no endpoint de ciência
  const totalSemCiencia = ocorrencias.resumo.reduce((s, r) => s + r.semCiencia, 0);

  return (
    <div className="space-y-3.5" style={{ color: "var(--vd-texto)" }}>
      <BarraSaudacao
        avatar
        capitalizar
        titulo={`${saudacao(new Date().getHours())}, ${user?.nome ?? (isEstudante ? "Estudante" : "Responsável")}`}
        subtitulo={<p className="hidden text-sm capitalize sm:block" style={suave}>{formatarHoje(hoje)}</p>}
      >
        {podeDarCiencia && totalSemCiencia > 0 && (
          <Numero rotulo={`pendente${totalSemCiencia !== 1 ? "s" : ""}`} valor={totalSemCiencia} />
        )}
      </BarraSaudacao>

      <div className={grade}>
        {/* Quadro de Horários — largura total */}
        <GlassCard className="min-[860px]:col-span-12">
          <GlassCardHeader className="flex-row items-center gap-2 space-y-0">
            <GlassCardTitle className="flex items-center gap-2">
              <TableProperties className="w-4 h-4" aria-hidden="true" />
              Quadro de Horários
            </GlassCardTitle>
            {!agendaDisponivel && <Badge variant="outline" className="text-xs ml-auto">Em breve</Badge>}
          </GlassCardHeader>
          <GlassCardContent>
            <QuadroHorariosWidget agenda={agenda} agendaDisponivel={agendaDisponivel} diaSemana={diaSemana} />
          </GlassCardContent>
        </GlassCard>

        {/* Ocorrências */}
        <GlassCard className="min-[860px]:col-span-7">
          <GlassCardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <GlassCardTitle className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              Ocorrências
            </GlassCardTitle>
            {totalSemCiencia > 0 && (
              <Badge style={{ background: "#fee2e2", color: "#b91c1c", border: "none" }} className="text-xs">
                {totalSemCiencia} pendente{totalSemCiencia !== 1 ? "s" : ""}
              </Badge>
            )}
          </GlassCardHeader>
          <GlassCardContent>
            <OcorrenciasWidget
              resumo={ocorrencias.resumo}
              podeDarCiencia={podeDarCiencia}
              onDarCiencia={setCienciaIds}
            />
          </GlassCardContent>
        </GlassCard>

        {/* Calendário do mês */}
        <CalendarioMesWidget hoje={hoje} className="min-[860px]:col-span-5" />

        {/* Comunicados & Cardápio */}
        <BlocoComunicados perfil="estudantes" rotulo />

        {/* Atalho para Meu Perfil */}
        <Link href="/portal" className="min-[860px]:col-span-12">
          <button className="vd-glass vd-foco w-full flex items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-left transition-colors">
            <span className="flex items-center gap-2"><GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" /> Meu Perfil — carteira, cartão de liberação e mais</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </Link>
      </div>

      {/* Dialog de ciência */}
      <Dialog open={cienciaIds !== null} onOpenChange={() => setCienciaIds(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dar ciência nas ocorrências</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Você está prestes a confirmar ciência em {cienciaIds?.length ?? 0} ocorrência{(cienciaIds?.length ?? 0) !== 1 ? "s" : ""}.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setCienciaIds(null)}>Cancelar</Button>
            <Button
              onClick={() => cienciaIds && darCienciaEmTodos(cienciaIds)}
              disabled={cienciaMut.isPending}
            >
              {cienciaMut.isPending ? "Registrando..." : "Confirmar ciência"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────── CalendarioMesWidget ─────────────────────────────

type CalendarioEvento = {
  id: string; categoria: string; titulo: string | null; cor: string; icone: string;
};
type CalendarioDia = { data: string; diaSemana: number; eventos: CalendarioEvento[] };
type CalendarioMes = { mes: number; mesNome: string; dias: CalendarioDia[] };
type CalendarioResp = { ano: number; semestres: { semestre: 1|2; inicio: string; fim: string }[]; meses: CalendarioMes[] };

const DIAS_CAB = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { credentials: "include" });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? r.statusText);
  return r.json();
}

function CalendarioMesWidget({ hoje, className }: { hoje: string; className?: string }) {
  const [ano, mes] = hoje.split("-").map(Number);

  const { data, isLoading } = useQuery<CalendarioResp>({
    queryKey: ["calendario-dash", ano],
    queryFn: () => fetchJson(`${BASE}/api/calendario?ano=${ano}`),
    staleTime: 5 * 60 * 1000,
  });

  const mesData = data?.meses.find((m) => m.mes === mes);
  const semestres = data?.semestres ?? [];

  const emSemestre = (dataStr: string) =>
    semestres.some((s) => dataStr >= s.inicio && dataStr <= s.fim);

  const offset = mesData?.dias[0]?.diaSemana ?? 0;

  return (
    <GlassCard className={className}>
      <GlassCardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <GlassCardTitle className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4" style={{ color: "var(--vd-destaque)" }} aria-hidden="true" />
          {mesData?.mesNome ?? "Calendário"} {ano}
        </GlassCardTitle>
        <Link href="/calendario" className="vd-foco rounded">
          <span className="text-xs font-medium hover:underline cursor-pointer flex items-center gap-0.5" style={{ color: "var(--vd-destaque)" }}>
            Ver completo <ChevronRight className="w-3 h-3" aria-hidden="true" />
          </span>
        </Link>
      </GlassCardHeader>
      <GlassCardContent className="pt-1">
        {isLoading ? (
          <div className="h-40 flex items-center justify-center text-sm" style={suave}>
            Carregando...
          </div>
        ) : !mesData ? (
          <p className="text-sm py-4 text-center" style={suave}>Calendário não configurado para {ano}.</p>
        ) : (
          <div>
            {/* Cabeçalho dias da semana */}
            <div className="grid grid-cols-7 mb-1">
              {DIAS_CAB.map((d) => (
                <div key={d} className="text-[10px] text-center font-medium py-0.5" style={suave}>{d}</div>
              ))}
            </div>
            {/* Grade */}
            <div className="grid grid-cols-7 gap-px">
              {Array.from({ length: offset }).map((_, i) => <div key={`o${i}`} />)}
              {mesData.dias.map((dia) => {
                const isHoje = dia.data === hoje;
                const fds = dia.diaSemana === 0 || dia.diaSemana === 6;
                const ativo = emSemestre(dia.data);
                const primEv = dia.eventos[0];
                return (
                  <Tooltip key={dia.data}>
                    <TooltipTrigger asChild>
                      <div
                        className={cn(
                          "rounded p-0.5 min-h-[34px] flex flex-col items-center justify-start",
                          isHoje && "ring-2 ring-indigo-400 rounded bg-indigo-50",
                          primEv && !isHoje && "bg-opacity-30 rounded",
                        )}
                        style={primEv && !isHoje ? { background: primEv.cor + "22" } : undefined}
                      >
                        <span className={cn(
                          "text-[11px] leading-tight",
                          isHoje && "text-indigo-700",
                          // Fim de semana e fora do semestre: cor suave e peso normal em vez de
                          // opacidade (a opacidade deixava o número abaixo de 4.5:1 no vidro).
                          isHoje || (!fds && ativo) ? "font-semibold" : "font-normal",
                        )} style={isHoje || (!fds && ativo) ? undefined : suave}>
                          {new Date(dia.data + "T12:00:00").getDate()}
                        </span>
                        {dia.eventos.slice(0, 2).map((ev) => (
                          <span key={ev.id} className="text-[10px] leading-none">{ev.icone}</span>
                        ))}
                      </div>
                    </TooltipTrigger>
                    {dia.eventos.length > 0 && (
                      <TooltipContent side="top" className="max-w-[180px] space-y-1">
                        {dia.eventos.map((ev) => (
                          <p key={ev.id} className="text-xs">
                            {ev.icone} {ev.titulo ?? ev.categoria}
                          </p>
                        ))}
                      </TooltipContent>
                    )}
                  </Tooltip>
                );
              })}
            </div>
            {/* Legenda dos eventos do mês */}
            {mesData.dias.some((d) => d.eventos.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
                {Array.from(
                  new Map(
                    mesData.dias.flatMap((d) => d.eventos).map((ev) => [ev.categoria, ev])
                  ).values()
                ).map((ev) => (
                  <span key={ev.categoria} className="flex items-center gap-1 text-[10px]" style={suave}>
                    <span className="w-2 h-2 rounded-full inline-block" style={{ background: ev.cor }} />
                    {ev.icone} {ev.categoria.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

// ─────────────────────────── DashboardResponsavel ────────────────────────────

type EstudanteResumo = {
  id: string; nome: string; fotoUrl: string | null;
  turmaSigla: string; cursoNome: string;
  agendaDisponivel: boolean;
  agenda: DiaAgenda[];
  ocorrencias: { resumo: OcorrenciaResumo[]; totalGeral: number };
};

type DashboardResponsavelData = {
  hoje: string; diaSemana: number;
  estudantes: EstudanteResumo[];
};

// Paleta de cores por índice de estudante (para diferenciar cartões).
// Tons 600/700: texto branco >= 4.5:1 em todo o degradê.
const STUDENT_GRADIENTS = [
  "from-indigo-600 to-violet-700",
  "from-teal-700 to-cyan-700",
  "from-rose-600 to-pink-700",
  "from-amber-700 to-orange-700",
  "from-emerald-700 to-green-700",
];

function EstudanteCard({
  estudante, diaSemana, onDarCiencia, gradientClass, className,
}: {
  estudante: EstudanteResumo;
  diaSemana: number;
  onDarCiencia: (ids: string[]) => void;
  gradientClass: string;
  className?: string;
}) {
  const [aba, setAba] = useState<"horarios" | "ocorrencias">("horarios");
  const totalSemCiencia = estudante.ocorrencias.resumo.reduce((s, r) => s + r.semCiencia, 0);

  return (
    <GlassCard className={cn("overflow-hidden", className)}>
      {/* Cabeçalho com gradiente */}
      <div className={cn("bg-gradient-to-r px-4 py-4 flex items-center gap-3 text-white", gradientClass)}>
        {estudante.fotoUrl ? (
          <img
            src={estudante.fotoUrl}
            className="w-12 h-12 rounded-full object-cover ring-2 ring-white/40 shrink-0"
          />
        ) : (
          <div className="w-12 h-12 rounded-full ring-2 ring-white/40 flex items-center justify-center shrink-0">
            <UserCircle className="w-7 h-7" aria-hidden="true" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="font-bold text-base leading-tight truncate">{estudante.nome}</p>
          <p className="text-xs truncate mt-0.5">
            {estudante.turmaSigla && estudante.cursoNome
              ? `${estudante.turmaSigla} · ${estudante.cursoNome}`
              : estudante.turmaSigla || estudante.cursoNome || "Não enturmado"}
          </p>
        </div>
        {totalSemCiencia > 0 && (
          <div className="shrink-0 border border-white/70 rounded-full px-2.5 py-1 text-xs font-semibold flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            {totalSemCiencia}
          </div>
        )}
      </div>

      {/* Abas internas */}
      <div className="flex border-b border-border bg-muted">
        <button
          type="button"
          aria-pressed={aba === "horarios"}
          onClick={() => setAba("horarios")}
          className={cn(
            "vd-foco flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border-b-2",
            aba === "horarios"
              ? "border-indigo-500 bg-muted dark:border-indigo-300 [.a11y-high-contrast_&]:border-indigo-300"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          <TableProperties className="w-3.5 h-3.5" aria-hidden="true" /> Horários
          {!estudante.agendaDisponivel && (
            <span className="text-[10px] bg-muted rounded-full px-1.5 py-0.5 text-muted-foreground ml-0.5">Em breve</span>
          )}
        </button>
        <button
          type="button"
          aria-pressed={aba === "ocorrencias"}
          onClick={() => setAba("ocorrencias")}
          className={cn(
            "vd-foco flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border-b-2",
            aba === "ocorrencias"
              ? "border-red-500 bg-muted dark:border-red-300 [.a11y-high-contrast_&]:border-red-300"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Ocorrências
          {totalSemCiencia > 0 && (
            <span className="bg-red-100 text-red-700 rounded-full px-1.5 py-0.5 text-[10px] font-bold ml-0.5">
              {totalSemCiencia}
            </span>
          )}
        </button>
      </div>

      <GlassCardContent className="pt-4 pb-4">
        {aba === "horarios" && (
          <QuadroHorariosWidget
            agenda={estudante.agenda}
            agendaDisponivel={estudante.agendaDisponivel}
            diaSemana={diaSemana}
          />
        )}
        {aba === "ocorrencias" && (
          <OcorrenciasWidget
            resumo={estudante.ocorrencias.resumo}
            podeDarCiencia
            onDarCiencia={onDarCiencia}
          />
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

function DashboardResponsavel({ user }: { user: ReturnType<typeof useAuth>["user"] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cienciaIds, setCienciaIds] = useState<string[] | null>(null);
  const [estudanteSelecionadoId, setEstudanteSelecionadoId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery<DashboardResponsavelData>({
    queryKey: ["portal-responsavel-dashboard"],
    queryFn: async () => {
      const res = await fetch(`${BASE}/api/portal-responsavel/dashboard`, { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar dashboard");
      return res.json();
    },
  });

  useEffect(() => {
    if (data?.estudantes?.[0]?.id && !estudanteSelecionadoId) {
      setEstudanteSelecionadoId(data.estudantes[0].id);
    }
  }, [data]);

  const cienciaMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${BASE}/api/portal-responsavel/ocorrencias/${id}/ciencia`, {
        method: "POST", credentials: "include",
      });
      if (!res.ok) throw new Error("Erro ao registrar ciência");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["portal-responsavel-dashboard"] }),
    onError: () => toast({ title: "Erro ao registrar ciência", variant: "destructive" }),
  });

  const darCienciaEmTodos = async (ids: string[]) => {
    for (const id of ids) await cienciaMut.mutateAsync(id);
    setCienciaIds(null);
    toast({ title: "Ciência registrada com sucesso!" });
  };

  if (isLoading) return <Carregando />;
  if (isError || !data) return <ErroPainel />;

  const { hoje, diaSemana, estudantes } = data;

  const estAtual = estudantes.find((e) => e.id === estudanteSelecionadoId) ?? estudantes[0] ?? null;
  const estIndex = estudantes.findIndex((e) => e.id === estAtual?.id);

  return (
    <div className="space-y-3.5" style={{ color: "var(--vd-texto)" }}>
      <BarraSaudacao
        avatar
        capitalizar
        titulo={`${saudacao(new Date().getHours())}, ${user?.nome ?? "Responsável"}`}
        subtitulo={<p className="hidden text-sm capitalize sm:block" style={suave}>{formatarHoje(hoje)}</p>}
      >
        {estudantes.length > 0 && (
          <Numero
            rotulo={`filho${estudantes.length !== 1 ? "s" : ""} vinculado${estudantes.length !== 1 ? "s" : ""}`}
            valor={estudantes.length}
          />
        )}
      </BarraSaudacao>

      {/* Sem dependentes vinculados */}
      {estudantes.length === 0 && (
        <GlassCard>
          <GlassCardContent className="py-14 flex flex-col items-center gap-3 text-center">
            <div className="vd-rosto w-16 h-16 rounded-full flex items-center justify-center">
              <GraduationCap className="w-8 h-8" style={suave} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium">Nenhum estudante vinculado</p>
              <p className="text-xs mt-1" style={suave}>Entre em contato com a coordenação para registrar o vínculo.</p>
            </div>
          </GlassCardContent>
        </GlassCard>
      )}

      {/* Seletor de estudante (pill nav) — visível só se houver mais de um */}
      {estudantes.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {estudantes.map((e, idx) => {
            const pendentes = e.ocorrencias.resumo.reduce((s, r) => s + r.semCiencia, 0);
            const isAtivo = e.id === estAtual?.id;
            const grad = STUDENT_GRADIENTS[idx % STUDENT_GRADIENTS.length];
            return (
              <button
                key={e.id}
                type="button"
                aria-pressed={isAtivo}
                onClick={() => setEstudanteSelecionadoId(e.id)}
                className={cn(
                  "vd-foco flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all",
                  isAtivo
                    ? `bg-gradient-to-r ${grad} text-white shadow-md`
                    : "vd-pilula",
                )}
              >
                {e.fotoUrl ? (
                  <img src={e.fotoUrl} className="w-5 h-5 rounded-full object-cover" />
                ) : (
                  <UserCircle className="w-4 h-4" style={isAtivo ? undefined : suave} aria-hidden="true" />
                )}
                <span className="truncate max-w-[120px]">{e.nome.split(" ")[0]}</span>
                {pendentes > 0 && (
                  <span className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                    isAtivo ? "border border-white/70 text-white" : "bg-red-100 text-red-700",
                  )}>
                    {pendentes}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {estudantes.length > 0 && (
        <div className={grade}>
          {/* Cartão do estudante selecionado */}
          {estAtual && (
            <EstudanteCard
              key={estAtual.id}
              estudante={estAtual}
              diaSemana={diaSemana}
              onDarCiencia={setCienciaIds}
              gradientClass={STUDENT_GRADIENTS[estIndex % STUDENT_GRADIENTS.length]}
              className="min-[860px]:col-span-7"
            />
          )}

          {/* Calendário do mês */}
          <CalendarioMesWidget hoje={hoje} className="min-[860px]:col-span-5" />

          {/* Comunicados & Cardápio */}
          <BlocoComunicados perfil="responsaveis" rotulo />
        </div>
      )}

      {/* Dialog de ciência */}
      <Dialog open={cienciaIds !== null} onOpenChange={() => setCienciaIds(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dar ciência nas ocorrências</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Você está prestes a confirmar ciência em {cienciaIds?.length ?? 0} ocorrência{(cienciaIds?.length ?? 0) !== 1 ? "s" : ""}.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setCienciaIds(null)}>Cancelar</Button>
            <Button onClick={() => cienciaIds && darCienciaEmTodos(cienciaIds)} disabled={cienciaMut.isPending}>
              {cienciaMut.isPending ? "Registrando..." : "Confirmar ciência"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────── DashboardSuperAdmin ─────────────────────────────

type AdminDashboardEscola = {
  id: string; nome: string; sigla: string; plano: string;
  ativo: boolean; signingPublicKey: string | null;
  semJwt: boolean; semAdmin: boolean;
};
type AdminDashboardData = {
  kpis: {
    totalEscolas: number; escolasAtivas: number;
    totalUsuarios: number; semJwt: number;
    porPlano: Record<string, number>;
  };
  escolas: AdminDashboardEscola[];
};

function PlanoLabel({ plano }: { plano: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    basico: { label: "Básico", cls: "bg-secondary text-secondary-foreground" },
    pro: { label: "Pro", cls: "bg-blue-100 text-blue-700" },
    enterprise: { label: "Enterprise", cls: "bg-violet-100 text-violet-700" },
  };
  const v = map[plano] ?? { label: plano, cls: "bg-muted text-muted-foreground" };
  return <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", v.cls)}>{v.label}</span>;
}

function DashboardSuperAdmin() {
  const { data, isLoading, isError } = useQuery<AdminDashboardData>({
    queryKey: ["admin-dashboard"],
    queryFn: () => fetchJson(`${BASE}/api/admin/dashboard`),
    staleTime: 60_000,
  });

  if (isLoading) return <Carregando />;
  if (isError || !data) return <ErroPainel />;

  const { kpis, escolas } = data;
  const escolasAlerta = escolas.filter((e) => e.ativo && (e.semJwt || e.semAdmin));

  return (
    <div className="space-y-3.5" style={{ color: "var(--vd-texto)" }}>
      {/* Título e KPIs */}
      <BarraSaudacao
        titulo="Plataforma"
        subtitulo={<p className="mt-1 text-sm" style={suave}>Visão geral do ambiente SaaS.</p>}
      >
        <Numero rotulo="Escolas ativas" valor={kpis.escolasAtivas} Icone={School} cor={COR_ICONE.primaria} />
        <Numero rotulo="Usuários total" valor={kpis.totalUsuarios} Icone={Users} cor={COR_ICONE.violeta} />
        <Numero
          rotulo="Sem chave JWT"
          valor={kpis.semJwt}
          Icone={ShieldAlert}
          cor={kpis.semJwt > 0 ? COR_ICONE.ambar : COR_ICONE.verde}
        />
        <Numero
          rotulo="Por plano"
          valor={Object.entries(kpis.porPlano).map(([p, n]) => `${n} ${p}`).join(" · ") || "—"}
          Icone={Building}
          cor={COR_ICONE.azul}
          texto
        />
      </BarraSaudacao>

      <div className={grade}>
        {/* Alertas */}
        {escolasAlerta.length > 0 && (
          <GlassCard className="p-2 min-[860px]:col-span-12">
            <div className={cn(avisoAtencao, "flex items-start gap-3")}>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <span className="font-semibold">{escolasAlerta.length} escola{escolasAlerta.length !== 1 ? "s" : ""} precisam de atenção: </span>
                {escolasAlerta.map((e) => e.nome).join(", ")}
              </div>
            </div>
          </GlassCard>
        )}

        {/* Lista de escolas */}
        <GlassCard className="min-[860px]:col-span-12">
          <GlassCardHeader>
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] leading-none">Escolas</h2>
          </GlassCardHeader>
          <GlassCardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {escolas.map((escola) => (
                // Inativa: borda tracejada (o chip "Inativa" já diz o estado); sem opacidade, que
                // deixava nome, sigla e chips abaixo de 4.5:1.
                <div key={escola.id} className={cn("vd-bloco p-4", !escola.ativo && "border-dashed!")}>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{escola.nome}</p>
                      <p className="text-xs" style={suave}>{escola.sigla}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <PlanoLabel plano={escola.plano} />
                      {!escola.ativo && (
                        <span className="text-[10px] bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full">Inativa</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className={cn(
                      "flex items-center gap-1 px-2 py-1 rounded-md",
                      escola.semJwt ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700",
                    )}>
                      <KeyRound className="w-3 h-3" aria-hidden="true" />
                      {escola.semJwt ? "Sem JWT" : "JWT OK"}
                    </span>
                    <span className={cn(
                      "flex items-center gap-1 px-2 py-1 rounded-md",
                      escola.semAdmin ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700",
                    )}>
                      <UserPlus className="w-3 h-3" aria-hidden="true" />
                      {escola.semAdmin ? "Sem admin" : "Admin OK"}
                    </span>
                  </div>
                </div>
              ))}
              {escolas.length === 0 && (
                <p className="text-sm col-span-full py-6 text-center" style={suave}>Nenhuma escola cadastrada.</p>
              )}
            </div>
          </GlassCardContent>
        </GlassCard>
      </div>
    </div>
  );
}

// ─────────────────────────── DashboardAdmin ──────────────────────────────────

function DashboardAdmin() {
  const { data: stats, isLoading } = useGetStats();
  const { data: hojeData } = useQuery<{ hoje: string }>({
    queryKey: ["servidor-hoje"],
    queryFn: () => fetchJson(`${BASE}/api/hoje`),
    staleTime: 60 * 60 * 1000,
  });
  const hojeServer = hojeData?.hoje ?? new Date().toISOString().slice(0, 10);
  const coveragePercentage = stats?.totalEstudantes
    ? Math.round((stats.comFoto / stats.totalEstudantes) * 100)
    : 0;

  if (isLoading) return <Carregando />;

  return (
    <div className="space-y-3.5" style={{ color: "var(--vd-texto)" }}>
      {/* O banner some quando dispensado: o vidro em volta some junto (:empty). */}
      <div className="vd-glass overflow-hidden empty:hidden [&>[role=alert]]:mb-0 [&>[role=alert]]:rounded-none [&>[role=alert]]:border-0">
        <LgpdBanner />
      </div>

      {/* Título e números */}
      <BarraSaudacao
        titulo="Painel"
        subtitulo={<p className="mt-1 text-sm" style={suave}>Visão geral do sistema de registros.</p>}
        numerosClassName="grid w-full grid-cols-2 gap-2.5 min-[640px]:grid-cols-3 min-[1100px]:grid-cols-6"
      >
        <Numero rotulo="Estudantes" valor={stats?.totalEstudantes ?? 0} Icone={Users} cor={COR_ICONE.primaria} />
        <Numero rotulo="Cursos" valor={stats?.totalCursos ?? 0} Icone={BookOpen} cor={COR_ICONE.violeta} />
        <Numero rotulo="Turmas" valor={stats?.totalTurmas ?? 0} Icone={Building} cor={COR_ICONE.ambar} />
        <Numero rotulo="Turnos" valor={stats?.totalTurnos ?? 0} Icone={Clock} cor={COR_ICONE.azul} />
        <Numero rotulo="Com Foto" valor={stats?.comFoto ?? 0} Icone={Camera} cor={COR_ICONE.verde} />
        <Numero rotulo="Professores" valor={stats?.porPapel?.professores ?? 0} Icone={GraduationCap} cor={COR_ICONE.primaria} />
        <Numero rotulo="Supervisores" valor={stats?.porPapel?.supervisores ?? 0} Icone={ClipboardCheck} cor={COR_ICONE.violeta} />
        <Numero rotulo="Coordenadores" valor={stats?.porPapel?.coordenadores ?? 0} Icone={Compass} cor={COR_ICONE.ambar} />
        <Numero rotulo="Equipe gestora" valor={stats?.porPapel?.equipeGestora ?? 0} Icone={ShieldCheck} cor={COR_ICONE.azul} />
        <Numero rotulo="Secretaria" valor={stats?.porPapel?.secretaria ?? 0} Icone={FileText} cor={COR_ICONE.verde} />
        <Numero rotulo="Administrativo" valor={stats?.porPapel?.administrativo ?? 0} Icone={Briefcase} cor={COR_ICONE.primaria} />
      </BarraSaudacao>

      <div className={grade}>
        <GlassCard className="min-[860px]:col-span-7">
          <GlassCardHeader>
            <GlassCardTitle className="flex items-center gap-2">
              <Camera className="w-4 h-4" aria-hidden="true" /> Cobertura Fotográfica
            </GlassCardTitle>
          </GlassCardHeader>
          <GlassCardContent className="space-y-4 pt-2">
            <div className="flex items-center justify-between text-sm">
              <span style={suave}>Progresso geral</span>
              <span className="font-medium text-primary">{coveragePercentage}% concluído</span>
            </div>
            <Progress value={coveragePercentage} className="h-3 bg-muted" />
            <p className="text-sm" style={suave}>
              {stats?.semFoto
                ? `Faltam fotos de ${stats.semFoto} estudante${stats.semFoto !== 1 ? "s" : ""} no sistema.`
                : "Todos os estudantes possuem foto."}
            </p>
          </GlassCardContent>
        </GlassCard>
        <CalendarioMesWidget hoje={hojeServer} className="min-[860px]:col-span-5" />
        <BlocoComunicados perfil="todos" />
      </div>
    </div>
  );
}

// ─────────────────────────── export default ──────────────────────────────────

export default function Dashboard() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const isSuperAdmin = useHasPermission("admin-escolas:manage");
  const isAdmin = useHasPermission("usuarios:manage") || useHasPermission("roles:manage");
  const roles = user?.roles ?? [];
  const isEstudante = roles.includes("estudante");
  const isPaiResponsavel = roles.includes("pai_responsavel");

  // Perfis de portal sem admin/super-admin: redirecionar ao portal correto
  const portalHome = roles.includes("professor") ? "/portal-professor"
    : roles.includes("coordenador") ? "/portal-coordenador"
    : roles.includes("equipe_gestora") ? "/portal-gestora"
    : roles.includes("secretaria") ? "/portal-secretaria"
    : null;

  if (!isSuperAdmin && !isAdmin && portalHome) {
    setLocation(portalHome);
    return null;
  }

  if (isSuperAdmin) return <DashboardSuperAdmin />;
  if (isEstudante) return <DashboardEstudante user={user} />;
  if (isPaiResponsavel) return <DashboardResponsavel user={user} />;
  return <DashboardAdmin />;
}
