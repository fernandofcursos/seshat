import { pgTable, uuid, text, timestamp, boolean, varchar, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { escolasTable } from "./escolas";

export const cursosTable = pgTable("cursos", {
  id: uuid("id").primaryKey().defaultRandom(),
  escolaId: uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  sigla: varchar("sigla", { length: 30 }).notNull(),
  nome: text("nome").notNull(),
  descricao: text("descricao"),
  // Cursos de módulo menor têm limite de 2 disciplinas por estudante
  moduloMenor: boolean("modulo_menor").notNull().default(false),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  deletadoEm: timestamp("deletado_em", { withTimezone: true }),
}, (t) => [
  // Unicidade por escola (não global): duas escolas podem ter o mesmo curso.
  uniqueIndex("uq_cursos_escola_sigla").on(t.escolaId, t.sigla),
  uniqueIndex("uq_cursos_escola_nome").on(t.escolaId, t.nome),
]);

export const insertCursoSchema = createInsertSchema(cursosTable, {
  sigla: z.string().min(1).max(30).toUpperCase(),
}).omit({
  id: true, criadoEm: true, atualizadoEm: true, deletadoEm: true,
});
export type InsertCurso = z.infer<typeof insertCursoSchema>;
export type Curso = typeof cursosTable.$inferSelect;
