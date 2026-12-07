import { pgTable, uuid, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { escolasTable } from "./escolas";

export const turnosTable = pgTable("turnos", {
  id: uuid("id").primaryKey().defaultRandom(),
  escolaId: uuid("escola_id").notNull().default(sql`escola_id_da_sessao()`).references(() => escolasTable.id, { onDelete: "restrict" }),
  nome: text("nome").notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_turnos_escola_nome").on(t.escolaId, t.nome),
]);

export const insertTurnoSchema = createInsertSchema(turnosTable).omit({ id: true, escolaId: true, criadoEm: true });
export type InsertTurno = z.infer<typeof insertTurnoSchema>;
export type Turno = typeof turnosTable.$inferSelect;
