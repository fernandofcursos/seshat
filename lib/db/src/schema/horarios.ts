import {
  pgTable, uuid, smallint, time, varchar, integer,
  timestamp, unique, index,
} from "drizzle-orm/pg-core";
import { turmasTable } from "./turmas";
import { disciplinaOfertasTable } from "./disciplina-ofertas";
import { servidoresTable } from "./servidores";
import { escolasTable } from "./escolas";

export const horariosAulasTable = pgTable("horarios_aulas", {
  id:                 uuid("id").primaryKey().defaultRandom(),
  escolaId:           uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  turmaId:            uuid("turma_id").notNull().references(() => turmasTable.id, { onDelete: "cascade" }),
  disciplinaOfertaId: uuid("disciplina_oferta_id").references(() => disciplinaOfertasTable.id, { onDelete: "set null" }),
  diaSemana:          smallint("dia_semana").notNull(),
  horaInicio:         time("hora_inicio").notNull(),
  horaFim:            time("hora_fim").notNull(),
  // Professor da aula (importação de professores); nulo para horários manuais/Urania
  servidorId:         uuid("servidor_id").references(() => servidoresTable.id, { onDelete: "set null" }),
  sala:               varchar("sala", { length: 50 }),
  ano:                integer("ano").notNull(),
  semestre:           smallint("semestre").notNull(),
  criadoEm:           timestamp("criado_em",    { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:       timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  // Com o professor: dois professores podem dar aula na mesma turma e hora; sem professor, um por slot
  unique("uq_slot_turma").on(t.turmaId, t.diaSemana, t.horaInicio, t.ano, t.semestre, t.servidorId).nullsNotDistinct(),
  index("idx_horarios_turma").on(t.turmaId, t.ano, t.semestre),
  index("idx_horarios_servidor").on(t.servidorId, t.ano, t.semestre),
]);

export type HorarioAula = typeof horariosAulasTable.$inferSelect;
