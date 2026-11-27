// Cobertura das importações JSON (carga inicial): quanto do arquivo entrou e por que o
// resto não entrou. Os motivos nunca trazem o nome da pessoa — o resumo é compartilhável.
import type { ResultadoImportacao } from "./importar-base-alunos/importar.js";
import type { ContratoV1 } from "./importar-base-alunos/contrato.js";
import type { ResultadoImportacaoProfessores } from "./importar-professores-seshat/importar.js";
import type { ContratoProfessoresV1 } from "./importar-professores-seshat/contrato.js";

/** Meta da carga: estritamente superior a este percentual. */
export const META_COBERTURA = 98;

export type Indicador = { rotulo: string; gravados: number; total: number; percentual: number | null; atingiu: boolean };
export type MotivoErro = { motivo: string; quantidade: number };
export type Cobertura = { meta: number; indicadores: Indicador[]; motivos: MotivoErro[] };

export function indicador(rotulo: string, gravados: number, total: number): Indicador {
  return {
    rotulo, gravados, total,
    // Para baixo, a 1 casa: 97,95% nunca aparece como 98,0%.
    percentual: total ? Math.floor((gravados * 1000) / total) / 10 : null,
    atingiu: total > 0 && gravados * 100 > META_COBERTURA * total,
  };
}

/** Tira o prefixo `Aluno "…": ` / `Servidor "…": ` (nome da pessoa); o resto é o motivo. */
export function motivoDoErro(erro: string): string {
  return erro.replace(/^(?:Aluno|Servidor) "[\s\S]*?": /, "");
}

export function agruparErros(erros: string[]): MotivoErro[] {
  const contagem = new Map<string, number>();
  for (const e of erros) {
    const m = motivoDoErro(e);
    contagem.set(m, (contagem.get(m) ?? 0) + 1);
  }
  return [...contagem]
    .map(([motivo, quantidade]) => ({ motivo, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.motivo.localeCompare(b.motivo, "pt-BR"));
}

export function coberturaAlunos(r: ResultadoImportacao, c: ContratoV1): Cobertura {
  return {
    meta: META_COBERTURA,
    indicadores: [indicador("Alunos", r.estudantes.criados + r.estudantes.atualizados, c.estudantes.length)],
    motivos: agruparErros(r.erros),
  };
}

export function coberturaProfessores(r: ResultadoImportacaoProfessores, c: ContratoProfessoresV1): Cobertura {
  // Mesma regra da importação: vale a primeira ocorrência de cada chave.
  const unicos = new Map<string, boolean>();
  for (const s of c.servidores) if (!unicos.has(s.chave)) unicos.set(s.chave, s.grade_completa);
  const comGrade = [...unicos.values()].filter(Boolean).length;
  return {
    meta: META_COBERTURA,
    indicadores: [
      indicador("Servidores", r.servidores.criados + r.servidores.atualizados, unicos.size),
      indicador("Grades", r.grade.substituidas, comGrade),
    ],
    motivos: agruparErros(r.erros),
  };
}
