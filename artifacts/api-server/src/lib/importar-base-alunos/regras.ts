// Regras puras da importação da base de alunos: mescla (null não sobrescreve),
// listas aditivas, módulo da turma, registro gerado e tratamento do CPF.
import { createHash } from "crypto";

export const MODULOS_TURMA = ["I", "II", "III", "IV", "V", "VI", "Bimestre", "Semestre", "Anual"] as const;
export type ModuloTurma = typeof MODULOS_TURMA[number];

const ROMANOS: Record<string, ModuloTurma> = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI" };

function vazio(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

// Patch com as chaves cujo valor novo é não-nulo, não-vazio e diferente do atual.
export function mesclar<T extends Record<string, unknown>>(atual: T, novo: Partial<T>): Partial<T> {
  const patch: Partial<T> = {};
  for (const k of Object.keys(novo) as (keyof T)[]) {
    const v = novo[k];
    if (vazio(v)) continue;
    if (atual[k] === v) continue;
    patch[k] = v;
  }
  return patch;
}

const digitos = (s: string) => s.replace(/\D/g, "");

// União aditiva de telefones: mantém os atuais, acrescenta os de dígitos novos.
export function unirTelefones(atual: string[] | null, novos: string[] | null): string[] {
  const resultado = [...(atual ?? [])];
  const vistos = new Set(resultado.map(digitos));
  for (const t of novos ?? []) {
    const d = digitos(t);
    if (!d || vistos.has(d)) continue;
    vistos.add(d);
    resultado.push(t);
  }
  return resultado;
}

// "1".."6" → I..VI; "Único" pelo período (bimestre/semestre/anual); sem período → null.
export function mapearModulo(modulo: string | null, periodo: string | null): ModuloTurma | null {
  if (!modulo) return null;
  const m = modulo.trim();
  if (ROMANOS[m]) return ROMANOS[m];
  if (/^[uú]nico$/i.test(m)) {
    const p = (periodo ?? "").toLowerCase();
    if (p.includes("bimestre")) return "Bimestre";
    if (p.includes("semestre")) return "Semestre";
    if (p.includes("anual") || /\bano\b/.test(p)) return "Anual";
  }
  return null;
}

export function sha256(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}

// BG-<id> (tentativa 1), BG-<id>-2, -3…; sem ID: BG-<8 hex do SHA-256 da chave>.
export function registroCandidato(idBancoGeral: string | null, chave: string, tentativa: number): string {
  const base = `BG-${idBancoGeral ?? sha256(chave).slice(0, 8)}`;
  return tentativa <= 1 ? base : `${base}-${tentativa}`;
}

export function hashCpf(cpf: string | null): string | null {
  const d = digitos(cpf ?? "");
  return d ? sha256(d) : null;
}

export function mascararCpf(cpf: string | null): string | null {
  const d = digitos(cpf ?? "");
  if (!d) return null;
  const fim = d.slice(-4).padStart(4, "*");
  return `***.***.*${fim.slice(0, 2)}-${fim.slice(2)}`;
}
