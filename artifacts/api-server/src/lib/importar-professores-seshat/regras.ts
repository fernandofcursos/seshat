// Regras puras da importação de professores e grade: normalização (igual à da automação),
// hashes, sigla gerada para disciplinas, união de listas e remoção de repetidos.
import { createHash } from "crypto";

export { mesclar } from "../importar-base-alunos/regras.js";

// NFKD, sem marcas de acento, maiúsculas, espaços colapsados (prof_seshat_leitura.normalizar).
export function normalizar(texto: string | null): string {
  if (texto === null || texto === undefined) return "";
  return texto
    .replace(/ /g, " ")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

export function sha256(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}

// Mesmo hash de usuarios.email_hash.
export function hashEmail(email: string): string {
  return sha256(email.trim().toLowerCase());
}

export function chaveNome(nome: string): string {
  return `nome:${normalizar(nome)}`;
}

const LIGACAO = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "EM", "PARA", "A", "O", "AS", "OS", "COM", "NA", "NO"]);
const MAX_SIGLA = 20;

// Iniciais das palavras (sem as de ligação); uma palavra só → 3 primeiras letras.
// Tentativa > 1 acrescenta o número, cortando a base para caber em 20 caracteres.
export function siglaCandidata(nome: string, tentativa: number): string {
  const palavras = normalizar(nome).replace(/[^A-Z0-9 ]/g, " ").split(" ").filter(Boolean);
  const uteis = palavras.filter((p) => !LIGACAO.has(p));
  const usadas = uteis.length ? uteis : palavras;
  let base = usadas.length === 1 ? usadas[0].slice(0, 3) : usadas.map((p) => p[0]).join("");
  if (!base) base = "DISC";
  const sufixo = tentativa > 1 ? String(tentativa) : "";
  return base.slice(0, MAX_SIGLA - sufixo.length) + sufixo;
}

// União aditiva: mantém a ordem dos atuais e acrescenta os novos sem repetir.
export function unirListas(atual: string[] | null, novos: string[] | null): string[] | null {
  const r = [...(atual ?? [])];
  for (const n of novos ?? []) if (!r.includes(n)) r.push(n);
  return r.length ? r : null;
}

export function semRepetidos<T>(itens: T[], chave: (t: T) => string): T[] {
  const vistos = new Set<string>();
  return itens.filter((t) => {
    const k = chave(t);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}
