import { pgTable, uuid, text, timestamp, date, integer, varchar, char, customType, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { turmasTable } from "./turmas";
import { usuariosTable } from "./usuarios";
import { fotosTable } from "./fotos";
import { escolasTable } from "./escolas";

// Fase 5: customType para armazenar bytes (foto criptografada AES-256) diretamente no PostgreSQL
const bytesAsBuffer = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() { return "bytea"; },
  toDriver(value: Buffer): Buffer { return value; },
  fromDriver(value: Buffer): Buffer { return value; },
});

export const estudantesTable = pgTable("estudantes", {
  id: uuid("id").primaryKey().defaultRandom(),
  escolaId: uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  nome: text("nome").notNull(),
  registro: text("registro").notNull().unique(),
  observacao: text("observacao"),
  turmaId: uuid("turma_id").notNull().references(() => turmasTable.id, { onDelete: "restrict" }),
  fotoStorageKey: varchar("foto_storage_key", { length: 200 }),
  fotoIv: char("foto_iv", { length: 24 }),
  fotoMimeType: varchar("foto_mime_type", { length: 20 }),
  fotoTamanhoBytes: integer("foto_tamanho_bytes"),
  fotoHashIntegridade: char("foto_hash_integridade", { length: 64 }),
  fotoDados: bytesAsBuffer("foto_dados"),
  fotoId: uuid("foto_id").references(() => fotosTable.id, { onDelete: "set null" }),
  dataNascimento: date("data_nascimento"),
  // Dados do Banco Geral (importação JSON v1) — todos opcionais
  chaveImportacao: text("chave_importacao"),
  idBancoGeral: text("id_banco_geral"),
  nomeMae: text("nome_mae"),
  filiacao2: text("filiacao_2"),
  sexo: text("sexo"),
  cpfEncrypted: text("cpf_encrypted"),
  cpfHash: char("cpf_hash", { length: 64 }),
  telefones: text("telefones").array(),
  anee: text("anee"),
  dataMatricula: date("data_matricula"),
  usuarioId: uuid("usuario_id").references(() => usuariosTable.id, { onDelete: "set null" }).unique(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  deletadoEm: timestamp("deletado_em", { withTimezone: true }),
}, (t) => [
  // Identidade da importação do Banco Geral (JSON v1): uma chave por escola
  uniqueIndex("uq_estudantes_chave_importacao")
    .on(t.escolaId, t.chaveImportacao)
    .where(sql`${t.chaveImportacao} IS NOT NULL AND ${t.deletadoEm} IS NULL`),
]);

export const estudanteEmailsTable = pgTable("estudante_emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  estudanteId: uuid("estudante_id").notNull().references(() => estudantesTable.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  tipo: text("tipo").$type<"proprio" | "responsavel">().notNull(),
});

export type Estudante = typeof estudantesTable.$inferSelect;
export type EstudanteEmail = typeof estudanteEmailsTable.$inferSelect;
