// Regra da limpeza da importação de alunos: simular (só conta) e executar
// (apaga numa transação, conferindo o código mostrado na simulação).
import { createHash } from "node:crypto";
import type { Contagens, Levantamento, ParametrosLimpeza, RepositorioLimpeza } from "./repositorio.js";

// Erro com mensagem segura para devolver ao usuário (sem dados pessoais).
export class ErroLimpeza extends Error {}

/** Primeiros 8 hex do sha256 das contagens com as chaves ordenadas. */
export function codigoConfirmacao(c: Contagens): string {
  const ordenadas = Object.fromEntries(Object.entries(c).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return createHash("sha256").update(JSON.stringify(ordenadas)).digest("hex").slice(0, 8);
}

export async function simularLimpeza(
  repo: RepositorioLimpeza, p: ParametrosLimpeza,
): Promise<Levantamento & { codigo: string }> {
  const l = await repo.levantar(p);
  return { ...l, codigo: codigoConfirmacao(l.contagens) };
}

export async function executarLimpeza(
  repo: RepositorioLimpeza, p: ParametrosLimpeza, codigo: string,
): Promise<Contagens> {
  return repo.transacao(async (tx) => {
    const { contagens, bloqueios } = await tx.levantar(p);
    if (bloqueios.length > 0) {
      throw new ErroLimpeza(`bloqueada: ${bloqueios.map((b) => b.tipo).join(", ")}`);
    }
    if (codigoConfirmacao(contagens) !== codigo) {
      throw new ErroLimpeza("código não confere; simule de novo");
    }
    await tx.apagar(p);
    await tx.registrarAuditoria(contagens);
    return contagens;
  });
}
