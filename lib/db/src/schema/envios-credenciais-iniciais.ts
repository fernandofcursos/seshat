import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { usuariosTable } from "./usuarios";
import { escolasTable } from "./escolas";

/**
 * Registro de cada envio do e-mail inicial (código de acesso + senha provisória).
 * Guarda só ids e resultado: a senha nunca é armazenada (LGPD / ISO 27001).
 */
export const enviosCredenciaisIniciaisTable = pgTable("envios_credenciais_iniciais", {
  id: uuid("id").primaryKey().defaultRandom(),
  escolaId: uuid("escola_id").references(() => escolasTable.id, { onDelete: "restrict" }),
  usuarioId: uuid("usuario_id").notNull().references(() => usuariosTable.id, { onDelete: "cascade" }),
  enviadoPor: uuid("enviado_por"),
  status: text("status", { enum: ["enviado", "falhou"] }).notNull(),
  erroCodigo: text("erro_codigo"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("idx_envios_cred_usuario").on(t.usuarioId, t.criadoEm.desc()),
]);

export type EnvioCredencialInicial = typeof enviosCredenciaisIniciaisTable.$inferSelect;
