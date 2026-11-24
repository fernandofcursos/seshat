import { pgTable, uuid, text, char, smallint, integer, time, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { escolasTable } from "./escolas";
import { usuariosTable } from "./usuarios";
import { turmasTable } from "./turmas";
import { disciplinaOfertasTable } from "./disciplina-ofertas";

// Cadastro do servidor (professor, coordenador, outro), com ou sem e-mail.
// Importado do JSON v1 da automação importar_professores_seshat; vira usuário
// (usuario_id) quando houver e-mail. A chave e o e-mail só ficam como hash/cifrados.
export const servidoresTable = pgTable("servidores", {
  id:             uuid("id").primaryKey().defaultRandom(),
  escolaId:       uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  chaveHash:      char("chave_hash", { length: 64 }).notNull(),
  nomeHash:       char("nome_hash", { length: 64 }).notNull(),
  nome:           text("nome"),
  emailEncrypted: text("email_encrypted"),
  emailHash:      char("email_hash", { length: 64 }),
  usuarioId:      uuid("usuario_id").unique().references(() => usuariosTable.id, { onDelete: "set null" }),
  perfis:         text("perfis").array(),
  funcoes:        text("funcoes").array(),
  abas:           text("abas").array(),
  cargasTexto:    text("cargas_texto"),
  cargaHoraria:   smallint("carga_horaria"),
  criadoEm:       timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:   timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  deletadoEm:     timestamp("deletado_em", { withTimezone: true }),
}, (t) => [
  uniqueIndex("uq_servidores_chave").on(t.escolaId, t.chaveHash),
  index("idx_servidores_nome_hash").on(t.escolaId, t.nomeHash),
  index("idx_servidores_email_hash").on(t.emailHash),
]);

// O que o servidor leciona no semestre: turma × oferta (disciplina × curso × turno).
export const servidorVinculosTable = pgTable("servidor_vinculos", {
  id:                 uuid("id").primaryKey().defaultRandom(),
  escolaId:           uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  servidorId:         uuid("servidor_id").notNull().references(() => servidoresTable.id, { onDelete: "cascade" }),
  turmaId:            uuid("turma_id").notNull().references(() => turmasTable.id, { onDelete: "cascade" }),
  disciplinaOfertaId: uuid("disciplina_oferta_id").notNull().references(() => disciplinaOfertasTable.id, { onDelete: "cascade" }),
  ano:                integer("ano").notNull(),
  semestre:           smallint("semestre").notNull(),
  turmaArquivoEmails: text("turma_arquivo_emails"),
  criadoEm:           timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_servidor_vinculo").on(t.servidorId, t.turmaId, t.disciplinaOfertaId, t.ano, t.semestre),
  index("idx_servidor_vinculos_semestre").on(t.servidorId, t.ano, t.semestre),
]);

// Atividades fora de aula do servidor no semestre (CPIP, coordenação, regência…).
export const servidorJornadaTable = pgTable("servidor_jornada", {
  id:         uuid("id").primaryKey().defaultRandom(),
  escolaId:   uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  servidorId: uuid("servidor_id").notNull().references(() => servidoresTable.id, { onDelete: "cascade" }),
  ano:        integer("ano").notNull(),
  semestre:   smallint("semestre").notNull(),
  diaSemana:  smallint("dia_semana").notNull(),
  horaInicio: time("hora_inicio").notNull(),
  horaFim:    time("hora_fim"),
  atividade:  text("atividade").notNull(),
  texto:      text("texto"),
  criadoEm:   timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("idx_servidor_jornada_semestre").on(t.servidorId, t.ano, t.semestre),
]);

export type Servidor = typeof servidoresTable.$inferSelect;
export type ServidorVinculo = typeof servidorVinculosTable.$inferSelect;
export type ServidorJornada = typeof servidorJornadaTable.$inferSelect;
