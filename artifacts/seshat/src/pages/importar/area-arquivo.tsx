import { useState, type ChangeEvent, type DragEvent } from "react";
import { Upload } from "lucide-react";

interface AreaArquivoProps {
  aceita: string[];
  nome: string | null;
  onArquivo: (f: File) => void;
  onAviso?: (msg: string) => void;
}

export function AreaArquivo({ aceita, nome, onArquivo, onAviso }: AreaArquivoProps) {
  const [arrastando, setArrastando] = useState(false);

  const aoArrastar = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setArrastando(true);
  };

  const aoSoltar = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setArrastando(false);
    const arquivos = Array.from(e.dataTransfer?.files ?? []);
    if (arquivos.length === 0) return;
    if (arquivos.length > 1) onAviso?.("Solte um arquivo por vez — usei o primeiro");
    onArquivo(arquivos[0]);
  };

  const aoEscolher = (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (arquivo) onArquivo(arquivo);
  };

  return (
    <label
      data-arrastando={String(arrastando)}
      onDragOver={aoArrastar}
      onDragEnter={aoArrastar}
      onDragLeave={() => setArrastando(false)}
      onDrop={aoSoltar}
      className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring data-[arrastando=true]:border-primary data-[arrastando=true]:bg-primary/5"
    >
      <input type="file" className="sr-only" accept={aceita.join(",")} onChange={aoEscolher} />
      <Upload className="h-6 w-6" aria-hidden="true" />
      <span>Arraste o arquivo aqui ou clique para escolher</span>
      {nome && <span className="font-medium text-foreground">{nome}</span>}
    </label>
  );
}
