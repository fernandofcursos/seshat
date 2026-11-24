import { pgTable, uuid, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { usuariosTable } from "./usuarios";
import { cursosTable } from "./cursos";
import { escolasTable } from "./escolas";

export const coordenadorCursosTable = pgTable("coordenador_cursos", {
  escolaId: uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  usuarioId: uuid("usuario_id").notNull().references(() => usuariosTable.id, { onDelete: "cascade" }),
  cursoId: uuid("curso_id").notNull().references(() => cursosTable.id, { onDelete: "cascade" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.cursoId] })]);
