// Limpeza do que a importação de alunos/professores gravou (simular por padrão).
// Uso:
//   DATABASE_URL=... npx tsx src/scripts/limpar-importacao-alunos.ts --escola <uuid> --json <a.json> [--json <b.json>] \
//     --ano 2026 --semestre 2 [--executar --confirmar <código>]
// Saída: um objeto JSON em stdout, só com contagens e nomes de cursos (nunca nome, CPF ou e-mail de pessoa);
// `"modo":"execucao"` só aparece quando a limpeza foi de fato executada.
// Códigos de saída: 0 ok; 2 bloqueada; 3 código não confere; 1 argumento inválido ou outro erro.
import { readFileSync, realpathSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { contratoV1Schema } from "../lib/importar-base-alunos/contrato.js";
import { ErroLimpeza, executarLimpeza, simularLimpeza } from "../lib/limpar-importacao-alunos/plano.js";
import type { RepositorioLimpeza } from "../lib/limpar-importacao-alunos/repositorio.js";

export type Argumentos = {
  escolaId: string; jsons: string[]; ano: number; semestre: number; executar: boolean; confirmar?: string;
};

export class ErroArgumento extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function lerArgumentos(argv: string[]): Argumentos {
  let escolaId: string | undefined;
  const jsons: string[] = [];
  let ano: number | undefined;
  let semestre: number | undefined;
  let executar = false;
  let confirmar: string | undefined;

  const valor = (i: number, nome: string): string => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new ErroArgumento(`${nome} exige um valor`);
    return v;
  };
  const inteiro = (v: string, nome: string): number => {
    if (!/^\d+$/.test(v)) throw new ErroArgumento(`${nome} deve ser um número inteiro`);
    return Number(v);
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "--escola": escolaId = valor(i, a); i++; break;
      case "--json": jsons.push(valor(i, a)); i++; break;
      case "--ano": ano = inteiro(valor(i, a), a); i++; break;
      case "--semestre": semestre = inteiro(valor(i, a), a); i++; break;
      case "--confirmar": confirmar = valor(i, a); i++; break;
      case "--executar": executar = true; break;
      default: throw new ErroArgumento(`argumento desconhecido: ${a}`);
    }
  }

  if (!escolaId) throw new ErroArgumento("--escola é obrigatório");
  if (!UUID.test(escolaId)) throw new ErroArgumento("--escola deve ser um UUID");
  if (jsons.length === 0) throw new ErroArgumento("informe ao menos um --json");
  if (ano === undefined) throw new ErroArgumento("--ano é obrigatório");
  if (semestre === undefined) throw new ErroArgumento("--semestre é obrigatório");
  if (semestre !== 1 && semestre !== 2) throw new ErroArgumento("--semestre deve ser 1 ou 2");
  if (executar && !confirmar) throw new ErroArgumento("--executar exige --confirmar <código>");
  return { escolaId, jsons, ano, semestre, executar, ...(confirmar ? { confirmar } : {}) };
}

/** União das siglas de `turmas[]` de cada JSON v1 de alunos, sem repetir (sem diferenciar maiúsculas). */
export function siglasDosJsons(caminhos: string[]): string[] {
  const vistas = new Map<string, string>();
  for (const caminho of caminhos) {
    let bruto: unknown;
    try {
      bruto = JSON.parse(readFileSync(caminho, "utf8"));
    } catch {
      throw new ErroArgumento(`não foi possível ler o JSON: ${caminho}`);
    }
    const r = contratoV1Schema.safeParse(bruto);
    if (!r.success) throw new ErroArgumento(`JSON fora do contrato v1 de alunos: ${caminho}`);
    for (const t of r.data.turmas) {
      const chave = t.sigla.trim().toLowerCase();
      if (chave && !vistas.has(chave)) vistas.set(chave, t.sigla.trim());
    }
  }
  return [...vistas.values()];
}

/** Roda o comando e devolve o código de saída; escreve a saída via `saida`/`erro`. */
export async function executarCli(
  argv: string[],
  criarRepo: (escolaId: string) => RepositorioLimpeza | Promise<RepositorioLimpeza>,
  saida: (texto: string) => void = (t) => console.log(t),
  erro: (texto: string) => void = (t) => console.error(t),
): Promise<number> {
  try {
    const a = lerArgumentos(argv);
    const p = { siglasImportadas: siglasDosJsons(a.jsons), ano: a.ano, semestre: a.semestre };
    const repo = await criarRepo(a.escolaId);
    const sim = await simularLimpeza(repo, p);
    if (!a.executar) {
      saida(JSON.stringify({
        modo: "simulacao", contagens: sim.contagens, bloqueios: sim.bloqueios,
        turmasMantidas: sim.turmasMantidas, cursosSemTurma: sim.cursosSemTurma, codigo: sim.codigo,
      }));
      return sim.bloqueios.length > 0 ? 2 : 0;
    }
    try {
      const contagens = await executarLimpeza(repo, p, a.confirmar!);
      saida(JSON.stringify({
        modo: "execucao", contagens, bloqueios: [], turmasMantidas: sim.turmasMantidas,
        cursosSemTurma: sim.cursosSemTurma, codigo: a.confirmar,
      }));
      return 0;
    } catch (e) {
      if (e instanceof ErroLimpeza) {
        erro(e.message);
        if (e.message.startsWith("bloqueada")) return 2;
        if (e.message.startsWith("código não confere")) return 3;
        return 1;
      }
      throw e;
    }
  } catch (e) {
    erro(e instanceof ErroArgumento || e instanceof ErroLimpeza ? e.message : `falhou: ${e instanceof Error ? e.name : "erro"}`);
    return 1;
  }
}

async function main() {
  // Import tardio: só abre a conexão com o banco quando o script roda de verdade.
  const { criarRepositorioLimpezaDrizzle } = await import("../lib/limpar-importacao-alunos/repositorio-drizzle.js");
  const codigo = await executarCli(process.argv.slice(2), criarRepositorioLimpezaDrizzle);
  const { pool } = await import("@workspace/db");
  await pool.end();
  process.exit(codigo);
}

/** Nome do arquivo sem extensão .ts/.js/.mts/.cjs… */
const semExtensao = (caminho: string) => basename(caminho).replace(/\.[cm]?[jt]s$/, "");

const caminhoReal = (caminho: string): string | undefined => {
  try { return realpathSync(caminho); } catch { return undefined; }
};

/**
 * Decide se o módulo foi chamado como script. Compara os caminhos reais (resolve links
 * simbólicos). "erro" quando argv[1] tem o nome deste script mas não é este arquivo: rodar
 * em silêncio e sair 0 esconderia que nada foi feito.
 */
export function decidirExecucaoDireta(argv1: string | undefined, arquivoModulo: string): "executar" | "ignorar" | "erro" {
  if (!argv1) return "ignorar";
  const real = caminhoReal(argv1);
  if (real !== undefined && real === caminhoReal(arquivoModulo)) return "executar";
  return semExtensao(argv1) === semExtensao(arquivoModulo) ? "erro" : "ignorar";
}

const decisao = decidirExecucaoDireta(process.argv[1], fileURLToPath(import.meta.url));
if (decisao === "executar") {
  main().catch(() => { console.error("falhou"); process.exit(1); });
} else if (decisao === "erro") {
  console.error("limpar-importacao-alunos: não foi possível confirmar o caminho do script; nada foi feito");
  process.exit(1);
}
