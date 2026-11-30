import { useAuth } from "@/contexts/auth";
import { useToast } from "@/hooks/use-toast";
import { PALETAS, type PaletaInfo } from "@/lib/paleta-vidro";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

/**
 * Dialog de escolha da paleta de cores. O estado `open` fica no pai
 * (fora do DropdownMenuContent) para o dialog sobreviver ao fechar do menu.
 */
export function SeletorPaleta({ open, onOpenChange }: Props) {
  const { user, escolherPaleta } = useAuth();
  const { toast } = useToast();
  const atual = user?.paleta ?? null;

  const escolher = async (item: PaletaInfo) => {
    const ok = await escolherPaleta(item.id);
    if (!ok) {
      toast({ title: "Não foi possível salvar a paleta.", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Paleta de cores</DialogTitle>
          <DialogDescription className="sr-only">
            Escolha a paleta de cores da interface. A escolha é salva na sua conta.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          {PALETAS.map((item) => {
            const pressionada = item.id === atual;
            return (
              <button
                key={item.id ?? "padrao"}
                type="button"
                aria-pressed={pressionada}
                onClick={() => escolher(item)}
                className={`vd-foco flex min-h-11 min-w-11 flex-col items-center gap-2 rounded-xl border p-3 text-sm ${
                  pressionada ? "border-primary bg-accent font-semibold" : "border-border hover:bg-accent"
                }`}
              >
                <span className="flex gap-1" aria-hidden="true">
                  {item.amostra.map((cor) => (
                    <span
                      key={cor}
                      className="h-4 w-4 rounded-full border border-border"
                      style={{ background: cor }}
                    />
                  ))}
                </span>
                <span className="text-center">{item.nome}</span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
