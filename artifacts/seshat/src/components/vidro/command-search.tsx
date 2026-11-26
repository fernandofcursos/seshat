import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GlassPanel } from "@/components/vidro/glass";
import { filtrarGrupos } from "@/lib/filtrar-rotas";
import { chaveItem, type NavGroup, type NavItem } from "@/components/navegacao/use-nav-groups";

function emCampoDeTexto(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable || (el.getAttribute("contenteditable") !== null && el.getAttribute("contenteditable") !== "false");
}

export function CommandSearch({ groups }: { groups: NavGroup[] }) {
  const [open, setOpen] = useState(false);
  const [termo, setTermo] = useState("");
  const [, navigate] = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      if (emCampoDeTexto(e.target)) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const mudar = (v: boolean) => {
    setOpen(v);
    if (!v) setTermo("");
  };
  const ir = (href: string) => {
    mudar(false);
    navigate(href);
  };

  const filtrados = filtrarGrupos(groups, termo);
  // value único por item (o cmdk trava a seta em valores repetidos); navega para o href.
  const renderItens = (items: NavItem[], g: NavGroup, sub?: string) =>
    items.map((item) => {
      const chave = chaveItem(g.label, sub, item);
      return (
        <CommandItem key={chave} value={chave} onSelect={() => ir(item.href)}>
          <item.icon style={{ color: g.color }} aria-hidden />
          <span className="ml-2">{item.name}</span>
        </CommandItem>
      );
    });

  return (
    <>
      <GlassPanel className="p-0">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="vd-foco flex w-full items-center gap-2 rounded-[inherit] px-3 py-2 text-sm"
        >
          <Search className="h-4 w-4" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-left">Buscar tela…</span>
          <kbd className="vd-mono hidden rounded border px-1.5 text-xs sm:inline">Ctrl K</kbd>
        </button>
      </GlassPanel>
      <Dialog open={open} onOpenChange={mudar}>
        <DialogContent className="overflow-hidden p-0">
          <DialogTitle className="sr-only">Buscar tela</DialogTitle>
          <DialogDescription className="sr-only">Digite para filtrar as telas e pressione Enter para abrir.</DialogDescription>
          {/* shouldFilter desligado: filtrarGrupos é a única fonte de verdade (sem acento). */}
          <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
            <CommandInput value={termo} onValueChange={setTermo} placeholder="Buscar tela…" />
            <CommandList>
              <CommandEmpty>Nenhuma tela encontrada.</CommandEmpty>
              {filtrados.map((g) => (
                <CommandGroup key={g.label} heading={g.label}>
                  {renderItens(g.items, g)}
                  {(g.subGroups ?? []).flatMap((s) => renderItens(s.items, g, s.label))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
