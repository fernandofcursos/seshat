// Card "6. Importar Base de Alunos (JSON)": envia o JSON v1 gerado pela automação
// importar_base_dados_alunos_seshat para POST /api/import/alunos-seshat.
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, CheckCircle2, FileJson, Upload } from "lucide-react";

type ResultadoImportacao = {
  estudantes: { criados: number; atualizados: number };
  responsaveis: { criados: number; atualizados: number };
  turmas: { criadas: number; existentes: number };
  cursos: { criados: number };
  turnos: { criados: number };
  erros: string[];
  imported: number;
};

type Arquivo = { nome: string; conteudo: unknown; alunos: number; turmas: number };

function lerContrato(texto: string): Omit<Arquivo, "nome"> | null {
  try {
    const json = JSON.parse(texto) as { versao?: unknown; estudantes?: unknown; turmas?: unknown };
    if (json?.versao !== 1 || !Array.isArray(json.estudantes)) return null;
    return {
      conteudo: json,
      alunos: json.estudantes.length,
      turmas: Array.isArray(json.turmas) ? json.turmas.length : 0,
    };
  } catch {
    return null;
  }
}

export function BaseAlunosCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const importar = useMutation({
    mutationFn: (conteudo: unknown) =>
      customFetch<ResultadoImportacao>("/api/import/alunos-seshat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(conteudo),
      }),
    onSuccess: (res) => {
      setResultado(res);
      qc.invalidateQueries();
      toast({
        title: `Importação concluída: ${res.estudantes.criados} criados, ${res.estudantes.atualizados} atualizados`,
        variant: res.erros.length ? "destructive" : "default",
      });
    },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao importar", variant: "destructive" }),
  });

  const escolher = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    setResultado(null);
    if (!f) return;
    const lido = lerContrato(await f.text());
    if (!lido) {
      setArquivo(null);
      setErroArquivo("Arquivo não é um JSON de importação v1");
      return;
    }
    setErroArquivo(null);
    setArquivo({ nome: f.name, ...lido });
  };

  return (
    <Card className="border-primary/30 shadow-sm col-span-full">
      <CardHeader className="pb-4">
        <CardTitle className="text-base font-semibold">6. Importar Base de Alunos (JSON)</CardTitle>
        <CardDescription className="text-xs">
          JSON gerado pela automação do Banco Geral. Cria ou atualiza alunos, responsáveis e turmas na escola atual.
          Nunca apaga e não sobrescreve dados com campos vazios.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className="border-2 border-dashed border-border/60 rounded-lg p-6 text-center cursor-pointer hover:border-primary/40 hover:bg-muted/30 transition-colors"
          onClick={() => fileRef.current?.click()}
        >
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={escolher} />
          <FileJson className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
          <p className="text-sm font-medium text-muted-foreground">
            {arquivo ? arquivo.nome : "Clique para escolher o arquivo .json"}
          </p>
          {arquivo && (
            <p className="text-xs text-muted-foreground mt-1">
              {arquivo.alunos} alunos, {arquivo.turmas} turmas (versão 1)
            </p>
          )}
        </div>
        {erroArquivo && (
          <p className="text-sm text-destructive flex items-center gap-1.5"><AlertCircle className="w-4 h-4" />{erroArquivo}</p>
        )}
        <Button disabled={!arquivo || importar.isPending} onClick={() => arquivo && importar.mutate(arquivo.conteudo)}>
          <Upload className="w-4 h-4 mr-2" />{importar.isPending ? "Importando…" : "Importar"}
        </Button>

        {resultado && (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              Alunos: {resultado.estudantes.criados} criados, {resultado.estudantes.atualizados} atualizados ·
              Responsáveis: {resultado.responsaveis.criados} criados, {resultado.responsaveis.atualizados} atualizados ·
              Turmas: {resultado.turmas.criadas} criadas, {resultado.turmas.existentes} existentes ·
              Cursos criados: {resultado.cursos.criados} · Turnos criados: {resultado.turnos.criados}
            </p>
            {resultado.erros.length > 0 && (
              <div>
                <p className="font-medium text-destructive">{resultado.erros.length} erro(s):</p>
                <ul className="max-h-48 overflow-y-auto text-xs bg-muted/30 rounded-md p-2 space-y-0.5">
                  {resultado.erros.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
