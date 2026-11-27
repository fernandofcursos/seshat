import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { filtrarGrupos } from "@/lib/filtrar-rotas";
import { chaveItem, type NavGroup, type NavItem } from "@/components/navegacao/use-nav-groups";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  groups: NavGroup[];
}

export function ModulosDialog({ open, onOpenChange, groups }: Props) {
  const [termo, setTermo] = useState("");
  // Limpa o termo sempre que fecha, inclusive quando o pai fecha via clique em link.
  useEffect(() => {
    if (!open) setTermo("");
  }, [open]);
  const filtrados = filtrarGrupos(groups, termo);

  const renderItens = (items: NavItem[], g: NavGroup, sub?: string) =>
    items.map((item) => (
      <Link
        key={chaveItem(g.label, sub, item)}
        href={item.href}
        onClick={() => onOpenChange(false)}
        className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <item.icon className="h-4 w-4 shrink-0" style={{ color: g.color }} aria-hidden />
        <span>{item.name}</span>
      </Link>
    ));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Todos os módulos</DialogTitle>
          <DialogDescription>Escolha uma tela ou busque pelo nome.</DialogDescription>
        </DialogHeader>
        <Input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar módulo"
          aria-label="Buscar módulo"
        />
        {filtrados.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum módulo encontrado para “{termo}”.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filtrados.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  <g.icon className="h-4 w-4" style={{ color: g.color }} aria-hidden />
                  {g.label}
                </h3>
                <div className="flex flex-col">
                  {renderItens(g.items, g)}
                  {(g.subGroups ?? []).map((s) => (
                    <div key={s.label} className="mt-1">
                      <h4 className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
                        <s.icon className="h-3.5 w-3.5" aria-hidden />
                        {s.label}
                      </h4>
                      {renderItens(s.items, g, s.label)}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
