import { GlassCard, GlassPanel, StatTile } from "@/components/vidro/glass";
import { AvisosWidget } from "@/components/avisos-widget";
import { CardapioWidget } from "@/components/cardapio-widget";
import { saudacao } from "@/pages/portal-professor/painel-helpers";
import { GraduationCap, UserCircle, Users } from "lucide-react";

// ── Tipos do Portal do Responsável ────────────────────────────────────────────

export type EstudanteInfo = {
  id: string; nome: string | null; registro: string | null; fotoUrl: string | null;
  turmaId: string | null; turmaSigla: string | null; turmaDescricao: string | null;
  cursoNome: string | null; moduloMenor: boolean | null;
  turnos: { id: string; nome: string }[];
};

export type PortalMe = {
  usuario: { id: string; nome: string | null; fotoUrl: string | null };
  estudantes: EstudanteInfo[];
};

// ── Layout G ──────────────────────────────────────────────────────────────────

export const suave = { color: "var(--vd-texto-suave)" } as const;
export const grade = "grid grid-cols-1 gap-3.5 min-[860px]:grid-cols-12";

/** Aviso de sucesso (cor de significado), legível no vidro claro e escuro. */
export const avisoSucesso =
  "flex items-center gap-2 text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2 dark:text-green-100 dark:bg-green-950/50 dark:border-green-800";

/** Caixa tracejada verde (estado do cartão semestral); no alto contraste, sempre a versão escura. */
export const caixaVerde =
  "rounded-xl border border-dashed border-green-300 bg-green-50/50 p-6 text-center flex flex-col gap-2 items-center dark:border-green-700 dark:bg-green-950/40 [.a11y-high-contrast_&]:border-green-700 [.a11y-high-contrast_&]:bg-green-950/40";
export const caixaVerdeIcone = "w-8 h-8 text-green-600 dark:text-green-300 [.a11y-high-contrast_&]:text-green-300";
export const caixaVerdeTitulo = "text-sm font-medium text-green-800 dark:text-green-100 [.a11y-high-contrast_&]:text-green-100";

export function BarraSaudacao({ usuario, estudantes }: { usuario: PortalMe["usuario"]; estudantes: number }) {
  const ola = saudacao(new Date().getHours());

  return (
    <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-[18px]">
      <div className="flex min-w-0 items-center gap-4">
        {usuario.fotoUrl ? (
          <img src={usuario.fotoUrl} alt="Foto" className="h-14 w-14 flex-shrink-0 rounded-full border-2 border-primary/30 object-cover" />
        ) : (
          <div className="vd-rosto flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full">
            <UserCircle className="h-7 w-7" style={suave} />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight">{`${ola}, ${usuario.nome ?? "Responsável"}`}</h1>
          {estudantes === 0 && (
            <p className="flex items-center gap-1.5 text-sm" style={suave}>
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Nenhum estudante vinculado
            </p>
          )}
        </div>
      </div>
      {estudantes > 0 && (
        <div className="flex flex-wrap gap-2.5">
          <div className="vd-bloco min-w-[110px] px-3.5 py-2.5">
            <StatTile
              valor={estudantes}
              rotulo={`estudante${estudantes !== 1 ? "s" : ""} vinculado${estudantes !== 1 ? "s" : ""}`}
            />
          </div>
        </div>
      )}
    </GlassPanel>
  );
}

/** Cabeçalho do bloco de cada filho (dentro do gatilho do accordion). */
export function CabecalhoEstudante({ est }: { est: EstudanteInfo }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 pr-2">
      {est.fotoUrl ? (
        <img
          src={est.fotoUrl}
          alt="Foto"
          className="h-10 w-10 flex-shrink-0 rounded-full border-2 border-primary/20 object-cover"
        />
      ) : (
        <div className="vd-rosto flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full">
          <GraduationCap className="h-4 w-4" style={suave} />
        </div>
      )}
      <div className="min-w-0 text-left">
        <p className="truncate text-base font-semibold">{est.nome ?? "Estudante"}</p>
        <p className="truncate text-xs" style={suave}>
          {est.turmaSigla ? `${est.turmaSigla} · ` : ""}{est.cursoNome ?? "Não enturmado"}
        </p>
      </div>
    </div>
  );
}

/** Avisos e cardápio, abaixo dos filhos, como antes. */
export function BlocoComunicados() {
  return (
    <div className={grade}>
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <AvisosWidget perfil="pai_responsavel" limite={5} />
      </GlassCard>
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <CardapioWidget />
      </GlassCard>
    </div>
  );
}
