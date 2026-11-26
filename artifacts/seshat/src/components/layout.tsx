import { useLayoutEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/auth";
import { Acessibilidade } from "@/components/acessibilidade";
import { StatusPill } from "@/components/status-pill";
import { LgpdConsentModal } from "@/components/lgpd-consent-modal";
import { useLGPD } from "@/hooks/use-lgpd";
import { useNavGroups } from "@/components/navegacao/use-nav-groups";
import { AuroraBackground } from "@/components/vidro/aurora-background";
import { GlassPanel } from "@/components/vidro/glass";
import { CommandSearch } from "@/components/vidro/command-search";
import { Dock } from "@/components/vidro/dock";
import { montarAtalhos } from "@/components/vidro/dock-config";
import { ModulosDialog } from "@/components/vidro/modulos-dialog";
import { Marca } from "@/components/vidro/marca";
import { MenuUsuario } from "@/components/vidro/menu-usuario";
import { FolhaLeitura } from "@/components/vidro/folha-leitura";
import { rotaMigrada } from "@/components/vidro/migracao";

export default function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user } = useAuth();
  const { groups, portalHomeUrl, isActive, isPortalOnlyUser } = useNavGroups();
  const { hasPendingConsents } = useLGPD(user?.id ?? null);
  const [lgpdModalOpen, setLgpdModalOpen] = useState(false);
  const [modulosOpen, setModulosOpen] = useState(false);

  // Sinaliza que há dock na tela (o banner de instalação, montado fora do Layout, sobe acima dele).
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    raiz.dataset.vdDock = "";
    return () => {
      delete raiz.dataset.vdDock;
    };
  }, []);

  // Início: portal para quem só tem papel de portal; Dashboard "/" para admin (mesma regra da antiga sidebar).
  const perfilAtivo =
    user?.allRoles?.find((r) => r.id === user.activeRoleId)?.nome ?? user?.roles?.[0];
  const atalhos = montarAtalhos({
    groups,
    inicioHref: isPortalOnlyUser ? portalHomeUrl : "/",
    perfil: perfilAtivo,
  });

  return (
    <div className="relative min-h-screen w-full">
      <AuroraBackground />

      {/* top 0 + padding da área segura: o vidro fica abaixo do entalhe sem cobrir o conteúdo. */}
      <header
        className="sticky top-0 z-30 px-2 md:px-4"
        style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top))" }}
      >
        <GlassPanel className="mx-auto flex max-w-7xl items-center gap-2 p-2">
          <Marca href={isPortalOnlyUser ? portalHomeUrl : "/"} />
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <CommandSearch groups={groups} />
          </div>
          <div className="hidden flex-1 sm:block" />
          {hasPendingConsents && (
            <button
              onClick={() => setLgpdModalOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-50 px-2.5 py-1 text-[10px] font-medium text-amber-800 hover:bg-amber-100 transition-colors"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75 animate-ping" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
              </span>
              <span>LGPD pendente</span>
            </button>
          )}
          {/* fundo sólido: as cores da pílula foram feitas para fundo claro, não para o vidro */}
          <span className="shrink-0 rounded-full bg-background">
            <StatusPill />
          </span>
          <Acessibilidade />
          <MenuUsuario />
        </GlassPanel>
      </header>

      <main
        id="conteudo-principal"
        className="mx-auto w-full max-w-7xl px-2 pt-4 animate-in fade-in duration-300 md:px-4"
        style={{ paddingBottom: "calc(var(--vd-dock-altura) + 24px + env(safe-area-inset-bottom))" }}
      >
        {rotaMigrada(location) ? children : <FolhaLeitura>{children}</FolhaLeitura>}
      </main>

      <Dock atalhos={atalhos} isActive={isActive} onTodosModulos={() => setModulosOpen(true)} />
      <ModulosDialog open={modulosOpen} onOpenChange={setModulosOpen} groups={groups} />
      <LgpdConsentModal userId={user?.id ?? null} open={lgpdModalOpen} onOpenChange={setLgpdModalOpen} />
    </div>
  );
}
