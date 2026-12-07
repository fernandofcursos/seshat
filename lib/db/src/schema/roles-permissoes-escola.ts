import { pgTable, uuid, text, timestamp, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { escolasTable } from "./escolas";
import { rolesTable } from "./roles";
import { permissoesTable } from "./permissoes";

export type EfeitoAjuste = "conceder" | "revogar";

// Ajustes por escola sobre a base global roles_permissoes.
export const rolesPermissoesEscolaTable = pgTable("roles_permissoes_escola", {
  escolaId: uuid("escola_id").notNull().references(() => escolasTable.id, { onDelete: "restrict" }),
  roleId: uuid("role_id").notNull().references(() => rolesTable.id, { onDelete: "cascade" }),
  permissaoId: uuid("permissao_id").notNull().references(() => permissoesTable.id, { onDelete: "cascade" }),
  efeito: text("efeito").$type<EfeitoAjuste>().notNull(),
  criadoPor: uuid("criado_por"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  primaryKey({ columns: [t.escolaId, t.roleId, t.permissaoId] }),
  check("roles_permissoes_escola_efeito_check", sql`${t.efeito} in ('conceder','revogar')`),
]);
