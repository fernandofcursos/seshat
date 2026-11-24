// Partes comuns dos cards que importam o JSON v1 de uma automação (base de alunos,
// professores e grade): escolha e leitura do arquivo, envio, botão e lista de erros.
import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, FileJson, Upload } from "lucide-react";

type Lido<A> = A & { nome: string; conteudo: unknown };

export function useImportacaoJson<A, R extends { erros: string[] }>(opcoes: {
  url: string;
  /** Lê o JSON já analisado; devolve null se não for o contrato esperado. */
  ler: (json: Record<string, unknown>) => A | null;
  erroArquivo: string;
  tituloSucesso: (r: R) => string;
}) {
  const [arquivo, setArquivo] = useState<Lido<A> | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [resultado, setResultado] = useState<R | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const importar = useMutation({
    mutationFn: (conteudo: unknown) =>
      customFetch<R>(opcoes.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(conteudo),
      }),
    onSuccess: (res) => {
      setResultado(res);
      qc.invalidateQueries();
      toast({ title: opcoes.tituloSucesso(res), variant: res.erros.length ? "destructive" : "default" });
    },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao importar", variant: "destructive" }),
  });

  const escolher = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    setResultado(null);
    if (!f) return;
    let lido: A | null = null;
    let json: unknown = null;
    try {
      json = JSON.parse(await f.text());
      if (json && typeof json === "object" && (json as { versao?: unknown }).versao === 1) {
        lido = opcoes.ler(json as Record<string, unknown>);
      }
    } catch {
      lido = null;
    }
    if (!lido) {
      setArquivo(null);
      setErroArquivo(opcoes.erroArquivo);
      return;
    }
    setErroArquivo(null);
    setArquivo({ ...lido, nome: f.name, conteudo: json });
  };

  return { arquivo, erroArquivo, resultado, importar, escolher };
}

/** Área para escolher o arquivo .json: um botão, então abre também pelo teclado (Enter ou espaço). */
export function SeletorArquivoJson({ nome, detalhe, onChange }: {
  nome: string | null;
  detalhe: ReactNode;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onChange} />
      <button
        type="button"
        className="w-full border-2 border-dashed border-border/60 rounded-lg p-6 text-center cursor-pointer hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
        onClick={() => fileRef.current?.click()}
      >
        <FileJson className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
        <span className="block text-sm font-medium text-muted-foreground">
          {nome ?? "Clique para escolher o arquivo .json"}
        </span>
        {nome && <span className="block text-xs text-muted-foreground mt-1">{detalhe}</span>}
      </button>
    </>
  );
}

export function AvisoArquivo({ erro }: { erro: string | null }) {
  if (!erro) return null;
  return <p className="text-sm text-destructive flex items-center gap-1.5"><AlertCircle className="w-4 h-4" />{erro}</p>;
}

export function BotaoImportar({ habilitado, enviando, onClick }: { habilitado: boolean; enviando: boolean; onClick: () => void }) {
  return (
    <Button disabled={!habilitado || enviando} onClick={onClick}>
      <Upload className="w-4 h-4 mr-2" />{enviando ? "Importando…" : "Importar"}
    </Button>
  );
}

export function ListaErros({ erros }: { erros: string[] }) {
  if (!erros.length) return null;
  return (
    <div>
      <p className="font-medium text-destructive">{erros.length} erro(s):</p>
      <ul className="max-h-48 overflow-y-auto text-xs bg-muted/30 rounded-md p-2 space-y-0.5">
        {erros.map((e, i) => <li key={i}>{e}</li>)}
      </ul>
    </div>
  );
}
