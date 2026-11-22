import { pgTable, uuid, text, char, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { estudantesTable } from "./estudantes";
import { usuariosTable } from "./usuarios";
import { escolasTable } from "./escolas";

// Responsável como contato do estudante (importado do Banco Geral ou cadastrado).
// Vira usuário do sistema quando tiver e-mail (usuario_id).
// chave_hash = SHA-256 da chave do JSON (a chave "cpf:..." contém o CPF).
export const responsaveisTable = pgTable("responsaveis", {
  id:             uuid("id").primaryKey().defaultRandom(),
  escolaId:       uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  chaveHash:      char("chave_hash", { length: 64 }).notNull(),
  nome:           text("nome"),
  cpfEncrypted:   text("cpf_encrypted"),
  cpfHash:        char("cpf_hash", { length: 64 }),
  telefones:      text("telefones").array(),
  emailEncrypted: text("email_encrypted"),
  emailHash:      char("email_hash", { length: 64 }),
  usuarioId:      uuid("usuario_id").references(() => usuariosTable.id, { onDelete: "set null" }).unique(),
  criadoEm:       timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:   timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  deletadoEm:     timestamp("deletado_em", { withTimezone: true }),
}, (t) => [
  uniqueIndex("uq_responsavel_chave").on(t.escolaId, t.chaveHash),
]);

// Vínculo responsável (contato) ↔ estudante, com parentesco e se é o responsável legal.
// O vínculo usuário↔estudante do portal (responsaveis_estudantes) é derivado deste
// quando o responsável tem usuario_id.
export const responsavelEstudantesTable = pgTable("responsavel_estudantes", {
  id:            uuid("id").primaryKey().defaultRandom(),
  escolaId:      uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  responsavelId: uuid("responsavel_id").notNull().references(() => responsaveisTable.id, { onDelete: "cascade" }),
  estudanteId:   uuid("estudante_id").notNull().references(() => estudantesTable.id, { onDelete: "cascade" }),
  parentesco:    text("parentesco"),
  legal:         boolean("legal").notNull().default(true),
  criadoEm:      timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:  timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_responsavel_estudante_contato").on(t.responsavelId, t.estudanteId),
]);

export type Responsavel = typeof responsaveisTable.$inferSelect;
export type ResponsavelEstudanteContato = typeof responsavelEstudantesTable.$inferSelect;
