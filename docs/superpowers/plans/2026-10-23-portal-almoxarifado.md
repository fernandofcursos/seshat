# Portal Almoxarifado — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar o Portal Almoxarifado completo no Seshat — catálogo de itens, controle de estoque com movimentos atômicos, fluxo de solicitações com reservas, empréstimos com prazo, e UI para solicitantes e gestores.

**Architecture:** Drizzle ORM + Express Router seguindo os padrões existentes do Seshat. Transações atômicas com SELECT FOR UPDATE para saldo de estoque. Reservas mantidas em tabela separada para garantir invariante `saldo_reservado = Σ reservas`.

**Tech Stack:** PostgreSQL + Drizzle ORM + Express + React + TanStack Query + Shadcn/UI + Zod

**Spec:** `docs/superpowers/specs/2026-10-23-portal-almoxarifado-design.md`

## Global Constraints

- Todos os IDs são `uuid().primaryKey().defaultRandom()`
- Todos os schemas seguem `pgTable` do `drizzle-orm/pg-core`
- Zod validation via `createInsertSchema` de `drizzle-zod`
- Express middlewares: `requireAuth` de `../lib/auth.js` + `requirePermissao` de `../lib/permissions.js`
- Permissões: `almoxarifado:manage` (role `almoxarifado`) e `almoxarifado:solicitar` (roles `professor`, `secretaria`, `gestao`, `coordenacao`)
- `numeric(10,2)` para todas as quantidades
- `timestamptz` para todos os timestamps
- Soft delete via `deletado_em` onde aplicável; inativação via campo `ativo`
- Frontend usa `customFetch` de `@workspace/api-client-react`
- Notificações: toast Seshat + email via `mailer.ts`

---

### Task 1: Schema Drizzle + Migração SQL

**Files:**
- Create: `lib/db/src/schema/almoxarifado.ts`
- Create: `scripts/migrate-almoxarifado.sql`
- Modify: `lib/db/src/schema/index.ts` — adicionar `export * from "./almoxarifado"`

**Interfaces:**
- Produces: todos os tipos exportados de `almoxarifado.ts` usados nas Tasks 2–5

- [ ] **Step 1: Criar o arquivo de schema Drizzle**

```typescript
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
```

- [ ] **Step 2: Criar migração SQL idempotente**

```sql
-- scripts/migrate-almoxarifado.sql

CREATE TABLE IF NOT EXISTS almoxarifado_categorias (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        varchar(100) NOT NULL UNIQUE,
  descricao   text,
  ativo       boolean     NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_fornecedores (
  id       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome     varchar(150) NOT NULL,
  cnpj     varchar(14),
  contato  varchar(100),
  ativo    boolean     NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_itens (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id      uuid        REFERENCES almoxarifado_categorias(id) ON DELETE SET NULL,
  nome              varchar(150) NOT NULL,
  descricao         text,
  unidade_medida    varchar(20)  NOT NULL,
  tipo              varchar(20)  NOT NULL CHECK (tipo IN ('consumivel','emprestavel')),
  prazo_padrao_dias integer,
  estoque_minimo    numeric(10,2) NOT NULL DEFAULT 0,
  ponto_reposicao   numeric(10,2) NOT NULL DEFAULT 0,
  controla_lote     boolean      NOT NULL DEFAULT false,
  ativo             boolean      NOT NULL DEFAULT true,
  criado_em         timestamptz  NOT NULL DEFAULT now(),
  atualizado_em     timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_saldos (
  item_id               uuid         PRIMARY KEY REFERENCES almoxarifado_itens(id) ON DELETE CASCADE,
  quantidade_fisica     numeric(10,2) NOT NULL DEFAULT 0 CHECK (quantidade_fisica >= 0),
  quantidade_reservada  numeric(10,2) NOT NULL DEFAULT 0 CHECK (quantidade_reservada >= 0),
  atualizado_em         timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_movimentos (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id          uuid        NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  tipo             varchar(20)  NOT NULL CHECK (tipo IN ('entrada','saida','ajuste','estorno')),
  quantidade       numeric(10,2) NOT NULL CHECK (quantidade > 0),
  motivo           varchar(60)  NOT NULL,
  referencia_tipo  varchar(30),
  referencia_id    uuid,
  lote             varchar(60),
  validade         date,
  fornecedor_id    uuid        REFERENCES almoxarifado_fornecedores(id) ON DELETE SET NULL,
  estorno_de_id    uuid        REFERENCES almoxarifado_movimentos(id) ON DELETE SET NULL,
  idempotencia_key varchar(100) UNIQUE,
  registrado_por_id uuid       NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  observacao       text,
  criado_em        timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_solicitacoes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitante_id uuid        NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  status         varchar(30)  NOT NULL DEFAULT 'rascunho'
                 CHECK (status IN ('rascunho','submetida','aprovada','rejeitada',
                                   'em_separacao','atendida','parcialmente_atendida','cancelada')),
  observacao     text,
  parecer        text,
  aprovado_por_id uuid       REFERENCES usuarios(id) ON DELETE SET NULL,
  aprovado_em    timestamptz,
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  atualizado_em  timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_solicitacao_itens (
  id                    uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id        uuid         NOT NULL REFERENCES almoxarifado_solicitacoes(id) ON DELETE CASCADE,
  item_id               uuid         NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  quantidade_solicitada numeric(10,2) NOT NULL CHECK (quantidade_solicitada > 0),
  quantidade_aprovada   numeric(10,2),
  observacao_item       text
);

CREATE TABLE IF NOT EXISTS almoxarifado_reservas (
  id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id uuid         NOT NULL REFERENCES almoxarifado_solicitacoes(id) ON DELETE CASCADE,
  item_id        uuid         NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  quantidade     numeric(10,2) NOT NULL,
  criado_em      timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_reserva_solicitacao_item UNIQUE (solicitacao_id, item_id)
);

CREATE TABLE IF NOT EXISTS almoxarifado_emprestimos (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_item_id   uuid        NOT NULL REFERENCES almoxarifado_solicitacao_itens(id) ON DELETE RESTRICT,
  data_prazo_devolucao  date        NOT NULL,
  data_retirada         timestamptz,
  data_devolucao        timestamptz,
  status                varchar(20)  NOT NULL DEFAULT 'pendente'
                        CHECK (status IN ('pendente','retirado','atrasado','devolvido','extraviado')),
  registrado_por_id     uuid        REFERENCES usuarios(id) ON DELETE SET NULL,
  observacao            text,
  notificacao_atraso_em timestamptz,
  criado_em             timestamptz  NOT NULL DEFAULT now(),
  atualizado_em         timestamptz  NOT NULL DEFAULT now()
);

-- Permissões
INSERT INTO permissoes (recurso, acao) VALUES ('almoxarifado', 'manage')
ON CONFLICT (recurso, acao) DO NOTHING;
INSERT INTO permissoes (recurso, acao) VALUES ('almoxarifado', 'solicitar')
ON CONFLICT (recurso, acao) DO NOTHING;

-- Role almoxarifado
INSERT INTO roles (id, nome, descricao)
VALUES (gen_random_uuid(), 'almoxarifado', 'Almoxarifado — controle total do portal de estoque')
ON CONFLICT (nome) DO NOTHING;

-- Atribuir almoxarifado:manage ao role almoxarifado
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r, permissoes p
WHERE r.nome = 'almoxarifado' AND p.recurso = 'almoxarifado' AND p.acao = 'manage'
ON CONFLICT DO NOTHING;

-- Atribuir almoxarifado:solicitar aos roles professor, secretaria, gestao, coordenacao
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r, permissoes p
WHERE r.nome IN ('professor','secretaria','gestao','coordenacao')
  AND p.recurso = 'almoxarifado' AND p.acao = 'solicitar'
ON CONFLICT DO NOTHING;
```

- [ ] **Step 3: Exportar schema no index**

Em `lib/db/src/schema/index.ts`, adicionar ao final:
```typescript
export * from "./almoxarifado";
```

- [ ] **Step 4: Verificar compilação TypeScript**

```bash
cd lib/db && npx tsc --noEmit
```
Esperado: sem erros.

- [ ] **Step 5: Executar migração**

```bash
psql $DATABASE_URL -f scripts/migrate-almoxarifado.sql
```
Esperado: tabelas criadas, permissões inseridas.

- [ ] **Step 6: Commit**

```bash
git add lib/db/src/schema/almoxarifado.ts lib/db/src/schema/index.ts scripts/migrate-almoxarifado.sql
git commit -m "feat(almoxarifado): schema Drizzle + migração SQL — 9 tabelas"
```

---

### Task 2: API — Catálogo (categorias, fornecedores, itens)

**Files:**
- Create: `artifacts/api-server/src/routes/almoxarifado-catalogo.ts`
- Modify: `artifacts/api-server/src/index.ts` — registrar router

**Interfaces:**
- Consumes: `almoxarifadoCategoriasTable`, `almoxarifadoFornecedoresTable`, `almoxarifadoItensTable`, `almoxarifadoSaldosTable`, `insertCategoriaSchema`, `insertFornecedorSchema`, `insertItemSchema` de `@workspace/db`
- Produces: `/api/almoxarifado/categorias`, `/api/almoxarifado/fornecedores`, `/api/almoxarifado/itens` (usados pela Task 6 para popular o catálogo no portal)

- [ ] **Step 1: Criar o router de catálogo**

```typescript
// artifacts/api-server/src/routes/almoxarifado-catalogo.ts
import { Router } from "express";
import { z } from "zod";
import {
  db,
  almoxarifadoCategoriasTable,
  almoxarifadoFornecedoresTable,
  almoxarifadoItensTable,
  almoxarifadoSaldosTable,
  insertCategoriaSchema,
  insertFornecedorSchema,
  insertItemSchema,
  eq, and, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:manage"));

// ── Categorias ────────────────────────────────────────────────────────────────

router.get("/categorias", async (_req, res) => {
  const rows = await db.select().from(almoxarifadoCategoriasTable).orderBy(almoxarifadoCategoriasTable.nome);
  res.json(rows);
});

router.post("/categorias", async (req, res) => {
  const data = insertCategoriaSchema.parse(req.body);
  const [row] = await db.insert(almoxarifadoCategoriasTable).values(data).returning();
  res.status(201).json(row);
});

router.put("/categorias/:id", async (req, res) => {
  const data = insertCategoriaSchema.partial().parse(req.body);
  const [row] = await db.update(almoxarifadoCategoriasTable)
    .set(data)
    .where(eq(almoxarifadoCategoriasTable.id, req.params.id))
    .returning();
  if (!row) return res.status(404).json({ error: "Categoria não encontrada." });
  res.json(row);
});

// ── Fornecedores ──────────────────────────────────────────────────────────────

router.get("/fornecedores", async (_req, res) => {
  const rows = await db.select().from(almoxarifadoFornecedoresTable).orderBy(almoxarifadoFornecedoresTable.nome);
  res.json(rows);
});

router.post("/fornecedores", async (req, res) => {
  const data = insertFornecedorSchema.parse(req.body);
  const [row] = await db.insert(almoxarifadoFornecedoresTable).values(data).returning();
  res.status(201).json(row);
});

router.put("/fornecedores/:id", async (req, res) => {
  const data = insertFornecedorSchema.partial().parse(req.body);
  const [row] = await db.update(almoxarifadoFornecedoresTable)
    .set(data)
    .where(eq(almoxarifadoFornecedoresTable.id, req.params.id))
    .returning();
  if (!row) return res.status(404).json({ error: "Fornecedor não encontrado." });
  res.json(row);
});

// ── Itens ─────────────────────────────────────────────────────────────────────

router.get("/itens", async (_req, res) => {
  const rows = await db
    .select({
      id: almoxarifadoItensTable.id,
      nome: almoxarifadoItensTable.nome,
      descricao: almoxarifadoItensTable.descricao,
      unidadeMedida: almoxarifadoItensTable.unidadeMedida,
      tipo: almoxarifadoItensTable.tipo,
      prazoPadraoDias: almoxarifadoItensTable.prazoPadraoDias,
      estoqueMinimo: almoxarifadoItensTable.estoqueMinimo,
      pontoReposicao: almoxarifadoItensTable.pontoReposicao,
      controlaLote: almoxarifadoItensTable.controlaLote,
      ativo: almoxarifadoItensTable.ativo,
      categoriaId: almoxarifadoItensTable.categoriaId,
      quantidadeFisica: almoxarifadoSaldosTable.quantidadeFisica,
      quantidadeReservada: almoxarifadoSaldosTable.quantidadeReservada,
    })
    .from(almoxarifadoItensTable)
    .leftJoin(almoxarifadoSaldosTable, eq(almoxarifadoSaldosTable.itemId, almoxarifadoItensTable.id))
    .orderBy(almoxarifadoItensTable.nome);
  res.json(rows);
});

router.post("/itens", async (req, res) => {
  const data = insertItemSchema.parse(req.body);
  const [item] = await db.transaction(async (tx) => {
    const [item] = await tx.insert(almoxarifadoItensTable).values(data).returning();
    await tx.insert(almoxarifadoSaldosTable).values({ itemId: item.id });
    return [item];
  });
  res.status(201).json(item);
});

router.put("/itens/:id", async (req, res) => {
  const data = insertItemSchema.partial().parse(req.body);
  const [row] = await db.update(almoxarifadoItensTable)
    .set({ ...data, atualizadoEm: new Date() })
    .where(eq(almoxarifadoItensTable.id, req.params.id))
    .returning();
  if (!row) return res.status(404).json({ error: "Item não encontrado." });
  res.json(row);
});

router.put("/itens/:id/inativar", async (req, res) => {
  const [row] = await db.update(almoxarifadoItensTable)
    .set({ ativo: false, atualizadoEm: new Date() })
    .where(eq(almoxarifadoItensTable.id, req.params.id))
    .returning();
  if (!row) return res.status(404).json({ error: "Item não encontrado." });
  res.json(row);
});

export default router;
```

- [ ] **Step 2: Registrar no index da API**

Em `artifacts/api-server/src/index.ts`, adicionar:
```typescript
import almoxarifadoCatalogoRouter from "./routes/almoxarifado-catalogo.js";
app.use("/api/almoxarifado", almoxarifadoCatalogoRouter);
```

- [ ] **Step 3: Verificar compilação**

```bash
cd artifacts/api-server && npx tsc --noEmit
```
Esperado: sem erros.

- [ ] **Step 4: Commit**

```bash
git add artifacts/api-server/src/routes/almoxarifado-catalogo.ts artifacts/api-server/src/index.ts
git commit -m "feat(almoxarifado): API catálogo — categorias, fornecedores, itens"
```

---

### Task 3: API — Estoque e Movimentos

**Files:**
- Create: `artifacts/api-server/src/routes/almoxarifado-estoque.ts`
- Modify: `artifacts/api-server/src/index.ts` — registrar router

**Interfaces:**
- Consumes: `almoxarifadoSaldosTable`, `almoxarifadoMovimentosTable`, `almoxarifadoItensTable` de `@workspace/db`
- Produces: `/api/almoxarifado/saldos`, `/api/almoxarifado/movimentos`, `/api/almoxarifado/movimentos/:id/estornar` (usados pela Task 7 para dashboard de estoque)

- [ ] **Step 1: Criar o router de estoque**

```typescript
// artifacts/api-server/src/routes/almoxarifado-estoque.ts
import { Router } from "express";
import { z } from "zod";
import {
  db,
  almoxarifadoSaldosTable,
  almoxarifadoMovimentosTable,
  almoxarifadoItensTable,
  eq, and, lt, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:manage"));

// GET /saldos — posição atual com alertas
router.get("/saldos", async (_req, res) => {
  const rows = await db
    .select({
      itemId: almoxarifadoSaldosTable.itemId,
      itemNome: almoxarifadoItensTable.nome,
      unidadeMedida: almoxarifadoItensTable.unidadeMedida,
      tipo: almoxarifadoItensTable.tipo,
      estoqueMinimo: almoxarifadoItensTable.estoqueMinimo,
      pontoReposicao: almoxarifadoItensTable.pontoReposicao,
      quantidadeFisica: almoxarifadoSaldosTable.quantidadeFisica,
      quantidadeReservada: almoxarifadoSaldosTable.quantidadeReservada,
    })
    .from(almoxarifadoSaldosTable)
    .innerJoin(almoxarifadoItensTable, eq(almoxarifadoItensTable.id, almoxarifadoSaldosTable.itemId))
    .where(eq(almoxarifadoItensTable.ativo, true))
    .orderBy(almoxarifadoItensTable.nome);

  const result = rows.map((r) => ({
    ...r,
    quantidadeDisponivel: Number(r.quantidadeFisica) - Number(r.quantidadeReservada),
    alertaMinimo: Number(r.quantidadeFisica) <= Number(r.estoqueMinimo),
    alertaReposicao: Number(r.quantidadeFisica) <= Number(r.pontoReposicao),
  }));
  res.json(result);
});

const movimentoSchema = z.object({
  itemId: z.string().uuid(),
  tipo: z.enum(["entrada", "ajuste"]),
  quantidade: z.number().positive(),
  motivo: z.string().min(1).max(60),
  lote: z.string().max(60).optional(),
  validade: z.string().optional(),
  fornecedorId: z.string().uuid().optional(),
  idempotenciaKey: z.string().max(100).optional(),
  observacao: z.string().optional(),
});

// POST /movimentos — entrada ou ajuste manual
router.post("/movimentos", async (req, res) => {
  const data = movimentoSchema.parse(req.body);

  const movimento = await db.transaction(async (tx) => {
    // SELECT FOR UPDATE no saldo
    const [saldo] = await tx
      .select()
      .from(almoxarifadoSaldosTable)
      .where(eq(almoxarifadoSaldosTable.itemId, data.itemId))
      .for("update");
    if (!saldo) throw Object.assign(new Error("Item sem saldo cadastrado."), { status: 404 });

    let novaFisica = Number(saldo.quantidadeFisica);
    if (data.tipo === "entrada") novaFisica += data.quantidade;
    else { // ajuste: pode subir ou descer; usar quantidade como delta positivo exige campo extra
      // Para ajuste, quantidade = novo valor absoluto
      novaFisica = data.quantidade;
    }
    if (novaFisica < 0) throw Object.assign(new Error("Saldo não pode ficar negativo."), { status: 422 });

    await tx.update(almoxarifadoSaldosTable)
      .set({ quantidadeFisica: String(novaFisica), atualizadoEm: new Date() })
      .where(eq(almoxarifadoSaldosTable.itemId, data.itemId));

    const [mov] = await tx.insert(almoxarifadoMovimentosTable).values({
      itemId: data.itemId,
      tipo: data.tipo,
      quantidade: String(data.quantidade),
      motivo: data.motivo,
      referenciaTipo: "manual",
      lote: data.lote,
      validade: data.validade,
      fornecedorId: data.fornecedorId,
      idempotenciaKey: data.idempotenciaKey,
      registradoPorId: req.usuarioId!,
      observacao: data.observacao,
    }).returning();
    return mov;
  });

  res.status(201).json(movimento);
});

// GET /movimentos — histórico
router.get("/movimentos", async (req, res) => {
  const { itemId, tipo, de, ate } = req.query;
  const conditions = [];
  if (itemId) conditions.push(eq(almoxarifadoMovimentosTable.itemId, String(itemId)));
  if (tipo) conditions.push(eq(almoxarifadoMovimentosTable.tipo, String(tipo)));

  const rows = await db
    .select()
    .from(almoxarifadoMovimentosTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(sql`${almoxarifadoMovimentosTable.criadoEm} DESC`)
    .limit(200);
  res.json(rows);
});

// POST /movimentos/:id/estornar
router.post("/movimentos/:id/estornar", async (req, res) => {
  const { observacao } = req.body as { observacao?: string };

  const resultado = await db.transaction(async (tx) => {
    const [original] = await tx
      .select()
      .from(almoxarifadoMovimentosTable)
      .where(eq(almoxarifadoMovimentosTable.id, req.params.id));
    if (!original) throw Object.assign(new Error("Movimento não encontrado."), { status: 404 });
    if (original.referenciaTipo === "solicitacao" || original.referenciaTipo === "emprestimo") {
      throw Object.assign(new Error("Movimentos de solicitação/empréstimo não podem ser estornados manualmente."), { status: 422 });
    }

    const [saldo] = await tx
      .select()
      .from(almoxarifadoSaldosTable)
      .where(eq(almoxarifadoSaldosTable.itemId, original.itemId))
      .for("update");

    // Estorno inverte o efeito do movimento original
    const delta = original.tipo === "entrada" ? -Number(original.quantidade) : Number(original.quantidade);
    const novaFisica = Number(saldo.quantidadeFisica) + delta;
    if (novaFisica < 0) throw Object.assign(new Error("Estorno deixaria saldo negativo."), { status: 422 });

    await tx.update(almoxarifadoSaldosTable)
      .set({ quantidadeFisica: String(novaFisica), atualizadoEm: new Date() })
      .where(eq(almoxarifadoSaldosTable.itemId, original.itemId));

    const [estorno] = await tx.insert(almoxarifadoMovimentosTable).values({
      itemId: original.itemId,
      tipo: "estorno",
      quantidade: original.quantidade,
      motivo: "estorno",
      referenciaTipo: "manual",
      estornoDe: original.id,
      registradoPorId: req.usuarioId!,
      observacao,
    }).returning();
    return estorno;
  });

  res.status(201).json(resultado);
});

export default router;
```

- [ ] **Step 2: Registrar no index da API**

Em `artifacts/api-server/src/index.ts`, adicionar após o registro do catálogo:
```typescript
import almoxarifadoEstoqueRouter from "./routes/almoxarifado-estoque.js";
app.use("/api/almoxarifado", almoxarifadoEstoqueRouter);
```

- [ ] **Step 3: Verificar compilação**

```bash
cd artifacts/api-server && npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add artifacts/api-server/src/routes/almoxarifado-estoque.ts artifacts/api-server/src/index.ts
git commit -m "feat(almoxarifado): API estoque — saldos, movimentos, estorno atômico"
```

---

### Task 4: API — Solicitações (fluxo completo)

**Files:**
- Create: `artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts`
- Modify: `artifacts/api-server/src/index.ts` — registrar router

**Interfaces:**
- Consumes: todas as tabelas de solicitação + reservas de `@workspace/db`; `mailer` de `../lib/mailer.js`
- Produces: `/api/almoxarifado/solicitacoes/*` (usados pelas Tasks 6 e 7)

- [ ] **Step 1: Criar o router de solicitações**

```typescript
// artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts
import { Router } from "express";
import { z } from "zod";
import {
  db,
  almoxarifadoSolicitacoesTable,
  almoxarifadoSolicitacaoItensTable,
  almoxarifadoReservasTable,
  almoxarifadoSaldosTable,
  almoxarifadoMovimentosTable,
  almoxarifadoEmprestimosTable,
  almoxarifadoItensTable,
  eq, and, inArray, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, buscarPermissoes } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);

// ── Helpers ───────────────────────────────────────────────────────────────────

async function isManage(usuarioId: string) {
  const perms = await buscarPermissoes(usuarioId);
  return perms.includes("almoxarifado:manage");
}

// ── Listar ────────────────────────────────────────────────────────────────────

router.get("/solicitacoes", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const manage = await isManage(req.usuarioId!);
  const rows = await db
    .select()
    .from(almoxarifadoSolicitacoesTable)
    .where(manage ? undefined : eq(almoxarifadoSolicitacoesTable.solicitanteId, req.usuarioId!))
    .orderBy(sql`${almoxarifadoSolicitacoesTable.criadoEm} DESC`);
  res.json(rows);
});

// ── Detalhe ───────────────────────────────────────────────────────────────────

router.get("/solicitacoes/:id", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const manage = await isManage(req.usuarioId!);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (!manage && sol.solicitanteId !== req.usuarioId) return res.status(403).json({ error: "Acesso negado." });

  const itens = await db.select().from(almoxarifadoSolicitacaoItensTable)
    .where(eq(almoxarifadoSolicitacaoItensTable.solicitacaoId, sol.id));
  res.json({ ...sol, itens });
});

// ── Criar rascunho ────────────────────────────────────────────────────────────

const criarSchema = z.object({
  observacao: z.string().optional(),
  itens: z.array(z.object({
    itemId: z.string().uuid(),
    quantidadeSolicitada: z.number().positive(),
    observacaoItem: z.string().optional(),
  })).min(1),
});

router.post("/solicitacoes", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const data = criarSchema.parse(req.body);
  const result = await db.transaction(async (tx) => {
    const [sol] = await tx.insert(almoxarifadoSolicitacoesTable).values({
      solicitanteId: req.usuarioId!,
      observacao: data.observacao,
    }).returning();
    await tx.insert(almoxarifadoSolicitacaoItensTable).values(
      data.itens.map((i) => ({
        solicitacaoId: sol.id,
        itemId: i.itemId,
        quantidadeSolicitada: String(i.quantidadeSolicitada),
        observacaoItem: i.observacaoItem,
      }))
    );
    return sol;
  });
  res.status(201).json(result);
});

// ── Submeter ──────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/submeter", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.solicitanteId !== req.usuarioId) return res.status(403).json({ error: "Acesso negado." });
  if (sol.status !== "rascunho") return res.status(422).json({ error: "Apenas rascunhos podem ser submetidos." });

  const [updated] = await db.update(almoxarifadoSolicitacoesTable)
    .set({ status: "submetida", atualizadoEm: new Date() })
    .where(eq(almoxarifadoSolicitacoesTable.id, sol.id))
    .returning();
  res.json(updated);
});

// ── Cancelar ──────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/cancelar", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const manage = await isManage(req.usuarioId!);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (!manage && sol.solicitanteId !== req.usuarioId) return res.status(403).json({ error: "Acesso negado." });
  if (!["rascunho","submetida","aprovada"].includes(sol.status)) {
    return res.status(422).json({ error: "Solicitação não pode ser cancelada neste status." });
  }

  await db.transaction(async (tx) => {
    // Liberar reservas se existirem
    if (sol.status === "aprovada") {
      const reservas = await tx.select().from(almoxarifadoReservasTable)
        .where(eq(almoxarifadoReservasTable.solicitacaoId, sol.id));
      for (const r of reservas) {
        await tx.update(almoxarifadoSaldosTable)
          .set({
            quantidadeReservada: sql`quantidade_reservada - ${r.quantidade}`,
            atualizadoEm: new Date(),
          })
          .where(eq(almoxarifadoSaldosTable.itemId, r.itemId));
      }
      await tx.delete(almoxarifadoReservasTable)
        .where(eq(almoxarifadoReservasTable.solicitacaoId, sol.id));
    }
    await tx.update(almoxarifadoSolicitacoesTable)
      .set({ status: "cancelada", atualizadoEm: new Date() })
      .where(eq(almoxarifadoSolicitacoesTable.id, sol.id));
  });
  res.json({ ok: true });
});

// ── Aprovar ───────────────────────────────────────────────────────────────────

const aprovarSchema = z.object({
  itens: z.array(z.object({
    itemId: z.string().uuid(),
    quantidadeAprovada: z.number().nonnegative(),
    prazoDevolucaoDias: z.number().int().positive().optional(),
  })),
});

router.put("/solicitacoes/:id/aprovar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const data = aprovarSchema.parse(req.body);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.status !== "submetida") return res.status(422).json({ error: "Apenas solicitações submetidas podem ser aprovadas." });

  await db.transaction(async (tx) => {
    // Atualizar quantidades aprovadas e criar reservas
    for (const aprovItem of data.itens) {
      if (aprovItem.quantidadeAprovada === 0) continue;

      // SELECT FOR UPDATE no saldo
      const [saldo] = await tx.select().from(almoxarifadoSaldosTable)
        .where(eq(almoxarifadoSaldosTable.itemId, aprovItem.itemId))
        .for("update");
      if (!saldo) throw Object.assign(new Error(`Saldo não encontrado para item ${aprovItem.itemId}`), { status: 404 });

      const disponivel = Number(saldo.quantidadeFisica) - Number(saldo.quantidadeReservada);
      if (aprovItem.quantidadeAprovada > disponivel) {
        throw Object.assign(new Error(`Quantidade insuficiente disponível para o item.`), { status: 422 });
      }

      // Atualizar quantidade_aprovada no item da solicitação
      await tx.update(almoxarifadoSolicitacaoItensTable)
        .set({ quantidadeAprovada: String(aprovItem.quantidadeAprovada) })
        .where(and(
          eq(almoxarifadoSolicitacaoItensTable.solicitacaoId, sol.id),
          eq(almoxarifadoSolicitacaoItensTable.itemId, aprovItem.itemId),
        ));

      // Criar/atualizar reserva
      await tx.insert(almoxarifadoReservasTable).values({
        solicitacaoId: sol.id,
        itemId: aprovItem.itemId,
        quantidade: String(aprovItem.quantidadeAprovada),
      }).onConflictDoUpdate({
        target: [almoxarifadoReservasTable.solicitacaoId, almoxarifadoReservasTable.itemId],
        set: { quantidade: String(aprovItem.quantidadeAprovada) },
      });

      // Incrementar quantidade_reservada no saldo
      await tx.update(almoxarifadoSaldosTable)
        .set({
          quantidadeReservada: sql`quantidade_reservada + ${aprovItem.quantidadeAprovada}`,
          atualizadoEm: new Date(),
        })
        .where(eq(almoxarifadoSaldosTable.itemId, aprovItem.itemId));
    }

    await tx.update(almoxarifadoSolicitacoesTable)
      .set({
        status: "aprovada",
        aprovadoPorId: req.usuarioId,
        aprovadoEm: new Date(),
        atualizadoEm: new Date(),
      })
      .where(eq(almoxarifadoSolicitacoesTable.id, sol.id));
  });

  res.json({ ok: true });
});

// ── Rejeitar ──────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/rejeitar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const { parecer } = z.object({ parecer: z.string().min(1) }).parse(req.body);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.status !== "submetida") return res.status(422).json({ error: "Apenas solicitações submetidas podem ser rejeitadas." });

  const [updated] = await db.update(almoxarifadoSolicitacoesTable)
    .set({ status: "rejeitada", parecer, atualizadoEm: new Date() })
    .where(eq(almoxarifadoSolicitacoesTable.id, sol.id))
    .returning();
  res.json(updated);
});

// ── Separar ───────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/separar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.status !== "aprovada") return res.status(422).json({ error: "Apenas solicitações aprovadas podem ir para separação." });

  const [updated] = await db.update(almoxarifadoSolicitacoesTable)
    .set({ status: "em_separacao", atualizadoEm: new Date() })
    .where(eq(almoxarifadoSolicitacoesTable.id, sol.id))
    .returning();
  res.json(updated);
});

// ── Entregar ──────────────────────────────────────────────────────────────────

const entregarSchema = z.object({
  itensEntregues: z.array(z.object({
    solicitacaoItemId: z.string().uuid(),
    quantidadeEntregue: z.number().positive(),
  })),
});

router.put("/solicitacoes/:id/entregar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const data = entregarSchema.parse(req.body);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, req.params.id));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (!["em_separacao","parcialmente_atendida"].includes(sol.status)) {
    return res.status(422).json({ error: "Solicitação não está em separação." });
  }

  await db.transaction(async (tx) => {
    for (const entrega of data.itensEntregues) {
      const [solItem] = await tx.select()
        .from(almoxarifadoSolicitacaoItensTable)
        .where(eq(almoxarifadoSolicitacaoItensTable.id, entrega.solicitacaoItemId));
      if (!solItem) continue;

      // Movimento de saída
      await tx.insert(almoxarifadoMovimentosTable).values({
        itemId: solItem.itemId,
        tipo: "saida",
        quantidade: String(entrega.quantidadeEntregue),
        motivo: "entrega",
        referenciaTipo: "solicitacao",
        referenciaId: sol.id,
        registradoPorId: req.usuarioId!,
      });

      // Atualizar saldo: diminuir física e reservada
      await tx.update(almoxarifadoSaldosTable)
        .set({
          quantidadeFisica: sql`quantidade_fisica - ${entrega.quantidadeEntregue}`,
          quantidadeReservada: sql`quantidade_reservada - ${entrega.quantidadeEntregue}`,
          atualizadoEm: new Date(),
        })
        .where(eq(almoxarifadoSaldosTable.itemId, solItem.itemId));

      // Remover reserva
      await tx.delete(almoxarifadoReservasTable)
        .where(and(
          eq(almoxarifadoReservasTable.solicitacaoId, sol.id),
          eq(almoxarifadoReservasTable.itemId, solItem.itemId),
        ));

      // Para itens emprestáveis, criar empréstimo
      const [item] = await tx.select().from(almoxarifadoItensTable)
        .where(eq(almoxarifadoItensTable.id, solItem.itemId));
      if (item?.tipo === "emprestavel") {
        const prazoAprovado = solItem.quantidadeAprovada; // prazo_padrao_dias do item
        const prazo = item.prazoPadraoDias ?? 7;
        const dataPrazo = new Date();
        dataPrazo.setDate(dataPrazo.getDate() + prazo);
        await tx.insert(almoxarifadoEmprestimosTable).values({
          solicitacaoItemId: solItem.id,
          dataPrazoDevolucao: dataPrazo.toISOString().substring(0, 10),
        });
      }
    }

    // Verificar se todos os itens foram entregues
    const itensRestantes = await tx.select().from(almoxarifadoReservasTable)
      .where(eq(almoxarifadoReservasTable.solicitacaoId, sol.id));
    const novoStatus = itensRestantes.length === 0 ? "atendida" : "parcialmente_atendida";

    await tx.update(almoxarifadoSolicitacoesTable)
      .set({ status: novoStatus, atualizadoEm: new Date() })
      .where(eq(almoxarifadoSolicitacoesTable.id, sol.id));
  });

  res.json({ ok: true });
});

export default router;
```

- [ ] **Step 2: Registrar no index da API**

```typescript
import almoxarifadoSolicitacoesRouter from "./routes/almoxarifado-solicitacoes.js";
app.use("/api/almoxarifado", almoxarifadoSolicitacoesRouter);
```

- [ ] **Step 3: Verificar compilação**

```bash
cd artifacts/api-server && npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts artifacts/api-server/src/index.ts
git commit -m "feat(almoxarifado): API solicitações — criar, submeter, aprovar, entregar, cancelar"
```

---

### Task 5: API — Empréstimos e Portal do Solicitante

**Files:**
- Create: `artifacts/api-server/src/routes/almoxarifado-emprestimos.ts`
- Create: `artifacts/api-server/src/routes/almoxarifado-portal.ts`
- Modify: `artifacts/api-server/src/index.ts`

**Interfaces:**
- Consumes: `almoxarifadoEmprestimosTable`, `almoxarifadoMovimentosTable`, `almoxarifadoSaldosTable` de `@workspace/db`; `mailer` de `../lib/mailer.js`
- Produces: `/api/almoxarifado/emprestimos/*`, `/api/portal-almoxarifado/*`

- [ ] **Step 1: Criar o router de empréstimos**

```typescript
// artifacts/api-server/src/routes/almoxarifado-emprestimos.ts
import { Router } from "express";
import {
  db,
  almoxarifadoEmprestimosTable,
  almoxarifadoSolicitacaoItensTable,
  almoxarifadoSaldosTable,
  almoxarifadoMovimentosTable,
  eq, and, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:manage"));

// GET /emprestimos — detecta atrasos on-demand
router.get("/emprestimos", async (_req, res) => {
  const agora = new Date();
  // Marcar como atrasado todos que passaram do prazo
  await db.update(almoxarifadoEmprestimosTable)
    .set({ status: "atrasado", atualizadoEm: agora })
    .where(and(
      eq(almoxarifadoEmprestimosTable.status, "retirado"),
      sql`${almoxarifadoEmprestimosTable.dataPrazoDevolucao} < ${agora.toISOString().substring(0, 10)}`,
    ));

  const rows = await db
    .select()
    .from(almoxarifadoEmprestimosTable)
    .orderBy(sql`${almoxarifadoEmprestimosTable.dataPrazoDevolucao} ASC`);
  res.json(rows);
});

// PUT /emprestimos/:id/retirar
router.put("/emprestimos/:id/retirar", async (req, res) => {
  const [emp] = await db.select().from(almoxarifadoEmprestimosTable)
    .where(eq(almoxarifadoEmprestimosTable.id, req.params.id));
  if (!emp) return res.status(404).json({ error: "Empréstimo não encontrado." });
  if (emp.status !== "pendente") return res.status(422).json({ error: "Empréstimo não está pendente." });

  const [updated] = await db.update(almoxarifadoEmprestimosTable)
    .set({ status: "retirado", dataRetirada: new Date(), registradoPorId: req.usuarioId, atualizadoEm: new Date() })
    .where(eq(almoxarifadoEmprestimosTable.id, emp.id))
    .returning();
  res.json(updated);
});

// PUT /emprestimos/:id/devolver
router.put("/emprestimos/:id/devolver", async (req, res) => {
  const [emp] = await db.select().from(almoxarifadoEmprestimosTable)
    .where(eq(almoxarifadoEmprestimosTable.id, req.params.id));
  if (!emp) return res.status(404).json({ error: "Empréstimo não encontrado." });
  if (!["retirado","atrasado"].includes(emp.status)) return res.status(422).json({ error: "Empréstimo não está retirado." });

  const [solItem] = await db.select().from(almoxarifadoSolicitacaoItensTable)
    .where(eq(almoxarifadoSolicitacaoItensTable.id, emp.solicitacaoItemId));

  await db.transaction(async (tx) => {
    await tx.insert(almoxarifadoMovimentosTable).values({
      itemId: solItem.itemId,
      tipo: "entrada",
      quantidade: solItem.quantidadeAprovada ?? "1",
      motivo: "devolucao",
      referenciaTipo: "emprestimo",
      referenciaId: emp.id,
      registradoPorId: req.usuarioId!,
    });
    await tx.update(almoxarifadoSaldosTable)
      .set({
        quantidadeFisica: sql`quantidade_fisica + ${solItem.quantidadeAprovada ?? 1}`,
        atualizadoEm: new Date(),
      })
      .where(eq(almoxarifadoSaldosTable.itemId, solItem.itemId));
    await tx.update(almoxarifadoEmprestimosTable)
      .set({ status: "devolvido", dataDevolucao: new Date(), registradoPorId: req.usuarioId, atualizadoEm: new Date() })
      .where(eq(almoxarifadoEmprestimosTable.id, emp.id));
  });
  res.json({ ok: true });
});

// PUT /emprestimos/:id/extraviar
router.put("/emprestimos/:id/extraviar", async (req, res) => {
  const { observacao } = req.body as { observacao?: string };
  const [emp] = await db.select().from(almoxarifadoEmprestimosTable)
    .where(eq(almoxarifadoEmprestimosTable.id, req.params.id));
  if (!emp) return res.status(404).json({ error: "Empréstimo não encontrado." });
  if (!["retirado","atrasado"].includes(emp.status)) return res.status(422).json({ error: "Empréstimo não está retirado." });

  const [solItem] = await db.select().from(almoxarifadoSolicitacaoItensTable)
    .where(eq(almoxarifadoSolicitacaoItensTable.id, emp.solicitacaoItemId));

  await db.transaction(async (tx) => {
    await tx.insert(almoxarifadoMovimentosTable).values({
      itemId: solItem.itemId,
      tipo: "saida",
      quantidade: solItem.quantidadeAprovada ?? "1",
      motivo: "extravio",
      referenciaTipo: "emprestimo",
      referenciaId: emp.id,
      registradoPorId: req.usuarioId!,
      observacao,
    });
    // Saldo físico já foi reduzido na entrega; não alterar novamente
    await tx.update(almoxarifadoEmprestimosTable)
      .set({ status: "extraviado", registradoPorId: req.usuarioId, observacao, atualizadoEm: new Date() })
      .where(eq(almoxarifadoEmprestimosTable.id, emp.id));
  });
  res.json({ ok: true });
});

export default router;
```

- [ ] **Step 2: Criar o router do portal do solicitante**

```typescript
// artifacts/api-server/src/routes/almoxarifado-portal.ts
import { Router } from "express";
import {
  db,
  almoxarifadoSolicitacoesTable,
  almoxarifadoItensTable,
  almoxarifadoSaldosTable,
  eq, and, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:solicitar"));

// GET /portal-almoxarifado/me — minhas solicitações
router.get("/me", async (req, res) => {
  const rows = await db
    .select()
    .from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.solicitanteId, req.usuarioId!))
    .orderBy(sql`${almoxarifadoSolicitacoesTable.criadoEm} DESC`);
  res.json(rows);
});

// GET /portal-almoxarifado/catalogo — itens disponíveis
router.get("/catalogo", async (_req, res) => {
  const rows = await db
    .select({
      id: almoxarifadoItensTable.id,
      nome: almoxarifadoItensTable.nome,
      descricao: almoxarifadoItensTable.descricao,
      unidadeMedida: almoxarifadoItensTable.unidadeMedida,
      tipo: almoxarifadoItensTable.tipo,
      categoriaId: almoxarifadoItensTable.categoriaId,
      prazoPadraoDias: almoxarifadoItensTable.prazoPadraoDias,
      quantidadeDisponivel: sql<string>`
        ${almoxarifadoSaldosTable.quantidadeFisica} - ${almoxarifadoSaldosTable.quantidadeReservada}
      `,
    })
    .from(almoxarifadoItensTable)
    .innerJoin(almoxarifadoSaldosTable, eq(almoxarifadoSaldosTable.itemId, almoxarifadoItensTable.id))
    .where(and(
      eq(almoxarifadoItensTable.ativo, true),
      sql`${almoxarifadoSaldosTable.quantidadeFisica} - ${almoxarifadoSaldosTable.quantidadeReservada} > 0`,
    ))
    .orderBy(almoxarifadoItensTable.nome);
  res.json(rows);
});

export default router;
```

- [ ] **Step 3: Registrar routers**

```typescript
import almoxarifadoEmprestimosRouter from "./routes/almoxarifado-emprestimos.js";
import almoxarifadoPortalRouter from "./routes/almoxarifado-portal.js";
app.use("/api/almoxarifado", almoxarifadoEmprestimosRouter);
app.use("/api/portal-almoxarifado", almoxarifadoPortalRouter);
```

- [ ] **Step 4: Verificar compilação + commit**

```bash
cd artifacts/api-server && npx tsc --noEmit
git add artifacts/api-server/src/routes/almoxarifado-emprestimos.ts \
        artifacts/api-server/src/routes/almoxarifado-portal.ts \
        artifacts/api-server/src/index.ts
git commit -m "feat(almoxarifado): API empréstimos + portal solicitante"
```

---

### Task 6: UI — Portal do Solicitante

**Files:**
- Create: `artifacts/seshat/src/pages/portal-almoxarifado/index.tsx`

**Interfaces:**
- Consumes: `GET /api/portal-almoxarifado/me`, `GET /api/portal-almoxarifado/catalogo`, `POST /api/almoxarifado/solicitacoes`, `PUT /api/almoxarifado/solicitacoes/:id/submeter`, `PUT /api/almoxarifado/solicitacoes/:id/cancelar`
- Produces: página em `/portal-almoxarifado` (registrada na Task 8)

- [ ] **Step 1: Criar a página**

```tsx
// artifacts/seshat/src/pages/portal-almoxarifado/index.tsx
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

const STATUS_LABELS: Record<string, { label: string; variant: "default"|"secondary"|"destructive"|"outline" }> = {
  rascunho:             { label: "Rascunho",             variant: "secondary" },
  submetida:            { label: "Aguardando análise",   variant: "default" },
  aprovada:             { label: "Aprovada",             variant: "default" },
  rejeitada:            { label: "Rejeitada",            variant: "destructive" },
  em_separacao:         { label: "Em separação",         variant: "default" },
  atendida:             { label: "Atendida",             variant: "outline" },
  parcialmente_atendida:{ label: "Parcialmente atendida",variant: "outline" },
  cancelada:            { label: "Cancelada",            variant: "secondary" },
};

export default function PortalAlmoxarifadoPage() {
  const [tab, setTab] = useState("minhas");
  const [busca, setBusca] = useState("");
  const [itensSelecionados, setItensSelecionados] = useState<{ itemId: string; nome: string; quantidade: number }[]>([]);
  const [observacao, setObservacao] = useState("");
  const [step, setStep] = useState<1|2>(1);
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: minhasSols = [] } = useQuery({
    queryKey: ["portal-almoxarifado-me"],
    queryFn: () => customFetch("/api/portal-almoxarifado/me").then((r) => r.json()),
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: ["portal-almoxarifado-catalogo"],
    queryFn: () => customFetch("/api/portal-almoxarifado/catalogo").then((r) => r.json()),
    enabled: tab === "nova",
  });

  const catalogoFiltrado = catalogo.filter((i: any) =>
    i.nome.toLowerCase().includes(busca.toLowerCase())
  );

  const criarMutation = useMutation({
    mutationFn: (payload: { observacao?: string; itens: any[]; submeter?: boolean }) =>
      customFetch("/api/almoxarifado/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ observacao: payload.observacao, itens: payload.itens }),
      }).then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw body;
        if (payload.submeter) {
          await customFetch(`/api/almoxarifado/solicitacoes/${body.id}/submeter`, { method: "PUT" });
        }
        return body;
      }),
    onSuccess: () => {
      toast({ title: "Solicitação criada com sucesso." });
      qc.invalidateQueries({ queryKey: ["portal-almoxarifado-me"] });
      setTab("minhas");
      setItensSelecionados([]);
      setObservacao("");
      setStep(1);
    },
    onError: (err: any) => toast({ title: "Erro", description: err?.error ?? "Erro desconhecido.", variant: "destructive" }),
  });

  const cancelarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/solicitacoes/${id}/cancelar`, { method: "PUT" }).then((r) => {
        if (!r.ok) throw new Error("Erro ao cancelar.");
      }),
    onSuccess: () => {
      toast({ title: "Solicitação cancelada." });
      qc.invalidateQueries({ queryKey: ["portal-almoxarifado-me"] });
    },
  });

  const adicionarItem = (item: any) => {
    if (itensSelecionados.find((i) => i.itemId === item.id)) return;
    setItensSelecionados((prev) => [...prev, { itemId: item.id, nome: item.nome, quantidade: 1 }]);
  };

  const removerItem = (itemId: string) => setItensSelecionados((prev) => prev.filter((i) => i.itemId !== itemId));

  const alterarQtd = (itemId: string, quantidade: number) => {
    setItensSelecionados((prev) => prev.map((i) => i.itemId === itemId ? { ...i, quantidade } : i));
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Portal Almoxarifado</h1>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="minhas">Minhas Solicitações</TabsTrigger>
          <TabsTrigger value="nova">Nova Solicitação</TabsTrigger>
        </TabsList>

        <TabsContent value="minhas" className="space-y-3 mt-4">
          {minhasSols.length === 0 && <p className="text-muted-foreground">Nenhuma solicitação encontrada.</p>}
          {minhasSols.map((sol: any) => {
            const st = STATUS_LABELS[sol.status] ?? { label: sol.status, variant: "default" };
            return (
              <Card key={sol.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium">
                      Solicitação de {new Date(sol.criadoEm).toLocaleDateString("pt-BR")}
                    </CardTitle>
                    <Badge variant={st.variant as any}>{st.label}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="text-sm space-y-2">
                  {sol.observacao && <p className="text-muted-foreground">{sol.observacao}</p>}
                  {sol.parecer && <p className="text-destructive">Parecer: {sol.parecer}</p>}
                  {["rascunho","submetida"].includes(sol.status) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => cancelarMutation.mutate(sol.id)}
                    >
                      Cancelar
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="nova" className="mt-4">
          {step === 1 && (
            <div className="space-y-4">
              <Input
                placeholder="Buscar item..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <div className="grid gap-2">
                {catalogoFiltrado.map((item: any) => (
                  <Card key={item.id} className="cursor-pointer hover:bg-accent" onClick={() => adicionarItem(item)}>
                    <CardContent className="py-3 flex items-center justify-between">
                      <div>
                        <p className="font-medium">{item.nome}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.tipo === "emprestavel" ? "Emprestável" : "Consumível"} · {item.unidadeMedida}
                          {" "}· Disponível: {Number(item.quantidadeDisponivel).toFixed(0)}
                        </p>
                      </div>
                      <Badge variant="outline">+ Adicionar</Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
              {itensSelecionados.length > 0 && (
                <Button onClick={() => setStep(2)}>
                  Revisar ({itensSelecionados.length} {itensSelecionados.length === 1 ? "item" : "itens"})
                </Button>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="font-semibold">Revisão dos itens</h2>
              <div className="space-y-2">
                {itensSelecionados.map((item) => (
                  <div key={item.itemId} className="flex items-center gap-3 border rounded p-3">
                    <span className="flex-1">{item.nome}</span>
                    <Input
                      type="number"
                      min={1}
                      value={item.quantidade}
                      onChange={(e) => alterarQtd(item.itemId, Number(e.target.value))}
                      className="w-20"
                    />
                    <Button variant="ghost" size="sm" onClick={() => removerItem(item.itemId)}>✕</Button>
                  </div>
                ))}
              </div>
              <Input
                placeholder="Observação (opcional)"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>Voltar</Button>
                <Button
                  variant="outline"
                  onClick={() => criarMutation.mutate({
                    observacao,
                    itens: itensSelecionados.map((i) => ({ itemId: i.itemId, quantidadeSolicitada: i.quantidade })),
                    submeter: false,
                  })}
                >
                  Salvar Rascunho
                </Button>
                <Button
                  onClick={() => criarMutation.mutate({
                    observacao,
                    itens: itensSelecionados.map((i) => ({ itemId: i.itemId, quantidadeSolicitada: i.quantidade })),
                    submeter: true,
                  })}
                >
                  Submeter
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add artifacts/seshat/src/pages/portal-almoxarifado/index.tsx
git commit -m "feat(almoxarifado): UI portal do solicitante"
```

---

### Task 7: UI — Dashboard e Gestão (Solicitações + Empréstimos)

**Files:**
- Create: `artifacts/seshat/src/pages/almoxarifado/index.tsx` (dashboard)
- Create: `artifacts/seshat/src/pages/almoxarifado/solicitacoes.tsx`
- Create: `artifacts/seshat/src/pages/almoxarifado/emprestimos.tsx`

**Interfaces:**
- Consumes: `/api/almoxarifado/solicitacoes`, `/api/almoxarifado/saldos`, `/api/almoxarifado/emprestimos`
- Produces: páginas `/almoxarifado`, `/almoxarifado/solicitacoes`, `/almoxarifado/emprestimos` (registradas na Task 8)

- [ ] **Step 1: Dashboard**

```tsx
// artifacts/seshat/src/pages/almoxarifado/index.tsx
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Link } from "react-router-dom";

export default function AlmoxarifadoDashboardPage() {
  const { data: solic = [] } = useQuery({
    queryKey: ["almox-solicitacoes"],
    queryFn: () => customFetch("/api/almoxarifado/solicitacoes").then((r) => r.json()),
  });
  const { data: saldos = [] } = useQuery({
    queryKey: ["almox-saldos"],
    queryFn: () => customFetch("/api/almoxarifado/saldos").then((r) => r.json()),
  });
  const { data: emprestimos = [] } = useQuery({
    queryKey: ["almox-emprestimos"],
    queryFn: () => customFetch("/api/almoxarifado/emprestimos").then((r) => r.json()),
  });

  const pendentes = solic.filter((s: any) => s.status === "submetida");
  const separacao = solic.filter((s: any) => s.status === "em_separacao");
  const atrasados = emprestimos.filter((e: any) => e.status === "atrasado");
  const abaixoMinimo = saldos.filter((s: any) => s.alertaMinimo);

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Almoxarifado</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Pendentes aprovação</CardTitle></CardHeader>
          <CardContent><p className="text-3xl font-bold">{pendentes.length}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Em separação</CardTitle></CardHeader>
          <CardContent><p className="text-3xl font-bold">{separacao.length}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Empréstimos em atraso</CardTitle></CardHeader>
          <CardContent>
            <p className={`text-3xl font-bold ${atrasados.length > 0 ? "text-destructive" : ""}`}>
              {atrasados.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Itens abaixo do mínimo</CardTitle></CardHeader>
          <CardContent>
            <p className={`text-3xl font-bold ${abaixoMinimo.length > 0 ? "text-amber-500" : ""}`}>
              {abaixoMinimo.length}
            </p>
          </CardContent>
        </Card>
      </div>

      {atrasados.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-2">Empréstimos em atraso</h2>
          <div className="space-y-2">
            {atrasados.slice(0, 5).map((e: any) => (
              <Card key={e.id}>
                <CardContent className="py-3 flex items-center justify-between">
                  <div>
                    <p className="font-medium">Empréstimo</p>
                    <p className="text-xs text-muted-foreground">
                      Prazo: {new Date(e.dataPrazoDevolucao).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  <Badge variant="destructive">Atrasado</Badge>
                </CardContent>
              </Card>
            ))}
            <Link to="/almoxarifado/emprestimos" className="text-sm text-primary">Ver todos</Link>
          </div>
        </div>
      )}

      {pendentes.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-2">Solicitações pendentes</h2>
          <div className="space-y-2">
            {pendentes.slice(0, 5).map((s: any) => (
              <Card key={s.id}>
                <CardContent className="py-3 flex items-center justify-between">
                  <p className="text-sm">Solicitação de {new Date(s.criadoEm).toLocaleDateString("pt-BR")}</p>
                  <Badge>Aguardando</Badge>
                </CardContent>
              </Card>
            ))}
            <Link to="/almoxarifado/solicitacoes" className="text-sm text-primary">Ver todas</Link>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Página de Solicitações**

```tsx
// artifacts/seshat/src/pages/almoxarifado/solicitacoes.tsx
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

export default function AlmoxarifadoSolicitacoesPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [modalAprovar, setModalAprovar] = useState<any>(null);
  const [modalRejeitar, setModalRejeitar] = useState<any>(null);
  const [parecer, setParecer] = useState("");

  const { data: solic = [] } = useQuery({
    queryKey: ["almox-solicitacoes"],
    queryFn: () => customFetch("/api/almoxarifado/solicitacoes").then((r) => r.json()),
  });

  const pendentes = solic.filter((s: any) => s.status === "submetida");
  const separacao = solic.filter((s: any) => ["em_separacao","parcialmente_atendida"].includes(s.status));
  const historico = solic.filter((s: any) => ["atendida","rejeitada","cancelada"].includes(s.status));

  const mutate = (url: string, body?: any) =>
    customFetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
      .then((r) => { if (!r.ok) throw new Error("Erro"); })
      .then(() => qc.invalidateQueries({ queryKey: ["almox-solicitacoes"] }));

  const aprovarMutation = useMutation({
    mutationFn: (sol: any) => mutate(`/api/almoxarifado/solicitacoes/${sol.id}/aprovar`, { itens: [] }),
    onSuccess: () => { toast({ title: "Aprovado." }); setModalAprovar(null); },
    onError: () => toast({ title: "Erro ao aprovar.", variant: "destructive" }),
  });
  const rejeitarMutation = useMutation({
    mutationFn: ({ id, parecer }: { id: string; parecer: string }) =>
      mutate(`/api/almoxarifado/solicitacoes/${id}/rejeitar`, { parecer }),
    onSuccess: () => { toast({ title: "Rejeitado." }); setModalRejeitar(null); setParecer(""); },
    onError: () => toast({ title: "Erro ao rejeitar.", variant: "destructive" }),
  });
  const separarMutation = useMutation({
    mutationFn: (id: string) => mutate(`/api/almoxarifado/solicitacoes/${id}/separar`),
    onSuccess: () => toast({ title: "Em separação." }),
  });
  const entregarMutation = useMutation({
    mutationFn: (id: string) => mutate(`/api/almoxarifado/solicitacoes/${id}/entregar`, { itensEntregues: [] }),
    onSuccess: () => toast({ title: "Entregue." }),
  });

  const SolCard = ({ sol, actions }: { sol: any; actions: React.ReactNode }) => (
    <Card key={sol.id}>
      <CardContent className="py-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm">{new Date(sol.criadoEm).toLocaleDateString("pt-BR")}</span>
          <Badge variant="outline">{sol.status}</Badge>
        </div>
        {sol.observacao && <p className="text-xs text-muted-foreground">{sol.observacao}</p>}
        <div className="flex gap-2">{actions}</div>
      </CardContent>
    </Card>
  );

  return (
    <div className="p-6 space-y-4 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold">Solicitações</h1>
      <Tabs defaultValue="pendentes">
        <TabsList>
          <TabsTrigger value="pendentes">Pendentes ({pendentes.length})</TabsTrigger>
          <TabsTrigger value="separacao">Em Separação ({separacao.length})</TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
        </TabsList>
        <TabsContent value="pendentes" className="space-y-2 mt-4">
          {pendentes.map((s: any) => (
            <SolCard key={s.id} sol={s} actions={
              <>
                <Button size="sm" onClick={() => setModalAprovar(s)}>Aprovar</Button>
                <Button size="sm" variant="destructive" onClick={() => setModalRejeitar(s)}>Rejeitar</Button>
              </>
            } />
          ))}
        </TabsContent>
        <TabsContent value="separacao" className="space-y-2 mt-4">
          {separacao.map((s: any) => (
            <SolCard key={s.id} sol={s} actions={
              s.status === "aprovada"
                ? <Button size="sm" onClick={() => separarMutation.mutate(s.id)}>Iniciar Separação</Button>
                : <Button size="sm" onClick={() => entregarMutation.mutate(s.id)}>Confirmar Entrega</Button>
            } />
          ))}
        </TabsContent>
        <TabsContent value="historico" className="space-y-2 mt-4">
          {historico.map((s: any) => (
            <SolCard key={s.id} sol={s} actions={<></>} />
          ))}
        </TabsContent>
      </Tabs>

      <Dialog open={!!modalAprovar} onOpenChange={() => setModalAprovar(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Aprovar Solicitação</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Confirmar aprovação com quantidades solicitadas?</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalAprovar(null)}>Cancelar</Button>
            <Button onClick={() => aprovarMutation.mutate(modalAprovar)}>Aprovar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!modalRejeitar} onOpenChange={() => { setModalRejeitar(null); setParecer(""); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rejeitar Solicitação</DialogTitle></DialogHeader>
          <Textarea placeholder="Informe o motivo da rejeição..." value={parecer} onChange={(e) => setParecer(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalRejeitar(null)}>Cancelar</Button>
            <Button variant="destructive" disabled={!parecer.trim()} onClick={() => rejeitarMutation.mutate({ id: modalRejeitar.id, parecer })}>Rejeitar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 3: Página de Empréstimos**

```tsx
// artifacts/seshat/src/pages/almoxarifado/emprestimos.tsx
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

export default function AlmoxarifadoEmprestimosPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: emprestimos = [] } = useQuery({
    queryKey: ["almox-emprestimos"],
    queryFn: () => customFetch("/api/almoxarifado/emprestimos").then((r) => r.json()),
  });

  const acao = (url: string) =>
    customFetch(url, { method: "PUT", headers: { "Content-Type": "application/json" } })
      .then((r) => { if (!r.ok) throw new Error("Erro"); })
      .then(() => qc.invalidateQueries({ queryKey: ["almox-emprestimos"] }));

  const retirarMutation = useMutation({
    mutationFn: (id: string) => acao(`/api/almoxarifado/emprestimos/${id}/retirar`),
    onSuccess: () => toast({ title: "Retirada registrada." }),
    onError: () => toast({ title: "Erro.", variant: "destructive" }),
  });
  const devolverMutation = useMutation({
    mutationFn: (id: string) => acao(`/api/almoxarifado/emprestimos/${id}/devolver`),
    onSuccess: () => toast({ title: "Devolução registrada." }),
    onError: () => toast({ title: "Erro.", variant: "destructive" }),
  });
  const extraviarMutation = useMutation({
    mutationFn: (id: string) => acao(`/api/almoxarifado/emprestimos/${id}/extraviar`),
    onSuccess: () => toast({ title: "Extravio registrado." }),
    onError: () => toast({ title: "Erro.", variant: "destructive" }),
  });

  const statusVariant: Record<string, any> = {
    pendente: "secondary", retirado: "default", atrasado: "destructive",
    devolvido: "outline", extraviado: "destructive",
  };

  return (
    <div className="p-6 space-y-4 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold">Empréstimos</h1>
      {emprestimos.length === 0 && <p className="text-muted-foreground">Nenhum empréstimo encontrado.</p>}
      {emprestimos.map((e: any) => (
        <Card key={e.id}>
          <CardContent className="py-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Prazo: {new Date(e.dataPrazoDevolucao).toLocaleDateString("pt-BR")}</p>
                {e.dataRetirada && <p className="text-xs text-muted-foreground">Retirado em: {new Date(e.dataRetirada).toLocaleDateString("pt-BR")}</p>}
              </div>
              <Badge variant={statusVariant[e.status] ?? "default"}>{e.status}</Badge>
            </div>
            <div className="flex gap-2">
              {e.status === "pendente" && <Button size="sm" onClick={() => retirarMutation.mutate(e.id)}>Registrar Retirada</Button>}
              {["retirado","atrasado"].includes(e.status) && (
                <>
                  <Button size="sm" onClick={() => devolverMutation.mutate(e.id)}>Devolver</Button>
                  <Button size="sm" variant="destructive" onClick={() => extraviarMutation.mutate(e.id)}>Extraviar</Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add artifacts/seshat/src/pages/almoxarifado/
git commit -m "feat(almoxarifado): UI dashboard, solicitações e empréstimos"
```

---

### Task 8: UI — App.tsx + Menu + Catálogo/Movimentos

**Files:**
- Create: `artifacts/seshat/src/pages/almoxarifado/catalogo.tsx`
- Create: `artifacts/seshat/src/pages/almoxarifado/movimentos.tsx`
- Modify: `artifacts/seshat/src/App.tsx` — registrar rotas
- Modify: `artifacts/seshat/src/components/layout.tsx` — adicionar itens de menu

**Interfaces:**
- Consumes: páginas criadas nas Tasks 6 e 7; permissões `almoxarifado:manage` e `almoxarifado:solicitar`
- Produces: rotas `/portal-almoxarifado`, `/almoxarifado`, `/almoxarifado/solicitacoes`, `/almoxarifado/emprestimos`, `/almoxarifado/itens`, `/almoxarifado/movimentos`

- [ ] **Step 1: Criar página de catálogo (gestão)**

```tsx
// artifacts/seshat/src/pages/almoxarifado/catalogo.tsx
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export default function AlmoxarifadoCatalogoPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [modal, setModal] = useState<"novo"|"editar"|null>(null);
  const [form, setForm] = useState({ nome: "", unidadeMedida: "", tipo: "consumivel", estoqueMinimo: "0", prazoPadraoDias: "" });
  const [editId, setEditId] = useState<string|null>(null);

  const { data: itens = [] } = useQuery({
    queryKey: ["almox-itens"],
    queryFn: () => customFetch("/api/almoxarifado/itens").then((r) => r.json()),
  });

  const salvarMutation = useMutation({
    mutationFn: (payload: any) => {
      const url = editId ? `/api/almoxarifado/itens/${editId}` : "/api/almoxarifado/itens";
      return customFetch(url, {
        method: editId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => { if (!r.ok) throw new Error("Erro"); });
    },
    onSuccess: () => {
      toast({ title: editId ? "Item atualizado." : "Item criado." });
      qc.invalidateQueries({ queryKey: ["almox-itens"] });
      setModal(null);
    },
    onError: () => toast({ title: "Erro ao salvar.", variant: "destructive" }),
  });

  const inativarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/itens/${id}/inativar`, { method: "PUT" })
        .then((r) => { if (!r.ok) throw new Error("Erro"); }),
    onSuccess: () => { toast({ title: "Item inativado." }); qc.invalidateQueries({ queryKey: ["almox-itens"] }); },
  });

  const abrirEditar = (item: any) => {
    setEditId(item.id);
    setForm({ nome: item.nome, unidadeMedida: item.unidadeMedida, tipo: item.tipo, estoqueMinimo: item.estoqueMinimo, prazoPadraoDias: item.prazoPadraoDias ?? "" });
    setModal("editar");
  };

  const salvar = () => salvarMutation.mutate({
    ...form,
    estoqueMinimo: Number(form.estoqueMinimo),
    prazoPadraoDias: form.prazoPadraoDias ? Number(form.prazoPadraoDias) : null,
  });

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Catálogo de Itens</h1>
        <Button onClick={() => { setEditId(null); setForm({ nome: "", unidadeMedida: "unidade", tipo: "consumivel", estoqueMinimo: "0", prazoPadraoDias: "" }); setModal("novo"); }}>
          Novo Item
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Unidade</TableHead>
            <TableHead>Disponível</TableHead>
            <TableHead>Status</TableHead>
            <TableHead></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {itens.map((item: any) => {
            const disponivel = Number(item.quantidadeFisica ?? 0) - Number(item.quantidadeReservada ?? 0);
            return (
              <TableRow key={item.id}>
                <TableCell>{item.nome}</TableCell>
                <TableCell>{item.tipo === "emprestavel" ? "Emprestável" : "Consumível"}</TableCell>
                <TableCell>{item.unidadeMedida}</TableCell>
                <TableCell>{disponivel.toFixed(0)}</TableCell>
                <TableCell><Badge variant={item.ativo ? "default" : "secondary"}>{item.ativo ? "Ativo" : "Inativo"}</Badge></TableCell>
                <TableCell className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => abrirEditar(item)}>Editar</Button>
                  {item.ativo && <Button size="sm" variant="ghost" onClick={() => inativarMutation.mutate(item.id)}>Inativar</Button>}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={!!modal} onOpenChange={() => setModal(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{modal === "novo" ? "Novo Item" : "Editar Item"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Input placeholder="Nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            <Input placeholder="Unidade de medida" value={form.unidadeMedida} onChange={(e) => setForm({ ...form, unidadeMedida: e.target.value })} />
            <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="consumivel">Consumível</SelectItem>
                <SelectItem value="emprestavel">Emprestável</SelectItem>
              </SelectContent>
            </Select>
            <Input placeholder="Estoque mínimo" type="number" value={form.estoqueMinimo} onChange={(e) => setForm({ ...form, estoqueMinimo: e.target.value })} />
            {form.tipo === "emprestavel" && (
              <Input placeholder="Prazo padrão (dias)" type="number" value={form.prazoPadraoDias} onChange={(e) => setForm({ ...form, prazoPadraoDias: e.target.value })} />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(null)}>Cancelar</Button>
            <Button onClick={salvar}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 2: Criar página de movimentos**

```tsx
// artifacts/seshat/src/pages/almoxarifado/movimentos.tsx
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export default function AlmoxarifadoMovimentosPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ itemId: "", tipo: "entrada", quantidade: "", motivo: "", observacao: "", idempotenciaKey: "" });

  const { data: movimentos = [] } = useQuery({
    queryKey: ["almox-movimentos"],
    queryFn: () => customFetch("/api/almoxarifado/movimentos").then((r) => r.json()),
  });

  const { data: itens = [] } = useQuery({
    queryKey: ["almox-itens"],
    queryFn: () => customFetch("/api/almoxarifado/itens").then((r) => r.json()),
  });

  const lancarMutation = useMutation({
    mutationFn: (payload: any) =>
      customFetch("/api/almoxarifado/movimentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => { if (!r.ok) throw new Error("Erro"); }),
    onSuccess: () => {
      toast({ title: "Movimento lançado." });
      qc.invalidateQueries({ queryKey: ["almox-movimentos"] });
      setModal(false);
    },
    onError: () => toast({ title: "Erro ao lançar.", variant: "destructive" }),
  });

  const estornarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/movimentos/${id}/estornar`, { method: "POST" })
        .then((r) => { if (!r.ok) throw new Error("Erro"); }),
    onSuccess: () => { toast({ title: "Estornado." }); qc.invalidateQueries({ queryKey: ["almox-movimentos"] }); },
    onError: () => toast({ title: "Erro ao estornar.", variant: "destructive" }),
  });

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Movimentos de Estoque</h1>
        <Button onClick={() => setModal(true)}>Lançar Movimento</Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Item</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Qtd</TableHead>
            <TableHead>Motivo</TableHead>
            <TableHead></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movimentos.map((m: any) => {
            const item = itens.find((i: any) => i.id === m.itemId);
            return (
              <TableRow key={m.id}>
                <TableCell>{new Date(m.criadoEm).toLocaleDateString("pt-BR")}</TableCell>
                <TableCell>{item?.nome ?? m.itemId.substring(0, 8)}</TableCell>
                <TableCell>{m.tipo}</TableCell>
                <TableCell>{m.quantidade}</TableCell>
                <TableCell>{m.motivo}</TableCell>
                <TableCell>
                  {m.tipo !== "estorno" && m.referenciaTipo === "manual" && (
                    <Button size="sm" variant="ghost" onClick={() => estornarMutation.mutate(m.id)}>Estornar</Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent>
          <DialogHeader><DialogTitle>Lançar Movimento</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Select value={form.itemId} onValueChange={(v) => setForm({ ...form, itemId: v })}>
              <SelectTrigger><SelectValue placeholder="Selecione o item" /></SelectTrigger>
              <SelectContent>
                {itens.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="entrada">Entrada</SelectItem>
                <SelectItem value="ajuste">Ajuste</SelectItem>
              </SelectContent>
            </Select>
            <Input placeholder="Quantidade" type="number" value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })} />
            <Input placeholder="Motivo (ex: recebimento)" value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
            <Input placeholder="Chave de idempotência (opcional)" value={form.idempotenciaKey} onChange={(e) => setForm({ ...form, idempotenciaKey: e.target.value })} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(false)}>Cancelar</Button>
            <Button onClick={() => lancarMutation.mutate({
              itemId: form.itemId,
              tipo: form.tipo,
              quantidade: Number(form.quantidade),
              motivo: form.motivo,
              idempotenciaKey: form.idempotenciaKey || undefined,
            })}>Lançar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 3: Registrar rotas em App.tsx**

Localizar a seção de rotas em `artifacts/seshat/src/App.tsx` e adicionar (após outras rotas protegidas de portal/gestão):
```tsx
// Importações no topo:
import PortalAlmoxarifadoPage from "./pages/portal-almoxarifado/index.tsx";
import AlmoxarifadoDashboardPage from "./pages/almoxarifado/index.tsx";
import AlmoxarifadoSolicitacoesPage from "./pages/almoxarifado/solicitacoes.tsx";
import AlmoxarifadoEmprestimosPage from "./pages/almoxarifado/emprestimos.tsx";
import AlmoxarifadoCatalogoPage from "./pages/almoxarifado/catalogo.tsx";
import AlmoxarifadoMovimentosPage from "./pages/almoxarifado/movimentos.tsx";

// Rotas (dentro do elemento protegido por auth):
<Route path="/portal-almoxarifado" element={<PortalAlmoxarifadoPage />} />
<Route path="/almoxarifado" element={<AlmoxarifadoDashboardPage />} />
<Route path="/almoxarifado/solicitacoes" element={<AlmoxarifadoSolicitacoesPage />} />
<Route path="/almoxarifado/emprestimos" element={<AlmoxarifadoEmprestimosPage />} />
<Route path="/almoxarifado/itens" element={<AlmoxarifadoCatalogoPage />} />
<Route path="/almoxarifado/movimentos" element={<AlmoxarifadoMovimentosPage />} />
```

- [ ] **Step 4: Adicionar itens de menu em layout.tsx**

Em `artifacts/seshat/src/components/layout.tsx`, adicionar grupos ao menu (seguindo padrão `hasAny()`):
```tsx
// Importar ícone:
import { Package, PackageSearch } from "lucide-react";

// Para roles com almoxarifado:solicitar (professor, secretaria, gestao, coordenacao):
// (dentro do bloco de menu do portal do usuário logado)
{hasAny("almoxarifado:solicitar") && (
  <SidebarMenuItem>
    <SidebarMenuButton asChild>
      <Link to="/portal-almoxarifado">
        <Package className="h-4 w-4" />
        <span>Almoxarifado</span>
      </Link>
    </SidebarMenuButton>
  </SidebarMenuItem>
)}

// Para role almoxarifado (manage):
{hasAny("almoxarifado:manage") && (
  <>
    <SidebarGroupLabel>Almoxarifado</SidebarGroupLabel>
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/almoxarifado"><PackageSearch className="h-4 w-4" /><span>Dashboard</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/almoxarifado/solicitacoes"><Package className="h-4 w-4" /><span>Solicitações</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/almoxarifado/emprestimos"><Package className="h-4 w-4" /><span>Empréstimos</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/almoxarifado/itens"><Package className="h-4 w-4" /><span>Catálogo</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/almoxarifado/movimentos"><Package className="h-4 w-4" /><span>Movimentos</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </>
)}
```

- [ ] **Step 5: Verificar compilação frontend**

```bash
cd artifacts/seshat && npx tsc --noEmit
```
Esperado: sem erros.

- [ ] **Step 6: Commit final**

```bash
git add artifacts/seshat/src/pages/almoxarifado/ \
        artifacts/seshat/src/App.tsx \
        artifacts/seshat/src/components/layout.tsx
git commit -m "feat(almoxarifado): UI catálogo, movimentos, rotas e menu"
```
