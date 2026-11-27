// Card "7. Importar Professores e Grade (JSON)": envia o JSON v1 gerado pela automação
// importar_professores_seshat para POST /api/import/professores-seshat.
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CheckCircle2, Info } from "lucide-react";
import { AvisoArquivo, BotaoImportar, ListaErros, ResumoCobertura, SeletorArquivoJson, useImportacaoJson } from "./importacao-json";
import type { Cobertura } from "./cobertura";

type ResultadoImportacao = {
  servidores: { criados: number; atualizados: number; unidos: number };
  usuarios: { criados: number; ligados: number };
  disciplinas: { criadas: number; existentes: number };
  ofertas: { criadas: number };
  coordenacao: { ligados: number };
  grade: { substituidas: number; mantidas: number; vinculos: number; aulas: number; jornada: number };
  cobertura: Cobertura;
  erros: string[];
  imported: number;
};

type Contagens = { ano: number; semestre: number; servidores: number; vinculos: number; aulas: number };

const tamanho = (v: unknown) => (Array.isArray(v) ? v.length : 0);

function lerContrato(json: Record<string, unknown>): Contagens | null {
  if (!Array.isArray(json.servidores)) return null;
  return {
    ano: Number(json.ano), semestre: Number(json.semestre),
    servidores: json.servidores.length, vinculos: tamanho(json.vinculos), aulas: tamanho(json.aulas),
  };
}

export function ProfessoresSeshatCard() {
  const { arquivo, erroArquivo, resultado, importar, escolher } = useImportacaoJson<Contagens, ResultadoImportacao>({
    url: "/api/import/professores-seshat",
    ler: lerContrato,
    erroArquivo: "Arquivo não é um JSON de professores e grade v1",
    tituloSucesso: (r) => `Importação concluída: ${r.servidores.criados} servidores criados, ${r.servidores.atualizados} atualizados`,
  });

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
        <SeletorArquivoJson
          nome={arquivo?.nome ?? null}
          detalhe={arquivo && (
            <>{arquivo.ano}.{arquivo.semestre} · {arquivo.servidores} servidores, {arquivo.vinculos} vínculos, {arquivo.aulas} aulas (versão 1)</>
          )}
          onChange={escolher}
        />
        <AvisoArquivo erro={erroArquivo} />
        <BotaoImportar habilitado={!!arquivo} enviando={importar.isPending} onClick={() => arquivo && importar.mutate(arquivo.conteudo)} />

        {resultado && (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              Servidores: {resultado.servidores.criados} criados, {resultado.servidores.atualizados} atualizados,
              {" "}{resultado.servidores.unidos} unidos · Usuários: {resultado.usuarios.criados} criados, {resultado.usuarios.ligados} ligados ·
              Disciplinas: {resultado.disciplinas.criadas} criadas, {resultado.disciplinas.existentes} existentes ·
              Ofertas criadas: {resultado.ofertas.criadas} · Coordenações ligadas: {resultado.coordenacao.ligados}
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
            <ResumoCobertura titulo="Professores e grade" cobertura={resultado.cobertura} />
            <ListaErros erros={resultado.erros} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
