// artifacts/api-server/src/routes/almoxarifado-portal.ts
import { Router } from "express";
import {
  db,
  almoxarifadoSolicitacoesTable,
  almoxarifadoSolicitacaoItensTable,
  almoxarifadoEmprestimosTable,
  almoxarifadoItensTable,
  almoxarifadoSaldosTable,
  almoxarifadoCategoriasTable,
  eq, and, sql, notInArray, inArray,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:solicitar"));

// GET /me — minhas solicitações ativas com itens e empréstimos
router.get("/me", async (req, res) => {
  const solicitacoes = await db
    .select()
    .from(almoxarifadoSolicitacoesTable)
    .where(and(
      eq(almoxarifadoSolicitacoesTable.solicitanteId, req.usuarioId!),
      notInArray(almoxarifadoSolicitacoesTable.status, ["cancelada", "rejeitada"]),
    ))
    .orderBy(sql`${almoxarifadoSolicitacoesTable.criadoEm} DESC`);

  if (solicitacoes.length === 0) return res.json([]);

  const solicitacaoIds = solicitacoes.map((s) => s.id);

  const itens = await db
    .select()
    .from(almoxarifadoSolicitacaoItensTable)
    .where(inArray(almoxarifadoSolicitacaoItensTable.solicitacaoId, solicitacaoIds));

  const itemIds = itens.map((i) => i.id);

  const emprestimos = itemIds.length > 0
    ? await db
        .select()
        .from(almoxarifadoEmprestimosTable)
        .where(inArray(almoxarifadoEmprestimosTable.solicitacaoItemId, itemIds))
    : [];

  const result = solicitacoes.map((sol) => {
    const solItens = itens.filter((i) => i.solicitacaoId === sol.id);
    return {
      ...sol,
      itens: solItens.map((item) => ({
        ...item,
        emprestimos: emprestimos.filter((e) => e.solicitacaoItemId === item.id),
      })),
    };
  });

  res.json(result);
});

// GET /catalogo — itens disponíveis agrupados por categoria
router.get("/catalogo", async (_req, res) => {
  const rows = await db
    .select({
      id: almoxarifadoItensTable.id,
      nome: almoxarifadoItensTable.nome,
      descricao: almoxarifadoItensTable.descricao,
      unidadeMedida: almoxarifadoItensTable.unidadeMedida,
      tipo: almoxarifadoItensTable.tipo,
      categoriaId: almoxarifadoItensTable.categoriaId,
      categoriaNome: almoxarifadoCategoriasTable.nome,
      prazoPadraoDias: almoxarifadoItensTable.prazoPadraoDias,
      quantidadeDisponivel: sql<string>`
        ${almoxarifadoSaldosTable.quantidadeFisica} - ${almoxarifadoSaldosTable.quantidadeReservada}
      `,
    })
    .from(almoxarifadoItensTable)
    .innerJoin(almoxarifadoSaldosTable, eq(almoxarifadoSaldosTable.itemId, almoxarifadoItensTable.id))
    .leftJoin(almoxarifadoCategoriasTable, eq(almoxarifadoCategoriasTable.id, almoxarifadoItensTable.categoriaId))
    .where(eq(almoxarifadoItensTable.ativo, true))
    .orderBy(almoxarifadoItensTable.nome);

  // Filter items with quantidadeDisponivel > 0 and group by categoria
  const available = rows.filter((r) => parseFloat(r.quantidadeDisponivel ?? "0") > 0);

  const grouped: Record<string, { categoriaId: string | null; categoriaNome: string | null; itens: typeof available }> = {};
  for (const item of available) {
    const key = item.categoriaId ?? "__sem_categoria__";
    if (!grouped[key]) {
      grouped[key] = { categoriaId: item.categoriaId, categoriaNome: item.categoriaNome, itens: [] };
    }
    grouped[key].itens.push(item);
  }

  res.json(Object.values(grouped));
});

export default router;
