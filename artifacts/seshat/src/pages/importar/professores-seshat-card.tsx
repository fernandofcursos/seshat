// Card "7. Importar Professores e Grade (JSON)": envia o JSON v1 gerado pela automação
// importar_professores_seshat para POST /api/import/professores-seshat.
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, CheckCircle2, FileJson, Info, Upload } from "lucide-react";

type ResultadoImportacao = {
  servidores: { criados: number; atualizados: number; unidos: number };
  usuarios: { criados: number; ligados: number };
  disciplinas: { criadas: number; existentes: number };
  ofertas: { criadas: number };
  grade: { substituidas: number; mantidas: number; vinculos: number; aulas: number; jornada: number };
  erros: string[];
  imported: number;
};

type Arquivo = {
  nome: string; conteudo: unknown; ano: number; semestre: number;
  servidores: number; vinculos: number; aulas: number;
};

const tamanho = (v: unknown) => (Array.isArray(v) ? v.length : 0);

function lerContrato(texto: string): Omit<Arquivo, "nome"> | null {
  try {
    const json = JSON.parse(texto) as Record<string, unknown>;
    if (json?.versao !== 1 || !Array.isArray(json.servidores)) return null;
    return {
      conteudo: json,
      ano: Number(json.ano), semestre: Number(json.semestre),
      servidores: json.servidores.length, vinculos: tamanho(json.vinculos), aulas: tamanho(json.aulas),
    };
  } catch {
    return null;
  }
}

export function ProfessoresSeshatCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const importar = useMutation({
    mutationFn: (conteudo: unknown) =>
      customFetch<ResultadoImportacao>("/api/import/professores-seshat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(conteudo),
      }),
    onSuccess: (res) => {
      setResultado(res);
      qc.invalidateQueries();
      toast({
        title: `Importação concluída: ${res.servidores.criados} servidores criados, ${res.servidores.atualizados} atualizados`,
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
      setErroArquivo("Arquivo não é um JSON de professores e grade v1");
      return;
    }
    setErroArquivo(null);
    setArquivo({ nome: f.name, ...lido });
  };

  return (
    <Card className="border-primary/30 shadow-sm col-span-full">
      <CardHeader className="pb-4">
        <CardTitle className="text-base font-semibold">7. Importar Professores e Grade (JSON)</CardTitle>
        <CardDescription className="text-xs">
          JSON gerado pela automação da planilha de horários. Cria ou atualiza servidores e disciplinas, cria os usuários
          de quem tem e-mail e substitui a grade do semestre de quem tem a grade completa. Nunca apaga servidores nem disciplinas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Info className="w-4 h-4" />Importe a base de alunos antes — as turmas vêm dela.
        </p>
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
              {arquivo.ano}.{arquivo.semestre} · {arquivo.servidores} servidores, {arquivo.vinculos} vínculos, {arquivo.aulas} aulas (versão 1)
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
              Servidores: {resultado.servidores.criados} criados, {resultado.servidores.atualizados} atualizados,
              {" "}{resultado.servidores.unidos} unidos · Usuários: {resultado.usuarios.criados} criados, {resultado.usuarios.ligados} ligados ·
              Disciplinas: {resultado.disciplinas.criadas} criadas, {resultado.disciplinas.existentes} existentes ·
              Ofertas criadas: {resultado.ofertas.criadas}
            </p>
            <p className="text-muted-foreground">
              Grade: {resultado.grade.substituidas} substituídas, {resultado.grade.mantidas} mantidas ·
              {" "}{resultado.grade.vinculos} vínculos, {resultado.grade.aulas} aulas, {resultado.grade.jornada} itens de jornada
            </p>
            {resultado.disciplinas.criadas > 0 && (
              <p className="text-xs text-muted-foreground">
                Disciplinas novas ficaram com sigla gerada e código de modulação "A DEFINIR" — complete na tela de Disciplinas.
              </p>
            )}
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
