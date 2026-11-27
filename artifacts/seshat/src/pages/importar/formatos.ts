import type { ReactElement } from "react";

export type Leitura<L> = { ok: true; dados: L; resumo: string } | { ok: false; erro: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Formato<L = any, R = any> = {
  id: string;
  rotulo: string;
  extensoes: string[];
  ler(file: File): Promise<Leitura<L>>;
  analisar?(dados: L): Promise<R>;
  enviar(dados: L): Promise<R>;
  Previa?: (p: { dados: L }) => ReactElement;
  Resultado: (p: { resultado: R; previa: boolean }) => ReactElement;
};

export function extensaoDe(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i).toLowerCase();
}

export function escolherFormato(nome: string, formatos: Formato[]): Formato | { erro: string } {
  const ext = extensaoDe(nome);
  const achado = formatos.find((f) => f.extensoes.includes(ext));
  if (achado) return achado;
  return { erro: `Formato não aceito aqui. Este card aceita: ${formatos.map((f) => f.rotulo).join(", ")}` };
}

export function parseCSV(texto: string): Record<string, string>[] {
  const lines = texto.replace(/^﻿/, "").trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).map((line) => {
    const values = line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

export type AssuntoJson = "alunos" | "professores";

const plural = (n: number, singular: string, pl: string) => `${n} ${n === 1 ? singular : pl}`;
const tamanho = (v: unknown) => (Array.isArray(v) ? v.length : 0);

export function lerJsonV1(texto: string, esperado: AssuntoJson): Leitura<Record<string, unknown>> {
  let dados: Record<string, unknown>;
  try {
    const parsed = JSON.parse(texto);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    dados = parsed as Record<string, unknown>;
  } catch {
    return { ok: false, erro: "Arquivo não é um JSON válido" };
  }
  if (dados.versao !== 1) return { ok: false, erro: "Versão do JSON não suportada (esperada: 1)" };

  const assunto: AssuntoJson | null = Array.isArray(dados.estudantes)
    ? "alunos"
    : Array.isArray(dados.servidores)
      ? "professores"
      : null;
  if (!assunto) return { ok: false, erro: "JSON não reconhecido: não é do Banco Geral nem da grade" };

  if (assunto !== esperado) {
    return {
      ok: false,
      erro: assunto === "professores"
        ? "Este é o JSON da grade (professores) — use o card Professores"
        : "Este é o JSON do Banco Geral (alunos) — use o card Alunos",
    };
  }

  if (assunto === "alunos") {
    const resumo = `${plural(tamanho(dados.estudantes), "aluno", "alunos")}, ${plural(tamanho(dados.turmas), "turma", "turmas")} (versão 1)`;
    return { ok: true, dados, resumo };
  }
  const periodo = dados.ano != null && dados.semestre != null ? `${dados.ano}.${dados.semestre} · ` : "";
  const resumo = `${periodo}${plural(tamanho(dados.servidores), "servidor", "servidores")}, ${plural(tamanho(dados.vinculos), "vínculo", "vínculos")}, ${plural(tamanho(dados.aulas), "aula", "aulas")} (versão 1)`;
  return { ok: true, dados, resumo };
}

export function lerCsv(texto: string, colunasObrigatorias: string[], rotulo: string): Leitura<Record<string, string>[]> {
  const linhas = parseCSV(texto);
  if (linhas.length === 0) return { ok: false, erro: "Arquivo vazio ou sem linhas" };
  const faltando = colunasObrigatorias.find((c) => !(c in linhas[0]));
  if (faltando) return { ok: false, erro: `CSV sem a coluna obrigatória: ${faltando}` };
  return { ok: true, dados: linhas, resumo: `${plural(linhas.length, "linha", "linhas")} de ${rotulo}` };
}
