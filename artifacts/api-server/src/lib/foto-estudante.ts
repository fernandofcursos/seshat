import { db, estudantesTable, eq, and } from "@workspace/db";
import { fotosTable } from "@workspace/db/schema";
import type { FotoCriptografada } from "./crypto.js";

/** `db` ou uma transação (`db.transaction(async (tx) => ...)`). */
export type ExecutorFoto = Pick<typeof db, "select" | "insert" | "update">;

/**
 * Grava a foto (já criptografada) de um estudante: upsert em `fotos` (entidade_tipo 'estudante'),
 * `estudantes.fotoId` e zera as colunas legadas de foto. Com `escolaId`, só estudante dessa escola:
 * fora dela nada é gravado (nem a linha em `fotos`).
 * Retorna o id da foto e o estudante atualizado, ou null se o estudante não foi encontrado.
 */
export async function gravarFotoEstudante(
  estudanteId: string,
  foto: FotoCriptografada,
  escolaId: string | null | undefined,
  executor: ExecutorFoto = db,
): Promise<{ fotoId: string; estudante: { id: string; usuarioId: string | null } } | null> {
  const filtroEscola = escolaId ? eq(estudantesTable.escolaId, escolaId) : undefined;

  // Confere o estudante na escola antes de gravar qualquer coisa
  const [existe] = await executor
    .select({ id: estudantesTable.id })
    .from(estudantesTable)
    .where(and(eq(estudantesTable.id, estudanteId), filtroEscola));
  if (!existe) return null;

  const [fotoRow] = await executor.insert(fotosTable).values({
    entidadeTipo: "estudante", entidadeId: estudanteId,
    mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes,
    iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados,
  }).onConflictDoUpdate({
    target: [fotosTable.entidadeTipo, fotosTable.entidadeId],
    set: { mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes, iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados, atualizadoEm: new Date() },
  }).returning({ id: fotosTable.id });

  const [estudante] = await executor
    .update(estudantesTable)
    .set({
      fotoId: fotoRow.id, atualizadoEm: new Date(),
      // Nullifica colunas legadas ao migrar para fotosTable
      fotoStorageKey: null, fotoIv: null, fotoMimeType: null,
      fotoTamanhoBytes: null, fotoHashIntegridade: null, fotoDados: null,
    })
    .where(and(eq(estudantesTable.id, estudanteId), filtroEscola))
    .returning({ id: estudantesTable.id, usuarioId: estudantesTable.usuarioId });

  return estudante ? { fotoId: fotoRow.id, estudante } : null;
}
