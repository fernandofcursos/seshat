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
  eq, and, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, buscarPermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";

const router = Router();
router.use(requireAuth);

const pid = (id: string | string[]): string => Array.isArray(id) ? id[0] : id;

// ── Helpers ───────────────────────────────────────────────────────────────────

async function isManage(usuarioId: string, escolaId: string | undefined) {
  const perms = await buscarPermissoes(usuarioId, escolaId);
  return perms.includes("almoxarifado:manage");
}

// ── Listar ────────────────────────────────────────────────────────────────────

router.get("/solicitacoes", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const manage = await isManage(req.usuarioId!, req.escolaId);
  const rows = await db
    .select()
    .from(almoxarifadoSolicitacoesTable)
    .where(manage ? undefined : eq(almoxarifadoSolicitacoesTable.solicitanteId, req.usuarioId! as string))
    .orderBy(sql`${almoxarifadoSolicitacoesTable.criadoEm} DESC`);
  res.json(rows);
});

// ── Detalhe ───────────────────────────────────────────────────────────────────

router.get("/solicitacoes/:id", requirePermissao("almoxarifado:solicitar"), async (req, res) => {
  const manage = await isManage(req.usuarioId!, req.escolaId);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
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
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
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
  const manage = await isManage(req.usuarioId!, req.escolaId);
  const solId = pid(req.params.id);

  // Pre-check existence and access before entering transaction
  const [solCheck] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, solId));
  if (!solCheck) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (!manage && solCheck.solicitanteId !== req.usuarioId) return res.status(403).json({ error: "Acesso negado." });
  if (!["rascunho","submetida","aprovada"].includes(solCheck.status)) {
    return res.status(422).json({ error: "Solicitação não pode ser cancelada neste status." });
  }

  await db.transaction(async (tx) => {
    // Re-read and lock inside transaction to prevent double-cancel race
    const [sol] = await tx.select().from(almoxarifadoSolicitacoesTable)
      .where(eq(almoxarifadoSolicitacoesTable.id, solId))
      .for("update");
    if (!sol || !["rascunho","submetida","aprovada"].includes(sol.status)) return;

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
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.status !== "submetida") return res.status(422).json({ error: "Apenas solicitações submetidas podem ser aprovadas." });

  // Deduplicate itens by itemId (last entry wins) to prevent double-reservation
  const itensMap = new Map<string, typeof data.itens[0]>();
  for (const it of data.itens) itensMap.set(it.itemId, it);
  const itensUnicos = Array.from(itensMap.values());

  try {
    await db.transaction(async (tx) => {
      // Atualizar quantidades aprovadas e criar reservas
      for (const aprovItem of itensUnicos) {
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
  } catch (err: any) {
    const status = err?.status ?? 500;
    return res.status(status).json({ error: err.message });
  }

  void registrarAuditoria({
    tabela: "almoxarifado_solicitacoes",
    operacao: "UPDATE",
    registroId: String(req.params.id),
    usuarioId: req.usuarioId,
    ipOrigem: req.ip,
    endpoint: "PUT /api/almoxarifado/solicitacoes/:id/aprovar",
    metodoHttp: "PUT",
    statusHttp: 200,
  });
  res.json({ ok: true });
});

// ── Rejeitar ──────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/rejeitar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const { parecer } = z.object({ parecer: z.string().min(1) }).parse(req.body);
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
  if (!sol) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (sol.status !== "submetida") return res.status(422).json({ error: "Apenas solicitações submetidas podem ser rejeitadas." });

  const [updated] = await db.update(almoxarifadoSolicitacoesTable)
    .set({ status: "rejeitada", parecer, atualizadoEm: new Date() })
    .where(eq(almoxarifadoSolicitacoesTable.id, sol.id))
    .returning();
  void registrarAuditoria({
    tabela: "almoxarifado_solicitacoes",
    operacao: "UPDATE",
    registroId: String(req.params.id),
    usuarioId: req.usuarioId,
    ipOrigem: req.ip,
    endpoint: "PUT /api/almoxarifado/solicitacoes/:id/rejeitar",
    metodoHttp: "PUT",
    statusHttp: 200,
  });
  res.json(updated);
});

// ── Separar ───────────────────────────────────────────────────────────────────

router.put("/solicitacoes/:id/separar", requirePermissao("almoxarifado:manage"), async (req, res) => {
  const [sol] = await db.select().from(almoxarifadoSolicitacoesTable)
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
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
    .where(eq(almoxarifadoSolicitacoesTable.id, pid(req.params.id)));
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

      // Read reserva before deleting — need its full quantidade to correctly decrement reservada
      const [reserva] = await tx.select().from(almoxarifadoReservasTable)
        .where(and(
          eq(almoxarifadoReservasTable.solicitacaoId, sol.id),
          eq(almoxarifadoReservasTable.itemId, solItem.itemId),
        ));

      // Remover reserva
      await tx.delete(almoxarifadoReservasTable)
        .where(and(
          eq(almoxarifadoReservasTable.solicitacaoId, sol.id),
          eq(almoxarifadoReservasTable.itemId, solItem.itemId),
        ));

      // Atualizar saldo: física -= entregue, reservada -= quantidade total da reserva
      const reservaQtd = reserva ? Number(reserva.quantidade) : entrega.quantidadeEntregue;
      await tx.update(almoxarifadoSaldosTable)
        .set({
          quantidadeFisica: sql`quantidade_fisica - ${entrega.quantidadeEntregue}`,
          quantidadeReservada: sql`quantidade_reservada - ${reservaQtd}`,
          atualizadoEm: new Date(),
        })
        .where(eq(almoxarifadoSaldosTable.itemId, solItem.itemId));

      // Para itens emprestáveis, criar empréstimo
      const [item] = await tx.select().from(almoxarifadoItensTable)
        .where(eq(almoxarifadoItensTable.id, solItem.itemId));
      if (item?.tipo === "emprestavel") {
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
