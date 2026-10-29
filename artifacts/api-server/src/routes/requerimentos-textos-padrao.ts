import { Router } from "express";
import {
  db,
  textosPadraoRequerimentosTable,
  requerimentoTiposTable,
  eq,
  isNull,
  and,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { z } from "zod";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("roles:manage"));

const inputSchema = z.object({
  tipoId: z.string().uuid(),
  titulo: z.string().min(1).max(200),
  corpo: z.string().min(1).max(50000),
  ativo: z.boolean().optional().default(true),
});

const patchSchema = inputSchema.partial();

// GET /api/requerimentos/admin/textos-padrao
router.get("/", async (_req, res) => {
  const rows = await db
    .select({
      id: textosPadraoRequerimentosTable.id,
      tipoId: textosPadraoRequerimentosTable.tipoId,
      tipoNome: requerimentoTiposTable.nome,
      titulo: textosPadraoRequerimentosTable.titulo,
      corpo: textosPadraoRequerimentosTable.corpo,
      ativo: textosPadraoRequerimentosTable.ativo,
      criadoEm: textosPadraoRequerimentosTable.criadoEm,
      atualizadoEm: textosPadraoRequerimentosTable.atualizadoEm,
    })
    .from(textosPadraoRequerimentosTable)
    .leftJoin(requerimentoTiposTable, eq(requerimentoTiposTable.id, textosPadraoRequerimentosTable.tipoId))
    .where(isNull(textosPadraoRequerimentosTable.deletadoEm))
    .orderBy(requerimentoTiposTable.nome, textosPadraoRequerimentosTable.titulo);
  res.json(rows);
});

// POST /api/requerimentos/admin/textos-padrao
router.post("/", async (req, res) => {
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const { tipoId, titulo, corpo, ativo } = parsed.data;

  const [row] = await db
    .insert(textosPadraoRequerimentosTable)
    .values({ tipoId, titulo, corpo, ativo })
    .returning();
  res.status(201).json(row);
});

// PUT /api/requerimentos/admin/textos-padrao/:id
router.put("/:id", async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const [row] = await db
    .update(textosPadraoRequerimentosTable)
    .set({ ...parsed.data, atualizadoEm: new Date() })
    .where(and(
      eq(textosPadraoRequerimentosTable.id, req.params.id),
      isNull(textosPadraoRequerimentosTable.deletadoEm),
    ))
    .returning();
  if (!row) return res.status(404).json({ error: "Não encontrado." });
  res.json(row);
});

// DELETE /api/requerimentos/admin/textos-padrao/:id
router.delete("/:id", async (req, res) => {
  const [row] = await db
    .update(textosPadraoRequerimentosTable)
    .set({ deletadoEm: new Date() })
    .where(and(
      eq(textosPadraoRequerimentosTable.id, req.params.id),
      isNull(textosPadraoRequerimentosTable.deletadoEm),
    ))
    .returning();
  if (!row) return res.status(404).json({ error: "Não encontrado." });
  res.status(204).end();
});

export default router;
