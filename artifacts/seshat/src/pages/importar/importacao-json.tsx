// Partes comuns dos resultados de importação: lista de erros e resumo de cobertura.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, CheckCircle2, Copy } from "lucide-react";
import { formatarPercentual, textoResumo, type Cobertura } from "./cobertura";

export function ListaErros({ erros }: { erros: string[] }) {
  if (!erros.length) return null;
  return (
    <details>
      <summary className="cursor-pointer font-medium text-destructive">{erros.length} erro(s) — ver lista com nomes</summary>
      <ul className="mt-1 max-h-48 overflow-y-auto text-xs bg-muted/30 rounded-md p-2 space-y-0.5">
        {erros.map((e, i) => <li key={i}>{e}</li>)}
      </ul>
    </details>
  );
}

/** Quanto do arquivo entrou (meta: superior a 98%) e os erros agrupados por motivo, sem nomes. */
export function ResumoCobertura({ titulo, cobertura }: { titulo: string; cobertura: Cobertura }) {
  const { toast } = useToast();
  const [manual, setManual] = useState(false);
  const texto = textoResumo(titulo, cobertura);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: "Resumo copiado" });
    } catch {
      // Sem clipboard (ex.: página fora de HTTPS): mostra o texto para copiar à mão.
      setManual(true);
      toast({ title: "Não foi possível copiar — selecione o texto abaixo e copie", variant: "destructive" });
    }
  };
  return (
    <div className="rounded-md border border-border/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">Cobertura <span className="text-xs font-normal text-muted-foreground">(meta: acima de {cobertura.meta}%)</span></p>
        <Button type="button" variant="outline" size="sm" onClick={copiar}><Copy className="w-4 h-4 mr-1.5" />Copiar resumo</Button>
      </div>
      <ul className="space-y-0.5">
        {cobertura.indicadores.map((i) => (
          <li key={i.rotulo} className={`flex items-center gap-1.5 ${i.atingiu ? "text-green-700 dark:text-green-400" : "text-destructive"}`}>
            {i.atingiu ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {i.rotulo}: {i.gravados} de {i.total} ({formatarPercentual(i.percentual)})
          </li>
        ))}
      </ul>
      {manual && (
        <textarea
          readOnly value={texto} rows={Math.min(12, texto.split("\n").length)}
          className="w-full rounded-md border border-border/60 bg-muted/30 p-2 font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {cobertura.motivos.length > 0 && (
        <div className="max-h-48 overflow-y-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-muted-foreground"><th className="font-medium py-1">Motivo</th><th className="font-medium py-1 text-right">Qtd.</th></tr></thead>
            <tbody>
              {cobertura.motivos.map((m) => (
                <tr key={m.motivo} className="border-t border-border/40"><td className="py-1 pr-2">{m.motivo}</td><td className="py-1 text-right tabular-nums">{m.quantidade}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
