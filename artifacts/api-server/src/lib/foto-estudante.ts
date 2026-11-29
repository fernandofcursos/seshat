import { db, estudantesTable, eq, and } from "@workspace/db";
import { fotosTable } from "@workspace/db/schema";
import type { FotoCriptografada } from "./crypto.js";

/**
 * Grava a foto (já criptografada) de um estudante: upsert em `fotos` (entidade_tipo 'estudante'),
 * `estudantes.fotoId` e zera as colunas legadas de foto. Filtra pela escola quando há uma.
 * Retorna o id da foto e o estudante atualizado (null se não encontrado na escola).
 */
export async function gravarFotoEstudante(
  estudanteId: string,
  foto: FotoCriptografada,
  escolaId: string | null | undefined,
): Promise<{ fotoId: string; estudante: { id: string; usuarioId: string | null } | null }> {
  const [fotoRow] = await db.insert(fotosTable).values({
    entidadeTipo: "estudante", entidadeId: estudanteId,
    mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes,
    iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados,
  }).onConflictDoUpdate({
    target: [fotosTable.entidadeTipo, fotosTable.entidadeId],
    set: { mimeType: foto.mimeType, tamanhoBytes: foto.tamanhoBytes, iv: foto.iv, hashIntegridade: foto.hash, dados: foto.dadosCriptografados, atualizadoEm: new Date() },
  }).returning({ id: fotosTable.id });

  const [estudante] = await db
    .update(estudantesTable)
    .set({
      fotoId: fotoRow.id, atualizadoEm: new Date(),
      // Nullifica colunas legadas ao migrar para fotosTable
      fotoStorageKey: null, fotoIv: null, fotoMimeType: null,
      fotoTamanhoBytes: null, fotoHashIntegridade: null, fotoDados: null,
    })
    .where(and(eq(estudantesTable.id, estudanteId), escolaId ? eq(estudantesTable.escolaId, escolaId) : undefined))
    .returning({ id: estudantesTable.id, usuarioId: estudantesTable.usuarioId });

  return { fotoId: fotoRow.id, estudante: estudante ?? null };
}
