// artifacts/api-server/src/routes/almoxarifado-estoque.ts
import { Router, type Response } from "express";
import { z } from "zod";
import {
  db,
  almoxarifadoSaldosTable,
  almoxarifadoMovimentosTable,
  almoxarifadoItensTable,
  eq, and, gte, lte, sql,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("almoxarifado:manage"));

// ── Helpers ───────────────────────────────────────────────────────────────────

// Erro de regra de negócio: convertido em resposta HTTP com o status indicado.
// (O handler global de erros responde 500 para qualquer exceção, então os
// status de negócio são tratados aqui, nas rotas.)
class EstoqueError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function responderErroEstoque(err: unknown, res: Response): void {
  if (err instanceof EstoqueError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  throw err; // delega ao handler global de erros
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const dataIsoSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");

// ── Saldos ────────────────────────────────────────────────────────────────────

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
    quantidadeDisponivel: round2(Number(r.quantidadeFisica) - Number(r.quantidadeReservada)),
    alertaMinimo: Number(r.quantidadeFisica) <= Number(r.estoqueMinimo),
    alertaReposicao: Number(r.quantidadeFisica) <= Number(r.pontoReposicao),
  }));
  res.json(result);
});

// ── Movimentos ────────────────────────────────────────────────────────────────

const movimentoSchema = z
  .object({
    itemId: z.string().uuid(),
    tipo: z.enum(["entrada", "ajuste"]),
    // Para 'entrada' é a quantidade recebida (delta).
    // Para 'ajuste' é o NOVO valor absoluto de quantidade_fisica (ruling do preflight).
    quantidade: z.number().nonnegative().max(99999999.99),
    motivo: z.string().min(1).max(60),
    lote: z.string().max(60).optional(),
    validade: dataIsoSchema.optional(),
    fornecedorId: z.string().uuid().optional(),
    idempotenciaKey: z.string().min(1).max(100).optional(),
    observacao: z.string().max(2000).optional(),
  })
  .refine((d) => d.tipo === "ajuste" || d.quantidade > 0, {
    message: "Entrada exige quantidade maior que zero.",
    path: ["quantidade"],
  });

// POST /movimentos — entrada ou ajuste manual (atômico, com lock no saldo)
router.post("/movimentos", async (req, res) => {
  const parsed = movimentoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados inválidos.", detalhes: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;

  try {
    const { movimento, reutilizado } = await db.transaction(async (tx) => {
      // Lock do saldo antes de qualquer leitura dependente (serializa movimentos do item)
      const [saldo] = await tx
        .select()
        .from(almoxarifadoSaldosTable)
        .where(eq(almoxarifadoSaldosTable.itemId, data.itemId))
        .for("update");
      if (!saldo) throw new EstoqueError(404, "Item sem saldo cadastrado.");

      const [item] = await tx
        .select({ ativo: almoxarifadoItensTable.ativo })
        .from(almoxarifadoItensTable)
        .where(eq(almoxarifadoItensTable.id, data.itemId));
      if (!item?.ativo) throw new EstoqueError(422, "Item inativo não pode receber movimentos.");

      // Idempotência: repetição da mesma chave devolve o movimento já registrado
      if (data.idempotenciaKey) {
        const [existente] = await tx
          .select()
          .from(almoxarifadoMovimentosTable)
          .where(eq(almoxarifadoMovimentosTable.idempotenciaKey, data.idempotenciaKey));
        if (existente) return { movimento: existente, reutilizado: true };
      }

      const atual = Number(saldo.quantidadeFisica);
      const novaFisica = data.tipo === "entrada" ? round2(atual + data.quantidade) : data.quantidade;
      if (novaFisica < 0) throw new EstoqueError(422, "Saldo não pode ficar negativo.");

      await tx
        .update(almoxarifadoSaldosTable)
        .set({ quantidadeFisica: novaFisica.toFixed(2), atualizadoEm: new Date() })
        .where(eq(almoxarifadoSaldosTable.itemId, data.itemId));

      const [mov] = await tx
        .insert(almoxarifadoMovimentosTable)
        .values({
          itemId: data.itemId,
          tipo: data.tipo,
          quantidade: data.quantidade.toFixed(2),
          motivo: data.motivo,
          referenciaTipo: "manual",
          lote: data.lote,
          validade: data.validade,
          fornecedorId: data.fornecedorId,
          idempotenciaKey: data.idempotenciaKey,
          registradoPorId: req.usuarioId!,
          observacao: data.observacao,
        })
        .returning();
      return { movimento: mov, reutilizado: false };
    });

    res.status(reutilizado ? 200 : 201).json(movimento);
  } catch (err) {
    responderErroEstoque(err, res);
  }
});

// GET /movimentos — histórico (filtros opcionais: itemId, tipo, de, ate)
router.get("/movimentos", async (req, res) => {
  const { itemId, tipo, de, ate } = req.query;
  const conditions = [];
  if (itemId) conditions.push(eq(almoxarifadoMovimentosTable.itemId, String(itemId)));
  if (tipo) conditions.push(eq(almoxarifadoMovimentosTable.tipo, String(tipo)));

  if (de) {
    const inicio = new Date(String(de));
    if (Number.isNaN(inicio.getTime())) return res.status(400).json({ error: "Parâmetro 'de' inválido." });
    conditions.push(gte(almoxarifadoMovimentosTable.criadoEm, inicio));
  }
  if (ate) {
    const fim = new Date(String(ate));
    if (Number.isNaN(fim.getTime())) return res.status(400).json({ error: "Parâmetro 'ate' inválido." });
    conditions.push(lte(almoxarifadoMovimentosTable.criadoEm, fim));
  }

  const rows = await db
    .select()
    .from(almoxarifadoMovimentosTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(sql`${almoxarifadoMovimentosTable.criadoEm} DESC`)
    .limit(200);
  res.json(rows);
});

// ── Estorno ───────────────────────────────────────────────────────────────────

const estornoSchema = z.object({
  observacao: z.string().max(2000).optional(),
});

// POST /movimentos/:id/estornar — inverte o efeito de uma entrada ou saída (atômico)
router.post("/movimentos/:id/estornar", async (req, res) => {
  const idParsed = z.string().uuid().safeParse(req.params.id);
  if (!idParsed.success) return res.status(404).json({ error: "Movimento não encontrado." });

  const bodyParsed = estornoSchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    return res.status(400).json({ error: "Dados inválidos.", detalhes: bodyParsed.error.flatten() });
  }
  const { observacao } = bodyParsed.data;

  try {
    const estorno = await db.transaction(async (tx) => {
      const [original] = await tx
        .select()
        .from(almoxarifadoMovimentosTable)
        .where(eq(almoxarifadoMovimentosTable.id, idParsed.data));
      if (!original) throw new EstoqueError(404, "Movimento não encontrado.");

      if (original.tipo === "estorno") {
        throw new EstoqueError(422, "Um estorno não pode ser estornado.");
      }
      if (original.tipo === "ajuste") {
        // Ajuste grava o valor absoluto, não o delta: não há como inverter só pela quantidade.
        throw new EstoqueError(422, "Ajustes de saldo não podem ser estornados; registre um novo ajuste.");
      }
      if (original.referenciaTipo === "solicitacao" || original.referenciaTipo === "emprestimo") {
        throw new EstoqueError(422, "Movimentos de solicitação/empréstimo não podem ser estornados manualmente.");
      }

      // Lock do saldo ANTES de checar estorno anterior: duas requisições concorrentes
      // para o mesmo movimento ficam serializadas e a segunda enxerga o estorno da primeira.
      const [saldo] = await tx
        .select()
        .from(almoxarifadoSaldosTable)
        .where(eq(almoxarifadoSaldosTable.itemId, original.itemId))
        .for("update");
      if (!saldo) throw new EstoqueError(404, "Item sem saldo cadastrado.");

      const [jaEstornado] = await tx
        .select({ id: almoxarifadoMovimentosTable.id })
        .from(almoxarifadoMovimentosTable)
        .where(eq(almoxarifadoMovimentosTable.estornoDe, original.id));
      if (jaEstornado) throw new EstoqueError(409, "Este movimento já foi estornado.");

      // Estorno inverte o efeito do movimento original
      const quantidadeOriginal = Number(original.quantidade);
      const delta = original.tipo === "entrada" ? -quantidadeOriginal : quantidadeOriginal;
      const novaFisica = round2(Number(saldo.quantidadeFisica) + delta);
      if (novaFisica < 0) throw new EstoqueError(422, "Estorno deixaria saldo negativo.");

      await tx
        .update(almoxarifadoSaldosTable)
        .set({ quantidadeFisica: novaFisica.toFixed(2), atualizadoEm: new Date() })
        .where(eq(almoxarifadoSaldosTable.itemId, original.itemId));

      const [registro] = await tx
        .insert(almoxarifadoMovimentosTable)
        .values({
          itemId: original.itemId,
          tipo: "estorno",
          quantidade: original.quantidade,
          motivo: "estorno",
          referenciaTipo: "manual",
          estornoDe: original.id,
          registradoPorId: req.usuarioId!,
          observacao,
        })
        .returning();
      return registro;
    });

    res.status(201).json(estorno);
  } catch (err) {
    responderErroEstoque(err, res);
  }
});

export default router;
