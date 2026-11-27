import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { AreaArquivo } from "./area-arquivo";
import { escolherFormato, type Formato, type Leitura } from "./formatos";

function downloadTemplate(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

interface CardImportacaoProps {
  titulo: string;
  descricao: string;
  formatos: Formato[];
  template?: { nome: string; conteudo: string };
  destaque?: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function CardImportacao({ titulo, descricao, formatos, template, destaque }: CardImportacaoProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [formato, setFormato] = useState<Formato | null>(null);
  const [leitura, setLeitura] = useState<Leitura<any> | null>(null);
  const [analise, setAnalise] = useState<any>(null);
  const [resultado, setResultado] = useState<any>(null);

  const aoErro = (err: unknown, padrao: string) =>
    toast({ title: (err as Error)?.message ?? padrao, variant: "destructive" });

  // Incrementa a cada arquivo novo: resultados assíncronos de arquivos anteriores são descartados.
  const token = useRef(0);
  type Envio = { dados: unknown; token: number };

  const analisar = useMutation({
    mutationFn: ({ dados }: Envio) => formato!.analisar!(dados),
    onSuccess: (r, v) => {
      if (v.token === token.current) setAnalise(r);
    },
    onError: (err) => aoErro(err, "Erro ao analisar"),
  });

  const importar = useMutation({
    mutationFn: ({ dados }: Envio) => formato!.enviar(dados),
    onSuccess: (r, v) => {
      queryClient.invalidateQueries();
      if (v.token === token.current) setResultado(r);
    },
    onError: (err) => aoErro(err, "Erro ao importar"),
  });

  const aoArquivo = async (file: File) => {
    const meu = ++token.current;
    analisar.reset();
    importar.reset();
    setArquivo(file);
    setFormato(null);
    setLeitura(null);
    setAnalise(null);
    setResultado(null);
    const escolhido = escolherFormato(file.name, formatos);
    if ("erro" in escolhido) {
      setLeitura({ ok: false, erro: escolhido.erro });
      return;
    }
    setFormato(escolhido);
    try {
      const lida = await escolhido.ler(file);
      if (meu === token.current) setLeitura(lida);
    } catch (err) {
      if (meu === token.current) setLeitura({ ok: false, erro: (err as Error)?.message ?? "Erro ao ler o arquivo" });
    }
  };

  const pronto = leitura?.ok === true && formato !== null;
  const precisaAnalisar = !!formato?.analisar && !analise && !resultado;
  const ocupado = analisar.isPending || importar.isPending;
  const exibido = resultado ?? analise;

  const aoClicar = () => {
    if (!pronto || !leitura.ok) return;
    const envio = { dados: leitura.dados, token: token.current };
    if (precisaAnalisar) analisar.mutate(envio);
    else importar.mutate(envio);
  };

  const textoBotao = precisaAnalisar
    ? analisar.isPending ? "Analisando…" : "Analisar"
    : importar.isPending ? "Importando…" : "Importar";

  return (
    <Card className={destaque ? "border-primary/30" : undefined}>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle role="heading" aria-level={2}>{titulo}</CardTitle>
          {template && (
            <Button variant="outline" size="sm" onClick={() => downloadTemplate(template.nome, template.conteudo)}>
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />
              Template
            </Button>
          )}
        </div>
        <CardDescription>{descricao}</CardDescription>
        <p className="text-xs text-muted-foreground">Aceita: {formatos.map((f) => f.rotulo).join(", ")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <AreaArquivo
          aceita={formatos.flatMap((f) => f.extensoes)}
          nome={arquivo?.name ?? null}
          onArquivo={aoArquivo}
          onAviso={(msg) => toast({ title: msg })}
          desabilitada={ocupado}
        />
        {leitura?.ok === true && formato && (
          <div className="space-y-2">
            <p className="text-sm">✓ Reconhecido: {formato.rotulo} — {leitura.resumo}</p>
            {formato.Previa && <formato.Previa dados={leitura.dados} />}
          </div>
        )}
        {leitura?.ok === false && (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{leitura.erro}</span>
          </p>
        )}
        <Button onClick={aoClicar} disabled={!pronto || ocupado || !!resultado}>
          {textoBotao}
        </Button>
        {formato && exibido && <formato.Resultado resultado={exibido} previa={!resultado} />}
      </CardContent>
    </Card>
  );
}
