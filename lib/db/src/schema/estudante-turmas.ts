import { pgTable, uuid, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { estudantesTable } from "./estudantes";
import { turmasTable } from "./turmas";
import { escolasTable } from "./escolas";

// Turmas do estudante (um estudante pode estar em várias turmas).
// estudantes.turma_id continua sendo a turma principal e também consta aqui.
export const estudanteTurmasTable = pgTable("estudante_turmas", {
  id:          uuid("id").primaryKey().defaultRandom(),
  escolaId:    uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  estudanteId: uuid("estudante_id").notNull().references(() => estudantesTable.id, { onDelete: "cascade" }),
  turmaId:     uuid("turma_id").notNull().references(() => turmasTable.id, { onDelete: "restrict" }),
  criadoEm:    timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_estudante_turma").on(t.estudanteId, t.turmaId),
]);

export type EstudanteTurma = typeof estudanteTurmasTable.$inferSelect;
