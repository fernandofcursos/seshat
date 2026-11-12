// artifacts/api-server/src/routes/almoxarifado-emprestimos.ts
import { Router } from "express";
import {
  db,
  almoxarifadoEmprestimosTable,
  almoxarifadoSolicitacaoItensTable,
  almoxarifadoSolicitacoesTable,
  almoxarifadoItensTable,
  almoxarifadoSaldosTable,
  almoxarifadoMovimentosTable,
  usuariosTable,
  eq, and, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:manage"));

// GET /emprestimos — lista empréstimos com joins, detecta atrasos on-demand
router.get("/emprestimos", async (req, res) => {
  const { status } = req.query as { status?: string };
  const agora = new Date();

  // Marcar como atrasado todos que passaram do prazo
  await db.update(almoxarifadoEmprestimosTable)
    .set({ status: "atrasado", atualizadoEm: agora })
    .where(and(
      eq(almoxarifadoEmprestimosTable.status, "retirado"),
      sql`${almoxarifadoEmprestimosTable.dataPrazoDevolucao} < ${agora.toISOString().substring(0, 10)}`,
    ));

  const baseQuery = db
    .select({
      id: almoxarifadoEmprestimosTable.id,
      solicitacaoItemId: almoxarifadoEmprestimosTable.solicitacaoItemId,
      dataPrazoDevolucao: almoxarifadoEmprestimosTable.dataPrazoDevolucao,
      dataRetirada: almoxarifadoEmprestimosTable.dataRetirada,
      dataDevolucao: almoxarifadoEmprestimosTable.dataDevolucao,
      status: almoxarifadoEmprestimosTable.status,
      registradoPorId: almoxarifadoEmprestimosTable.registradoPorId,
      observacao: almoxarifadoEmprestimosTable.observacao,
      notificacaoAtrasoEm: almoxarifadoEmprestimosTable.notificacaoAtrasoEm,
      criadoEm: almoxarifadoEmprestimosTable.criadoEm,
      atualizadoEm: almoxarifadoEmprestimosTable.atualizadoEm,
      itemNome: almoxarifadoItensTable.nome,
      solicitanteNome: usuariosTable.nome,
      solicitanteId: almoxarifadoSolicitacoesTable.solicitanteId,
      solicitacaoId: almoxarifadoSolicitacoesTable.id,
    })
    .from(almoxarifadoEmprestimosTable)
    .innerJoin(
      almoxarifadoSolicitacaoItensTable,
      eq(almoxarifadoSolicitacaoItensTable.id, almoxarifadoEmprestimosTable.solicitacaoItemId),
    )
    .innerJoin(
      almoxarifadoItensTable,
      eq(almoxarifadoItensTable.id, almoxarifadoSolicitacaoItensTable.itemId),
    )
    .innerJoin(
      almoxarifadoSolicitacoesTable,
      eq(almoxarifadoSolicitacoesTable.id, almoxarifadoSolicitacaoItensTable.solicitacaoId),
    )
    .innerJoin(
      usuariosTable,
      eq(usuariosTable.id, almoxarifadoSolicitacoesTable.solicitanteId),
    )
    .where(status ? eq(almoxarifadoEmprestimosTable.status, status as "pendente" | "retirado" | "devolvido" | "extraviado" | "atrasado") : undefined)
    .orderBy(almoxarifadoEmprestimosTable.dataPrazoDevolucao);

  const rows = await baseQuery;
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
  void registrarAuditoria({
    tabela: "almoxarifado_emprestimos",
    operacao: "UPDATE",
    registroId: emp.id,
    usuarioId: req.usuarioId,
    ipOrigem: req.ip,
    endpoint: "PUT /api/almoxarifado/emprestimos/:id/retirar",
    metodoHttp: "PUT",
    statusHttp: 200,
  });
  res.json(updated);
});

// PUT /emprestimos/:id/devolver
router.put("/emprestimos/:id/devolver", async (req, res) => {
  const [emp] = await db.select().from(almoxarifadoEmprestimosTable)
    .where(eq(almoxarifadoEmprestimosTable.id, req.params.id));
  if (!emp) return res.status(404).json({ error: "Empréstimo não encontrado." });
  if (!["retirado", "atrasado"].includes(emp.status)) return res.status(422).json({ error: "Empréstimo não está retirado." });

  const [solItem] = await db.select().from(almoxarifadoSolicitacaoItensTable)
    .where(eq(almoxarifadoSolicitacaoItensTable.id, emp.solicitacaoItemId));
  if (!solItem) return res.status(422).json({ error: "Item da solicitação não encontrado." });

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
  if (!["retirado", "atrasado"].includes(emp.status)) return res.status(422).json({ error: "Empréstimo não está retirado." });

  await db.update(almoxarifadoEmprestimosTable)
    .set({ status: "extraviado", dataDevolucao: new Date(), registradoPorId: req.usuarioId, observacao, atualizadoEm: new Date() })
    .where(eq(almoxarifadoEmprestimosTable.id, emp.id));

  res.json({ ok: true });
});

export default router;
