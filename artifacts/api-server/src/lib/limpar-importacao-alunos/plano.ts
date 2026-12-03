// Regra da limpeza da importação de alunos: simular (só conta) e executar
// (apaga numa transação, conferindo o código mostrado na simulação).
import { createHash } from "node:crypto";
import {
  CONTAGENS_DIRETAS, normalizarSigla,
  type Contagens, type ContagensDiretas, type Levantamento, type ParametrosLimpeza, type RepositorioLimpeza,
} from "./repositorio.js";

// Erro com mensagem segura para devolver ao usuário (sem dados pessoais).
export class ErroLimpeza extends Error {}

/** Ordenação por unidade de código (determinística, independe de locale). */
const porCodigo = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** O que o código de confirmação amarra além das contagens. */
export type AlvoConfirmacao = ParametrosLimpeza & { escolaId: string };

/**
 * Primeiros 8 hex do sha256 de
 * `{ ano, contagens (chaves ordenadas), escolaId (minúsculo), semestre, siglas (normalizadas, sem repetir, ordenadas) }`.
 * Muda se as contagens, a escola, o ano/semestre ou a lista de siglas mudarem.
 */
export function codigoConfirmacao(c: Contagens, alvo: AlvoConfirmacao): string {
  const contagens = Object.fromEntries(Object.entries(c).sort(([a], [b]) => porCodigo(a, b)));
  const siglas = [...new Set(alvo.siglasImportadas.map(normalizarSigla))].sort(porCodigo);
  const conteudo = { ano: alvo.ano, contagens, escolaId: alvo.escolaId.toLowerCase(), semestre: alvo.semestre, siglas };
  return createHash("sha256").update(JSON.stringify(conteudo)).digest("hex").slice(0, 8);
}

/** Confere o que cada DELETE direto apagou contra as contagens; diverge → ErroLimpeza (rollback). */
export function conferirApagadas(esperadas: Contagens, apagadas: ContagensDiretas): void {
  for (const campo of CONTAGENS_DIRETAS) {
    if (apagadas[campo] !== esperadas[campo]) {
      throw new ErroLimpeza("contagem divergiu durante a execução; nada foi apagado");
    }
  }
}

export async function simularLimpeza(
  repo: RepositorioLimpeza, p: ParametrosLimpeza,
): Promise<Levantamento & { codigo: string }> {
  const l = await repo.levantar(p);
  return { ...l, codigo: codigoConfirmacao(l.contagens, { ...p, escolaId: repo.escolaId }) };
}

export async function executarLimpeza(
  repo: RepositorioLimpeza, p: ParametrosLimpeza, codigo: string,
): Promise<Contagens> {
  return repo.transacao(async (tx) => {
    const { contagens, bloqueios } = await tx.levantar(p);
    if (bloqueios.length > 0) {
      throw new ErroLimpeza(`bloqueada: ${bloqueios.map((b) => b.tipo).join(", ")}`);
    }
    if (codigoConfirmacao(contagens, { ...p, escolaId: repo.escolaId }) !== codigo) {
      throw new ErroLimpeza("código não confere; simule de novo");
    }
    await tx.apagar(p, contagens);
    await tx.registrarAuditoria(contagens);
    return contagens;
  });
}
