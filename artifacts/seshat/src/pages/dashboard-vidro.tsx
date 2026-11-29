import type { ComponentType, ReactNode } from "react";
import { GlassCard, GlassPanel, StatTile } from "@/components/vidro/glass";
import { AvisosWidget } from "@/components/avisos-widget";
import { CardapioWidget } from "@/components/cardapio-widget";
import { cn } from "@/lib/utils";
import { AlertTriangle, UserCircle } from "lucide-react";

// ── Layout G do painel geral (/) ──────────────────────────────────────────────

export const suave = { color: "var(--vd-texto-suave)" } as const;
export const grade = "grid grid-cols-1 gap-3.5 min-[860px]:grid-cols-12";

/** Cores de significado dos ícones dos números, legíveis no vidro claro, escuro e no alto contraste. */
export const COR_ICONE = {
  primaria: "bg-primary/10 text-primary",
  violeta: "bg-violet-500/15 text-violet-700 dark:text-violet-200 [.a11y-high-contrast_&]:text-violet-200",
  ambar: "bg-amber-500/15 text-amber-800 dark:text-amber-200 [.a11y-high-contrast_&]:text-amber-200",
  verde: "bg-green-500/15 text-green-800 dark:text-green-200 [.a11y-high-contrast_&]:text-green-200",
  azul: "bg-blue-500/15 text-blue-800 dark:text-blue-200 [.a11y-high-contrast_&]:text-blue-200",
} as const;

/** Aviso com cor de significado (atenção), legível no vidro claro e escuro e no alto contraste. */
export const avisoAtencao =
  "rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100 [.a11y-high-contrast_&]:border-amber-800 [.a11y-high-contrast_&]:bg-amber-950/50 [.a11y-high-contrast_&]:text-amber-100";

/** Barra de saudação (GlassPanel): o h1 da tela, a linha de apoio e os números à direita. */
export function BarraSaudacao({ titulo, subtitulo, avatar = false, capitalizar = false, numerosClassName, children }: {
  titulo: string; subtitulo?: ReactNode; avatar?: boolean; capitalizar?: boolean;
  /** Troca o layout padrão dos números (flex-wrap) — ex.: grade em largura total quando são muitos. */
  numerosClassName?: string; children?: ReactNode;
}) {
  return (
    <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-[18px]">
      <div className="flex min-w-0 items-center gap-4">
        {avatar && (
          <div className="vd-rosto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full">
            <UserCircle className="h-7 w-7" style={suave} aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className={cn("text-2xl font-bold leading-tight", capitalizar && "capitalize")}>{titulo}</h1>
          {subtitulo}
        </div>
      </div>
      {children && <div className={numerosClassName ?? "flex flex-wrap gap-2.5"}>{children}</div>}
    </GlassPanel>
  );
}

/** Número da tela num bloco: ícone com cor de significado + StatTile (ou texto curto). */
export function Numero({ rotulo, valor, Icone, cor, texto = false }: {
  rotulo: string; valor: ReactNode;
  Icone?: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  cor?: string; texto?: boolean;
}) {
  return (
    <div className="vd-bloco flex min-w-[120px] items-center gap-3 px-3.5 py-2.5">
      {Icone && (
        <span className={cn("shrink-0 rounded-lg p-2", cor)}>
          <Icone className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      {texto ? (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-bold">{valor}</span>
          <span className="text-xs" style={suave}>{rotulo}</span>
        </div>
      ) : (
        <StatTile valor={valor} rotulo={rotulo} />
      )}
    </div>
  );
}

/** Avisos e cardápio, cada um num cartão de 12 colunas; o rótulo só onde a tela já o mostrava. */
export function BlocoComunicados({ perfil, rotulo = false }: { perfil: string; rotulo?: boolean }) {
  return (
    <>
      {rotulo && (
        <div className="flex items-center gap-2 pt-1 min-[860px]:col-span-12">
          <span className="vd-glass px-3 py-1 text-xs font-semibold uppercase tracking-wider">Comunicados &amp; Cardápio</span>
          <div className="h-px flex-1" style={{ background: "var(--vd-divisor)" }} />
        </div>
      )}
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <AvisosWidget perfil={perfil} limite={5} />
      </GlassCard>
      <GlassCard className="p-2 min-[860px]:col-span-12">
        <CardapioWidget />
      </GlassCard>
    </>
  );
}

/** Estados de carregamento e erro sobre o vidro. */
export function Carregando() {
  return (
    <div className="space-y-3.5 animate-pulse">
      <GlassPanel className="h-20" />
      <div className={grade}>
        <GlassPanel className="h-48 min-[860px]:col-span-7" />
        <GlassPanel className="h-48 min-[860px]:col-span-5" />
      </div>
    </div>
  );
}

export function ErroPainel() {
  return (
    <GlassPanel className="flex flex-col items-center gap-2 p-8">
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <p className="text-sm text-destructive">Não foi possível carregar o dashboard.</p>
    </GlassPanel>
  );
}
