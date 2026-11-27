// Card "6. Importar Base de Alunos (JSON)": envia o JSON v1 gerado pela automação
// importar_base_dados_alunos_seshat para POST /api/import/alunos-seshat.
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CheckCircle2 } from "lucide-react";
import { AvisoArquivo, BotaoImportar, ListaErros, ResumoCobertura, SeletorArquivoJson, useImportacaoJson } from "./importacao-json";
import type { Cobertura } from "./cobertura";

type ResultadoImportacao = {
  estudantes: { criados: number; atualizados: number };
  responsaveis: { criados: number; atualizados: number };
  turmas: { criadas: number; existentes: number };
  cursos: { criados: number };
  turnos: { criados: number };
  cobertura: Cobertura;
  erros: string[];
  imported: number;
};

type Contagens = { alunos: number; turmas: number };

function lerContrato(json: Record<string, unknown>): Contagens | null {
  if (!Array.isArray(json.estudantes)) return null;
  return { alunos: json.estudantes.length, turmas: Array.isArray(json.turmas) ? json.turmas.length : 0 };
}

export function BaseAlunosCard() {
  const { arquivo, erroArquivo, resultado, importar, escolher } = useImportacaoJson<Contagens, ResultadoImportacao>({
    url: "/api/import/alunos-seshat",
    ler: lerContrato,
    erroArquivo: "Arquivo não é um JSON de importação v1",
    tituloSucesso: (r) => `Importação concluída: ${r.estudantes.criados} criados, ${r.estudantes.atualizados} atualizados`,
  });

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
        <SeletorArquivoJson
          nome={arquivo?.nome ?? null}
          detalhe={arquivo && <>{arquivo.alunos} alunos, {arquivo.turmas} turmas (versão 1)</>}
          onChange={escolher}
        />
        <AvisoArquivo erro={erroArquivo} />
        <BotaoImportar habilitado={!!arquivo} enviando={importar.isPending} onClick={() => arquivo && importar.mutate(arquivo.conteudo)} />

        {resultado && (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              Alunos: {resultado.estudantes.criados} criados, {resultado.estudantes.atualizados} atualizados ·
              Responsáveis: {resultado.responsaveis.criados} criados, {resultado.responsaveis.atualizados} atualizados ·
              Turmas: {resultado.turmas.criadas} criadas, {resultado.turmas.existentes} existentes ·
              Cursos criados: {resultado.cursos.criados} · Turnos criados: {resultado.turnos.criados}
            </p>
            <ResumoCobertura titulo="Base de alunos" cobertura={resultado.cobertura} />
            <ListaErros erros={resultado.erros} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
