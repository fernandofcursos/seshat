// Formato da planilha de docentes (.xlsx): analisa com ?dry=true e depois importa.
import { useState } from "react";
import { customFetch } from "@workspace/api-client-react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Formato } from "./formatos";

type EntityResult = { novos: number; existentes: number; sem_email?: number; erros: string[] };
export type PlanilhaResult = {
  dry: boolean;
  cursos: EntityResult;
  turmas: EntityResult;
  disciplinas: EntityResult;
  professores: EntityResult;
};

export function EntityResultSection({ label, result }: { label: string; result: EntityResult }) {
  const [open, setOpen] = useState(result.erros.length > 0);
  return (
    <div className="text-sm">
      <button className="flex items-center gap-2 font-medium w-full text-left py-1" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        {label}
        <span className="ml-auto flex gap-3 text-xs text-muted-foreground font-normal">
          <span className="text-green-800 dark:text-green-300 font-medium">{result.novos} novos</span>
          <span>{result.existentes} existentes</span>
          {result.sem_email !== undefined && <span>{result.sem_email} sem e-mail</span>}
          {result.erros.length > 0 && <span className="text-amber-800 dark:text-amber-300">{result.erros.length} erros</span>}
        </span>
      </button>
      {open && result.erros.length > 0 && (
        <ul className="pl-6 mt-1 space-y-0.5 list-disc text-xs text-amber-800 dark:text-amber-300">
          {result.erros.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}
    </div>
  );
}

const postar = (url: string, file: File) => {
  const fd = new FormData();
  fd.append("file", file);
  return customFetch<PlanilhaResult>(url, { method: "POST", body: fd });
};

export const planilhaDocentes: Formato<File, PlanilhaResult> = {
  id: "xlsx-docentes",
  rotulo: "Planilha de docentes (.xlsx)",
  extensoes: [".xlsx"],
  ler: async (file) => ({ ok: true, dados: file, resumo: file.name }),
  analisar: (file) => postar("/api/import/planilha-docentes?dry=true", file),
  enviar: (file) => postar("/api/import/planilha-docentes", file),
  Resultado: ({ resultado, previa }) => (
    <div className={`rounded-lg border p-4 space-y-3 ${previa ? "bg-muted/30 border-border/50" : "bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-700"}`}>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        {previa ? "Pré-visualização (não importado)" : "Resultado da Importação"}
      </p>
      <div className="divide-y divide-border/40 space-y-1">
        <EntityResultSection label="Cursos" result={resultado.cursos} />
        <EntityResultSection label="Turmas" result={resultado.turmas} />
        <EntityResultSection label="Disciplinas" result={resultado.disciplinas} />
        <EntityResultSection label="Professores" result={resultado.professores} />
      </div>
    </div>
  ),
};
