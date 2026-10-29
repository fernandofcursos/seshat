import { pgTable, uuid, varchar, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { requerimentoTiposTable } from "./requerimentos";

export const textosPadraoRequerimentosTable = pgTable("requerimentos_textos_padrao", {
  id: uuid("id").primaryKey().defaultRandom(),
  tipoId: uuid("tipo_id")
    .notNull()
    .references(() => requerimentoTiposTable.id, { onDelete: "cascade" }),
  titulo: varchar("titulo", { length: 200 }).notNull(),
  corpo: text("corpo").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  deletadoEm: timestamp("deletado_em", { withTimezone: true }),
});

export type TextoPadraoRequerimento = typeof textosPadraoRequerimentosTable.$inferSelect;
