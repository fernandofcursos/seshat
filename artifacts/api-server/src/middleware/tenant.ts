import { Request, Response, NextFunction } from "express";
import { db, sql } from "@workspace/db";

/** Opções do BEGIN (ex.: `{ isolationLevel: "repeatable read" }`), repassadas ao db.transaction. */
export type OpcoesTransacao = Parameters<typeof db.transaction>[1];

export async function withTenant<T>(escolaId: string, fn: (tx: any) => Promise<T>, opcoes?: OpcoesTransacao): Promise<T> {
  return await db.transaction(async (tx) => {
    // SET não aceita parâmetro ($1) no Postgres; set_config(..., true) equivale a SET LOCAL
    await tx.execute(sql`select set_config('app.current_escola_id', ${escolaId}, true)`);
    await tx.execute(sql`select set_config('app.is_super_admin', 'false', true)`);
    return await fn(tx);
  }, opcoes);
}

export async function withSuperAdmin<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL app.is_super_admin = 'true'`);
    return await fn(tx);
  });
}

export function requireTenant(req: Request, res: Response, next: NextFunction) {
  const escolaId = (req as any).escolaId;
  if (!escolaId) {
    return res.status(400).json({ error: "Contexto de escola não definido." });
  }
  res.locals.escolaId = escolaId;
  next();
}
