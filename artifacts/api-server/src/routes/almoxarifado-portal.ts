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

  if (solicitacoes.length === 0) return res.json({ solicitacoes: [] });

  const solicitacaoIds = solicitacoes.map((s) => s.id);

  const itens = await db
    .select()
    .from(almoxarifadoSolicitacaoItensTable)
    .where(inArray(almoxarifadoSolicitacaoItensTable.solicitacaoId, solicitacaoIds));

  const itemIds = itens.map((i) => i.id);

  // Build solicitacaoItemId→itemNome map for enriching empréstimos
  const uniqueItemIds = [...new Set(itens.map((i) => i.itemId).filter(Boolean) as string[])];
  const itemRows = uniqueItemIds.length > 0
    ? await db.select({ id: almoxarifadoItensTable.id, nome: almoxarifadoItensTable.nome })
        .from(almoxarifadoItensTable)
        .where(inArray(almoxarifadoItensTable.id, uniqueItemIds))
    : [];
  const itemByItemId: Record<string, string> = Object.fromEntries(itemRows.map((r) => [r.id, r.nome]));
  // Map solicitacaoItemId → itemNome
  const itemNomeMap: Record<string, string> = Object.fromEntries(
    itens.map((i) => [i.id, itemByItemId[i.itemId] ?? ""])
  );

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
        itemNome: itemNomeMap[item.id],
        emprestimos: emprestimos
          .filter((e) => e.solicitacaoItemId === item.id)
          .map((e) => ({
            ...e,
            itemNome: itemNomeMap[e.solicitacaoItemId] ?? null,
            quantidade: Number(item.quantidadeSolicitada),
            devolvido: e.status === "devolvido",
          })),
      })),
    };
  });

  res.json({ solicitacoes: result });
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
    .where(and(
      eq(almoxarifadoItensTable.ativo, true),
      sql`${almoxarifadoSaldosTable.quantidadeFisica} - ${almoxarifadoSaldosTable.quantidadeReservada} > 0`,
    ))
    .orderBy(almoxarifadoItensTable.nome);

  const grouped: Record<string, { categoriaId: string | null; categoriaNome: string | null; itens: typeof rows }> = {};
  for (const item of rows) {
    const key = item.categoriaId ?? "__sem_categoria__";
    if (!grouped[key]) {
      grouped[key] = { categoriaId: item.categoriaId, categoriaNome: item.categoriaNome, itens: [] };
    }
    grouped[key].itens.push(item);
  }

  res.json({ categorias: Object.values(grouped) });
});

export default router;
