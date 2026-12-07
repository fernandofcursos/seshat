import { db, turnosTable, eq, and, inArray } from "@workspace/db";

/**
 * Chaves estrangeiras não checam RLS: um turnoId vindo do cliente precisa ser conferido contra a
 * escola do usuário. Retorna true se ALGUM dos turnos não pertence à escola (ou não existe).
 * Sem escola no contexto (super admin sem escola) mantém o comportamento anterior: não restringe.
 */
export async function turnosForaDaEscola(
  turnoIds: ReadonlyArray<string | null | undefined>,
  escolaId: string | null | undefined,
): Promise<boolean> {
  if (!escolaId) return false;
  const ids = [...new Set(turnoIds.filter((t): t is string => !!t))];
  if (ids.length === 0) return false;
  const rows = await db
    .select({ id: turnosTable.id })
    .from(turnosTable)
    .where(and(inArray(turnosTable.id, ids), eq(turnosTable.escolaId, escolaId)));
  return rows.length !== ids.length;
}
