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
