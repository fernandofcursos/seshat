// Formatos CSV dos cinco assuntos (cursos, disciplinas, turmas, estudantes, professores).
import { customFetch, importCursos, importEstudantes, importTurmas } from "@workspace/api-client-react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { lerCsv, type Formato } from "./formatos";

type Linha = Record<string, string>;
type Linhas = Linha[];
type ResultadoCsv = { imported: number; errors: string[] };
type Corpo = { rows: { data: Record<string, unknown> }[] };

export const TEMPLATES = {
  cursos: {
    nome: "template_cursos.csv",
    conteudo: "sigla,nome,descricao,turnoNome,ativo\nINFO,Técnico em Informática,Curso técnico de TI,Manhã,true\nADM,Técnico em Administração,Curso técnico de Administração,Tarde,true",
  },
  disciplinas: {
    nome: "template_disciplinas.csv",
    conteudo: "nome,cursoNome,turnoNome,ativo\nProgramação Web,Técnico em Informática,Manhã,true",
  },
  professores: {
    nome: "template_professores.csv",
    conteudo: "nome,email,disciplinaNome,cursoNome,turnoNome\nAna Silva,ana@escola.edu.br,Programação Web,Técnico em Informática,Manhã",
  },
  turmas: {
    nome: "template_turmas.csv",
    conteudo: "sigla,descricao,cursoNome,turnoNomes,ano,semestre\nINF1A,Informática 1º Ano A,Técnico em Informática,Manhã,2025,1\nINF1B,Informática 1º Ano B,Técnico em Informática,Manhã|Tarde,2025,1",
  },
  estudantes: {
    nome: "template_estudantes.csv",
    conteudo: "nome,registro,emailProprio,emailResponsavel,turmaSigla\nJoão Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A",
  },
} satisfies Record<string, { nome: string; conteudo: string }>;

const postarJson = (url: string, body: Corpo) =>
  customFetch<ResultadoCsv>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

function ResultadoCsvBloco({ resultado }: { resultado: ResultadoCsv; previa: boolean }) {
  const ok = resultado.errors.length === 0;
  return (
    <div className={`rounded-lg p-4 text-sm space-y-2 ${ok ? "bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-700" : "bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-700"}`}>
      <div className="flex items-center gap-2 font-semibold">
        {ok ? (
          <><CheckCircle2 className="w-4 h-4 text-green-800 dark:text-green-300" /><span className="text-green-800 dark:text-green-300">{resultado.imported} registro{resultado.imported !== 1 ? "s" : ""} importado{resultado.imported !== 1 ? "s" : ""} com sucesso!</span></>
        ) : (
          <><AlertCircle className="w-4 h-4 text-amber-800 dark:text-amber-300" /><span className="text-amber-800 dark:text-amber-300">{resultado.imported} importado{resultado.imported !== 1 ? "s" : ""}, {resultado.errors.length} erro{resultado.errors.length !== 1 ? "s" : ""}</span></>
        )}
      </div>
      {!ok && (
        <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-300 pl-6 list-disc">
          {resultado.errors.map((err, i) => <li key={i}>{err}</li>)}
        </ul>
      )}
    </div>
  );
}

const previaCsv = (colunas: string[]) =>
  function PreviaCsv({ dados }: { dados: Linhas }) {
    return (
      <div className="overflow-auto rounded-lg border bg-muted/20 max-h-48">
        <table className="w-full text-xs">
          <thead className="bg-muted sticky top-0">
            <tr>{colunas.map((h) => <th key={h} className="px-3 py-2 text-left font-semibold text-muted-foreground border-b">{h}</th>)}</tr>
          </thead>
          <tbody>
            {dados.slice(0, 5).map((row, i) => (
              <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                {colunas.map((h) => <td key={h} className="px-3 py-1.5 text-foreground truncate max-w-[140px]">{row[h] ?? ""}</td>)}
              </tr>
            ))}
            {dados.length > 5 && (
              <tr><td colSpan={colunas.length} className="px-3 py-1.5 text-muted-foreground text-center italic">...mais {dados.length - 5} linha{dados.length - 5 !== 1 ? "s" : ""}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

type Assunto = "cursos" | "disciplinas" | "turmas" | "estudantes" | "professores";
const CARD: Record<Assunto, string> = { cursos: "Cursos", disciplinas: "Disciplinas", turmas: "Turmas", estudantes: "Alunos", professores: "Professores" };

// Descobre o assunto do CSV pelo cabeçalho distintivo (ordem importa).
function detectarAssunto(colunas: string[]): Assunto | null {
  const tem = (c: string) => colunas.includes(c);
  if (tem("email")) return "professores";
  if (tem("turmaSigla")) return "estudantes";
  if (tem("sigla") && tem("cursoNome")) return "turmas";
  if (tem("cursoNome")) return "disciplinas";
  if (tem("nome")) return "cursos";
  return null;
}

function criarFormatoCsv(opcoes: {
  id: string;
  assunto: Assunto;
  obrigatorias: string[];
  colunas: string[];
  enviar: (linhas: Linhas) => Promise<ResultadoCsv>;
}): Formato<Linhas, ResultadoCsv> {
  return {
    id: opcoes.id,
    rotulo: "CSV",
    extensoes: [".csv", ".txt"],
    ler: async (file) => {
      const texto = await file.text();
      const bruto = lerCsv(texto, [], opcoes.assunto);
      if (!bruto.ok) return bruto;
      const assunto = detectarAssunto(Object.keys(bruto.dados[0]));
      if (assunto && assunto !== opcoes.assunto) {
        return { ok: false, erro: `Este é o CSV de ${assunto} — use o card ${CARD[assunto]}` };
      }
      return lerCsv(texto, opcoes.obrigatorias, opcoes.assunto);
    },
    enviar: opcoes.enviar,
    Previa: previaCsv(opcoes.colunas),
    Resultado: ResultadoCsvBloco,
  };
}

export const csvCursos = criarFormatoCsv({
  id: "csv-cursos",
  assunto: "cursos",
  obrigatorias: ["nome"],
  colunas: ["nome", "descricao", "turnoNome", "ativo"],
  enviar: (rows) =>
    importCursos({ rows: rows.map((r) => ({ data: { nome: r.nome ?? "", descricao: r.descricao ?? "", turnoNome: r.turnoNome ?? "", ativo: r.ativo ?? "true" } })) }),
});

export const csvDisciplinas = criarFormatoCsv({
  id: "csv-disciplinas",
  assunto: "disciplinas",
  obrigatorias: ["nome", "cursoNome"],
  colunas: ["nome", "cursoNome", "turnoNome", "ativo"],
  enviar: (rows) =>
    postarJson("/api/import/disciplinas", { rows: rows.map((r) => ({ data: { nome: r.nome ?? "", cursoNome: r.cursoNome ?? "", turnoNome: r.turnoNome ?? "", ativo: r.ativo ?? "true" } })) }),
});

export const csvTurmas = criarFormatoCsv({
  id: "csv-turmas",
  assunto: "turmas",
  obrigatorias: ["sigla", "cursoNome"],
  colunas: ["sigla", "descricao", "cursoNome", "turnoNomes", "ano", "semestre"],
  enviar: (rows) =>
    importTurmas({ rows: rows.map((r) => ({ data: { sigla: r.sigla ?? "", descricao: r.descricao ?? "", cursoNome: r.cursoNome ?? "", turnoNome: r.turnoNome ?? "", ano: r.ano ?? "", semestre: r.semestre ?? "" } })) }),
});

export const csvEstudantes = criarFormatoCsv({
  id: "csv-estudantes",
  assunto: "estudantes",
  obrigatorias: ["nome", "turmaSigla"],
  colunas: ["nome", "registro", "emailProprio", "emailResponsavel", "turmaSigla"],
  enviar: (rows) =>
    importEstudantes({
      rows: rows.map((r) => ({
        data: {
          nome: r.nome ?? "",
          registro: r.registro ?? "",
          emailProprio: r.emailProprio || r.email || undefined,
          emailResponsavel: r.emailResponsavel || undefined,
          turmaSigla: r.turmaSigla ?? "",
        },
      })),
    }),
});

export const csvProfessores = criarFormatoCsv({
  id: "csv-professores",
  assunto: "professores",
  obrigatorias: ["nome", "email"],
  colunas: ["nome", "email", "disciplinaNome", "cursoNome", "turnoNome"],
  enviar: (rows) =>
    postarJson("/api/import/professores", { rows: rows.map((r) => ({ data: { nome: r.nome ?? "", email: r.email ?? "", disciplinaNome: r.disciplinaNome ?? "", cursoNome: r.cursoNome ?? "", turnoNome: r.turnoNome ?? "" } })) }),
});
