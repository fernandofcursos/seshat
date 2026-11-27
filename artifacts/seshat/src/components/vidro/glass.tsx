import * as React from "react";

import { cn } from "@/lib/utils";
import { useMovimentoPermitido } from "@/lib/tema-vidro";

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlight?: boolean;
}

const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, spotlight = false, onPointerMove, ...props }, ref) => {
    const movimento = useMovimentoPermitido();
    const ativo = spotlight && movimento;

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      onPointerMove?.(e);
      if (!ativo || e.pointerType !== "mouse") return;
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--vd-x", `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty("--vd-y", `${e.clientY - rect.top}px`);
    };

    return (
      <div
        ref={ref}
        className={cn("vd-glass", ativo && "vd-spotlight", className)}
        onPointerMove={handlePointerMove}
        {...props}
      />
    );
  }
);
GlassCard.displayName = "GlassCard";

const GlassCardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col space-y-1.5 p-5 pb-2", className)}
    {...props}
  />
));
GlassCardHeader.displayName = "GlassCardHeader";

const GlassCardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-[13px] font-semibold uppercase tracking-[0.08em] leading-none",
      className
    )}
    {...props}
  />
));
GlassCardTitle.displayName = "GlassCardTitle";

const GlassCardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-5 pt-0", className)} {...props} />
));
GlassCardContent.displayName = "GlassCardContent";

const GlassPanel = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("vd-glass p-4", className)} {...props} />
));
GlassPanel.displayName = "GlassPanel";

function StatTile({ valor, rotulo }: { valor: React.ReactNode; rotulo: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="vd-mono text-[26px] font-bold leading-none">{valor}</span>
      <span className="text-xs" style={{ color: "var(--vd-texto-suave)" }}>
        {rotulo}
      </span>
    </div>
  );
}

export {
  GlassCard,
  GlassCardHeader,
  GlassCardTitle,
  GlassCardContent,
  GlassPanel,
  StatTile,
};
