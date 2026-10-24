// lib/db/src/schema/almoxarifado.ts
import {
  pgTable, uuid, varchar, text, boolean, integer, numeric,
  timestamp, date, check, uniqueIndex, index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { usuariosTable } from "./usuarios";

export const almoxarifadoCategoriasTable = pgTable("almoxarifado_categorias", {
  id:        uuid("id").primaryKey().defaultRandom(),
  nome:      varchar("nome", { length: 100 }).notNull().unique(),
  descricao: text("descricao"),
  ativo:     boolean("ativo").default(true).notNull(),
  criadoEm:  timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoFornecedoresTable = pgTable("almoxarifado_fornecedores", {
  id:       uuid("id").primaryKey().defaultRandom(),
  nome:     varchar("nome", { length: 150 }).notNull(),
  cnpj:     varchar("cnpj", { length: 14 }),
  contato:  varchar("contato", { length: 100 }),
  ativo:    boolean("ativo").default(true).notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoItensTable = pgTable("almoxarifado_itens", {
  id:               uuid("id").primaryKey().defaultRandom(),
  categoriaId:      uuid("categoria_id").references(() => almoxarifadoCategoriasTable.id, { onDelete: "set null" }),
  nome:             varchar("nome", { length: 150 }).notNull(),
  descricao:        text("descricao"),
  unidadeMedida:    varchar("unidade_medida", { length: 20 }).notNull(),
  tipo:             varchar("tipo", { length: 20 }).notNull(), // 'consumivel' | 'emprestavel'
  prazoPadraoDias:  integer("prazo_padrao_dias"),
  estoqueMinimo:    numeric("estoque_minimo", { precision: 10, scale: 2 }).default("0").notNull(),
  pontoReposicao:   numeric("ponto_reposicao", { precision: 10, scale: 2 }).default("0").notNull(),
  controlaLote:     boolean("controla_lote").default(false).notNull(),
  ativo:            boolean("ativo").default(true).notNull(),
  criadoEm:         timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:     timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoSaldosTable = pgTable("almoxarifado_saldos", {
  itemId:              uuid("item_id").primaryKey().references(() => almoxarifadoItensTable.id, { onDelete: "cascade" }),
  quantidadeFisica:    numeric("quantidade_fisica", { precision: 10, scale: 2 }).default("0").notNull(),
  quantidadeReservada: numeric("quantidade_reservada", { precision: 10, scale: 2 }).default("0").notNull(),
  atualizadoEm:        timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoMovimentosTable = pgTable("almoxarifado_movimentos", {
  id:              uuid("id").primaryKey().defaultRandom(),
  itemId:          uuid("item_id").notNull().references(() => almoxarifadoItensTable.id, { onDelete: "restrict" }),
  tipo:            varchar("tipo", { length: 20 }).notNull(), // 'entrada'|'saida'|'ajuste'|'estorno'
  quantidade:      numeric("quantidade", { precision: 10, scale: 2 }).notNull(),
  motivo:          varchar("motivo", { length: 60 }).notNull(),
  referenciaTipo:  varchar("referencia_tipo", { length: 30 }),
  referenciaId:    uuid("referencia_id"),
  lote:            varchar("lote", { length: 60 }),
  validade:        date("validade"),
  fornecedorId:    uuid("fornecedor_id").references(() => almoxarifadoFornecedoresTable.id, { onDelete: "set null" }),
  estornoDe:       uuid("estorno_de_id").references((): any => almoxarifadoMovimentosTable.id, { onDelete: "set null" }),
  idempotenciaKey: varchar("idempotencia_key", { length: 100 }).unique(),
  registradoPorId: uuid("registrado_por_id").notNull().references(() => usuariosTable.id, { onDelete: "restrict" }),
  observacao:      text("observacao"),
  criadoEm:        timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoSolicitacoesTable = pgTable("almoxarifado_solicitacoes", {
  id:            uuid("id").primaryKey().defaultRandom(),
  solicitanteId: uuid("solicitante_id").notNull().references(() => usuariosTable.id, { onDelete: "restrict" }),
  status:        varchar("status", { length: 30 }).notNull().default("rascunho"),
  observacao:    text("observacao"),
  parecer:       text("parecer"),
  aprovadoPorId: uuid("aprovado_por_id").references(() => usuariosTable.id, { onDelete: "set null" }),
  aprovadoEm:    timestamp("aprovado_em", { withTimezone: true }),
  criadoEm:      timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:  timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const almoxarifadoSolicitacaoItensTable = pgTable("almoxarifado_solicitacao_itens", {
  id:                  uuid("id").primaryKey().defaultRandom(),
  solicitacaoId:       uuid("solicitacao_id").notNull().references(() => almoxarifadoSolicitacoesTable.id, { onDelete: "cascade" }),
  itemId:              uuid("item_id").notNull().references(() => almoxarifadoItensTable.id, { onDelete: "restrict" }),
  quantidadeSolicitada: numeric("quantidade_solicitada", { precision: 10, scale: 2 }).notNull(),
  quantidadeAprovada:  numeric("quantidade_aprovada", { precision: 10, scale: 2 }),
  observacaoItem:      text("observacao_item"),
});

export const almoxarifadoReservasTable = pgTable("almoxarifado_reservas", {
  id:            uuid("id").primaryKey().defaultRandom(),
  solicitacaoId: uuid("solicitacao_id").notNull().references(() => almoxarifadoSolicitacoesTable.id, { onDelete: "cascade" }),
  itemId:        uuid("item_id").notNull().references(() => almoxarifadoItensTable.id, { onDelete: "restrict" }),
  quantidade:    numeric("quantidade", { precision: 10, scale: 2 }).notNull(),
  criadoEm:      timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("uq_reserva_solicitacao_item").on(t.solicitacaoId, t.itemId),
]);

export const almoxarifadoEmprestimosTable = pgTable("almoxarifado_emprestimos", {
  id:                 uuid("id").primaryKey().defaultRandom(),
  solicitacaoItemId:  uuid("solicitacao_item_id").notNull().references(() => almoxarifadoSolicitacaoItensTable.id, { onDelete: "restrict" }),
  dataPrazoDevolucao: date("data_prazo_devolucao").notNull(),
  dataRetirada:       timestamp("data_retirada", { withTimezone: true }),
  dataDevolucao:      timestamp("data_devolucao", { withTimezone: true }),
  status:             varchar("status", { length: 20 }).notNull().default("pendente"),
  registradoPorId:    uuid("registrado_por_id").references(() => usuariosTable.id, { onDelete: "set null" }),
  observacao:         text("observacao"),
  notificacaoAtrasoEm: timestamp("notificacao_atraso_em", { withTimezone: true }),
  criadoEm:           timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm:       timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
});

// ── Zod schemas ───────────────────────────────────────────────────────────────

export const insertCategoriaSchema = createInsertSchema(almoxarifadoCategoriasTable)
  .omit({ id: true, criadoEm: true });
export const insertFornecedorSchema = createInsertSchema(almoxarifadoFornecedoresTable)
  .omit({ id: true, criadoEm: true });
export const insertItemSchema = createInsertSchema(almoxarifadoItensTable, {
  tipo: z.enum(["consumivel", "emprestavel"]),
}).omit({ id: true, criadoEm: true, atualizadoEm: true });
export const insertSolicitacaoSchema = createInsertSchema(almoxarifadoSolicitacoesTable)
  .omit({ id: true, status: true, parecer: true, aprovadoPorId: true, aprovadoEm: true, criadoEm: true, atualizadoEm: true });

// ── Types ─────────────────────────────────────────────────────────────────────

export type AlmoxarifadoCategoria = typeof almoxarifadoCategoriasTable.$inferSelect;
export type AlmoxarifadoFornecedor = typeof almoxarifadoFornecedoresTable.$inferSelect;
export type AlmoxarifadoItem = typeof almoxarifadoItensTable.$inferSelect;
export type AlmoxarifadoSaldo = typeof almoxarifadoSaldosTable.$inferSelect;
export type AlmoxarifadoMovimento = typeof almoxarifadoMovimentosTable.$inferSelect;
export type AlmoxarifadoSolicitacao = typeof almoxarifadoSolicitacoesTable.$inferSelect;
export type AlmoxarifadoSolicitacaoItem = typeof almoxarifadoSolicitacaoItensTable.$inferSelect;
export type AlmoxarifadoReserva = typeof almoxarifadoReservasTable.$inferSelect;
export type AlmoxarifadoEmprestimo = typeof almoxarifadoEmprestimosTable.$inferSelect;
