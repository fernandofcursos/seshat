import { Badge } from "@/components/ui/badge";
import {
  GlassCard, GlassCardContent, GlassCardHeader, GlassCardTitle, GlassPanel, StatTile,
} from "@/components/vidro/glass";
import { AvisosWidget } from "@/components/avisos-widget";
import { CardapioWidget } from "@/components/cardapio-widget";
import { saudacao } from "@/pages/portal-professor/painel-helpers";
import { BookOpen, GraduationCap, HeartHandshake, UserCircle } from "lucide-react";

// ── Tipos do Portal do Estudante ──────────────────────────────────────────────

export type PortalMe = {
  usuario: {
    id: string; nome: string | null; codigoAcesso: string;
    dataNascimento: string | null; fotoUrl: string | null; isMaior: boolean;
  };
  matriculas: Array<{
    id: string; turmaId: string; turmaSigla: string; turmaDescricao: string;
    cursoId: string; cursoNome: string; moduloMenor: boolean;
    turnoId: string | null; turnoNome: string | null;
    registro: string; ano: number; semestre: number;
  }>;
  disciplinas: Array<{
    disciplinaOfertaId: string; disciplinaNome: string;
    cursoNome: string; turnoNome: string;
  }>;
};

type SoeAtendimento = {
  id: string; dataAtendimento: string; tipo: string;
  motivo: string; status: string;
};

type SoeAcao = {
  id: string; titulo: string; prazo?: string; status: string;
};

export type SoePortalAtendimentos = {
  atendimentos: SoeAtendimento[];
};

export type SoePortalAcoes = {
  acoes: SoeAcao[];
};

export type PlanoAee = {
  id: string; objetivos: string; estrategias: string; avaliacao: string;
  prazo: string; status: string; ano: number; semestre: number;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

export function formatarData(iso: string | null) {
  if (!iso) return "—";
  const [a, m, d] = iso.substring(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function calcularIdade(dataNascimento: string | null): number | null {
  if (!dataNascimento) return null;
  const hoje = new Date();
  const nasc  = new Date(dataNascimento);
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

// ── Layout G ──────────────────────────────────────────────────────────────────

export const suave = { color: "var(--vd-texto-suave)" } as const;
export const grade = "grid grid-cols-1 gap-3.5 min-[860px]:grid-cols-12";

/** Aviso com cor de significado (informação), legível no vidro claro e escuro. */
export const avisoInfo =
  "rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100";

export function BarraSaudacao({ usuario, aguardandoCiencia, disciplinas }: {
  usuario: PortalMe["usuario"]; aguardandoCiencia: number; disciplinas: number;
}) {
  const ola = saudacao(new Date().getHours());
  const idade = calcularIdade(usuario.dataNascimento);

  return (
    <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-[18px]">
      <div className="flex min-w-0 items-center gap-4">
        {usuario.fotoUrl ? (
          <img src={usuario.fotoUrl} alt="Foto" className="h-16 w-16 flex-shrink-0 rounded-full border-2 border-primary/30 object-cover" />
        ) : (
          <div className="vd-rosto flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-full">
            <UserCircle className="h-8 w-8" style={suave} />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight">{`${ola}, ${usuario.nome ?? "Estudante"}`}</h1>
          <p className="text-sm" style={suave}>Código: {usuario.codigoAcesso}</p>
          {usuario.dataNascimento && (
            <p className="text-xs" style={suave}>
              Nascimento: {formatarData(usuario.dataNascimento)}
              {idade !== null && ` (${idade} anos)`}
              {!usuario.isMaior && (
                <Badge variant="outline" className="ml-2 text-xs">Menor de idade</Badge>
              )}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <div className="vd-bloco min-w-[110px] px-3.5 py-2.5">
          <StatTile valor={disciplinas} rotulo="disciplinas" />
        </div>
        {/* Dar ciência é só para maiores de idade: o número não vale para o menor. */}
        {usuario.isMaior && (
          <div className="vd-bloco min-w-[110px] px-3.5 py-2.5">
            <StatTile valor={aguardandoCiencia} rotulo="aguardando ciência" />
          </div>
        )}
      </div>
    </GlassPanel>
  );
}

export function BlocoEnturmacao({ matriculas, disciplinas }: {
  matriculas: PortalMe["matriculas"]; disciplinas: PortalMe["disciplinas"];
}) {
  return (
    <>
      <GlassCard className={disciplinas.length > 0 ? "min-[860px]:col-span-7" : "min-[860px]:col-span-12"}>
        <GlassCardHeader>
          <GlassCardTitle className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" aria-hidden="true" /> Minha enturmação
          </GlassCardTitle>
        </GlassCardHeader>
        <GlassCardContent className="flex flex-col gap-3">
          {matriculas.length === 0 ? (
            <p className="text-sm" style={suave}>Nenhuma enturmação ativa.</p>
          ) : (
            matriculas.map((mat) => (
              <div key={mat.id} className="vd-bloco flex flex-col gap-2 p-3.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  {mat.cursoNome}
                  {mat.moduloMenor && <Badge variant="outline" className="text-xs">Módulo menor</Badge>}
                </p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                  <div><span className="text-xs" style={suave}>Turma:</span> {mat.turmaSigla}</div>
                  <div><span className="text-xs" style={suave}>Turno:</span> {mat.turnoNome ?? "—"}</div>
                  <div><span className="text-xs" style={suave}>Registro:</span> {mat.registro}</div>
                  <div><span className="text-xs" style={suave}>Período:</span> {mat.semestre}º sem. / {mat.ano}</div>
                </div>
              </div>
            ))
          )}
        </GlassCardContent>
      </GlassCard>

      {disciplinas.length > 0 && (
        <GlassCard className="min-[860px]:col-span-5">
          <GlassCardHeader>
            <GlassCardTitle>Disciplinas cursadas</GlassCardTitle>
          </GlassCardHeader>
          <GlassCardContent className="flex flex-wrap gap-2">
            {disciplinas.map((d) => (
              <Badge key={d.disciplinaOfertaId} variant="secondary" className="max-w-full whitespace-normal text-xs">
                {d.disciplinaNome} · {d.cursoNome} · {d.turnoNome}
              </Badge>
            ))}
          </GlassCardContent>
        </GlassCard>
      )}
    </>
  );
}

export function BlocoSoe({ atendimentos, acoes }: {
  atendimentos: SoePortalAtendimentos | undefined; acoes: SoePortalAcoes | undefined;
}) {
  return (
    <GlassCard className="min-[860px]:col-span-12">
      <GlassCardHeader>
        <GlassCardTitle className="flex items-center gap-2">
          <HeartHandshake className="h-4 w-4" aria-hidden="true" /> SOE
        </GlassCardTitle>
      </GlassCardHeader>
      <GlassCardContent className="space-y-3">
        <div className={avisoInfo}>
          Seus dados são protegidos conforme a LGPD, ISO 27001 e normativos da SEDF.
          Para dúvidas, procure a orientadora educacional.
        </div>
        <h4 className="text-sm font-semibold">Meus atendimentos</h4>
        {(atendimentos?.atendimentos?.length ?? 0) === 0 ? (
          <p className="text-sm" style={suave}>Nenhum atendimento registrado.</p>
        ) : (
          <ul>
            {atendimentos?.atendimentos.map((a) => (
              <li key={a.id} className="vd-divisor flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{a.dataAtendimento} · {a.tipo}</p>
                  <p className="text-xs" style={suave}>{a.motivo}</p>
                </div>
                <Badge variant="secondary">{a.status.replace(/_/g, " ")}</Badge>
              </li>
            ))}
          </ul>
        )}
        {(acoes?.acoes?.length ?? 0) > 0 && (
          <>
            <h4 className="pt-1 text-sm font-semibold">Minhas ações</h4>
            <ul>
              {acoes?.acoes.map((a) => (
                <li key={a.id} className="vd-divisor flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{a.titulo}</p>
                    {a.prazo && <p className="text-xs" style={suave}>Prazo: {a.prazo}</p>}
                  </div>
                  <Badge variant={a.status === "concluida" ? "default" : "secondary"}>
                    {a.status.replace(/_/g, " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

export function BlocoPlanoAee({ plano }: { plano: PlanoAee | null }) {
  return (
    <GlassCard className="min-[860px]:col-span-12">
      <GlassCardHeader>
        <GlassCardTitle className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4" aria-hidden="true" /> Plano AEE
        </GlassCardTitle>
      </GlassCardHeader>
      <GlassCardContent>
        {!plano ? (
          <div className="py-8 text-center text-sm" style={suave}>
            <GraduationCap className="mx-auto mb-2 h-8 w-8 opacity-60" aria-hidden="true" />
            <p>Nenhum Plano de AEE ativo no momento.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className={avisoInfo}>
              Plano elaborado pela Sala de Recursos Generalista · {plano.ano}/{plano.semestre}º semestre
            </div>
            <div className="grid grid-cols-1 gap-3 min-[860px]:grid-cols-3">
            {[
              ["Objetivos", plano.objetivos],
              ["Estratégias", plano.estrategias],
              ["Avaliação", plano.avaliacao],
            ].map(([rotulo, texto]) => (
              <div key={rotulo} className="vd-bloco p-3.5">
                <p className="mb-1 text-xs font-semibold uppercase" style={suave}>{rotulo}</p>
                <p className="text-sm">{texto}</p>
              </div>
            ))}
            </div>
            <p className="text-xs" style={suave}>Prazo: {plano.prazo}</p>
          </div>
        )}
      </GlassCardContent>
    </GlassCard>
  );
}

export function BlocoComunicados() {
  return (
    <>
      <div className="flex items-center gap-2 pt-1 min-[860px]:col-span-12">
        <span className="vd-glass px-3 py-1 text-xs font-semibold uppercase tracking-wider">Comunicados & Cardápio</span>
        <div className="h-px flex-1" style={{ background: "var(--vd-divisor)" }} />
      </div>
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <AvisosWidget perfil="estudantes" limite={5} />
      </GlassCard>
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <CardapioWidget />
      </GlassCard>
    </>
  );
}
