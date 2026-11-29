// Formatos JSON v1 das automações: Banco Geral (alunos) e grade (professores).
import { customFetch } from "@workspace/api-client-react";
import { CheckCircle2 } from "lucide-react";
import { ListaErros, ResumoCobertura } from "./importacao-json";
import type { Cobertura } from "./cobertura";
import { lerJsonV1, type Formato } from "./formatos";

type Dados = Record<string, unknown>;

const enviarJson = <R,>(url: string, dados: Dados) =>
  customFetch<R>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });

type ResultadoAlunos = {
  estudantes: { criados: number; atualizados: number };
  responsaveis: { criados: number; atualizados: number };
  turmas: { criadas: number; existentes: number };
  cursos: { criados: number };
  turnos: { criados: number };
  cobertura: Cobertura;
  erros: string[];
  imported: number;
};

export const jsonAlunos: Formato<Dados, ResultadoAlunos> = {
  id: "json-alunos",
  rotulo: "JSON do Banco Geral",
  extensoes: [".json"],
  ler: async (file) => lerJsonV1(await file.text(), "alunos"),
  enviar: (dados) => enviarJson<ResultadoAlunos>("/api/import/alunos-seshat", dados),
  Resultado: ({ resultado }) => (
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
  ),
};

type ResultadoProfessores = {
  servidores: { criados: number; atualizados: number; unidos: number };
  usuarios: { criados: number; ligados: number; semEmail?: number };
  disciplinas: { criadas: number; existentes: number };
  ofertas: { criadas: number };
  coordenacao: { ligados: number };
  grade: { substituidas: number; mantidas: number; vinculos: number; aulas: number; jornada: number };
  cobertura: Cobertura;
  erros: string[];
  imported: number;
};

export const jsonProfessores: Formato<Dados, ResultadoProfessores> = {
  id: "json-professores",
  rotulo: "JSON da grade",
  extensoes: [".json"],
  ler: async (file) => lerJsonV1(await file.text(), "professores"),
  enviar: (dados) => enviarJson<ResultadoProfessores>("/api/import/professores-seshat", dados),
  Resultado: ({ resultado }) => (
    <div className="space-y-2 text-sm">
      <p className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 className="w-4 h-4" />
        Servidores: {resultado.servidores.criados} criados, {resultado.servidores.atualizados} atualizados,
        {" "}{resultado.servidores.unidos} unidos · Usuários: {resultado.usuarios.criados} criados, {resultado.usuarios.ligados} ligados, {resultado.usuarios.semEmail ?? 0} com e-mail pendente ·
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
  ),
};
