import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  db,
  consentimentosLgpdTable,
  solicitacoesLgpdTable,
  eq,
  and,
  isNull,
  desc,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { registrarAuditoria } from "../lib/audit.js";

// Fase 3: Rota de LGPD para consentimentos e solicitações de direitos
const router = Router();

// Textos LGPD em linguagem leiga para exibição no frontend (Art. 7, 18 LGPD)
export const TEXTOS_LGPD: Record<string, { titulo: string; texto: string }> = {
  uso_foto_carometro: {
    titulo: "Exibição da sua foto no carômetro escolar",
    texto:
      "Sua foto será exibida para professores e coordenadores desta escola " +
      "com o objetivo de facilitar a identificação dos estudantes. " +
      "Você pode revogar esse consentimento a qualquer momento. " +
      "Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD).",
  },
  registro_ocorrencias: {
    titulo: "Registro de ocorrências e comunicação aos responsáveis",
    texto:
      "Dados sobre sua conduta escolar (ocorrências, advertências) serão " +
      "registrados e comunicados ao(s) seu(s) responsável(is) legal(is). " +
      "Base legal: obrigação legal (Art. 7º, II) e legítimo interesse da " +
      "instituição de ensino (Art. 10).",
  },
  contato_emails: {
    titulo: "Envio de comunicados por e-mail",
    texto:
      "Seu endereço de e-mail será usado para enviar avisos, notas e " +
      "comunicados da escola. Você pode solicitar a exclusão desse dado " +
      "a qualquer momento pelo menu 'Privacidade > Meus Dados'. " +
      "Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD).",
  },
};

// Fase 3: Schema de validação para consentimento LGPD
const consentimentoSchema = z.object({
  finalidade: z.string().min(1, "Finalidade obrigatória"),
  consentido: z.boolean(),
  versaoPolitica: z.string().default("1.0"),
  baseLegal: z.enum([
    "consentimento",
    "obrigacao_legal",
    "politicas_publicas",
    "pesquisa",
    "contrato",
    "exercicio_regular",
    "protecao_vida",
    "tutela_saude",
    "interesse_legitimo",
    "protecao_credito",
  ]).default("consentimento"),
});

// Fase 3: Schema para solicitações de direitos LGPD (Art. 18)
const solicitacaoSchema = z.object({
  tipo: z.enum([
    "acesso",
    "correcao",
    "exclusao",
    "portabilidade",
    "oposicao",
    "anonimizacao",
    "revogacao_consentimento",
  ]),
  motivo: z.string().optional(),
});

// GET /api/lgpd/textos — textos LGPD públicos (sem autenticação)
router.get("/textos", (_req: Request, res: Response) => {
  res.json({ textos: TEXTOS_LGPD });
});

// Fase 3: POST /api/lgpd/consentimentos — registrar ou atualizar consentimento LGPD
router.post("/consentimentos", requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = consentimentoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Dados inválidos",
        issues: parsed.error.issues,
      });
    }

    const { finalidade, consentido, versaoPolitica, baseLegal } = parsed.data;

    const usuarioId = req.usuarioId!;

    // Buscar consentimento anterior NÃO revogado para mesmo usuário + finalidade
    const [consentimentoAnterior] = await db
      .select()
      .from(consentimentosLgpdTable)
      .where(
        and(
          eq(consentimentosLgpdTable.usuarioId, usuarioId),
          eq(consentimentosLgpdTable.finalidade, finalidade),
          isNull(consentimentosLgpdTable.revogadoEm),
        )
      )
      .limit(1);

    // Se houver consentimento anterior, marcá-lo como revogado
    if (consentimentoAnterior) {
      await db
        .update(consentimentosLgpdTable)
        .set({
          revogadoEm: new Date(),
          revogadoMotivo: "substituído por novo registro",
        })
        .where(eq(consentimentosLgpdTable.id, consentimentoAnterior.id));
    }

    // Inserir novo consentimento no banco
    const [novo] = await db
      .insert(consentimentosLgpdTable)
      .values({
        usuarioId,
        finalidade,
        versaoPolitica,
        consentido,
        ipOrigem: req.ip ?? null,
        userAgent: req.headers["user-agent"] ?? null,
        baseLegal,
      })
      .returning();

    // Registrar auditoria de consentimento (LGPD Art. 37)
    await registrarAuditoria({
      tabela: "consentimentos_lgpd",
      operacao: "INSERT",
      registroId: novo.id,
      usuarioId,
      ipOrigem: req.ip,
      endpoint: "POST /api/lgpd/consentimentos",
      statusHttp: 201,
      metodoHttp: "POST",
    });

    res.status(201).json({ consentimento: novo });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    res.status(500).json({ error: message });
  }
});

// Fase 3: GET /api/lgpd/consentimentos — listar consentimentos do usuário autenticado
router.get("/consentimentos", requireAuth, async (req: Request, res: Response) => {
  try {
    const consentimentos = await db
      .select()
      .from(consentimentosLgpdTable)
      .where(eq(consentimentosLgpdTable.usuarioId, req.usuarioId!))
      .orderBy(desc(consentimentosLgpdTable.consentidoEm));

    res.json({ consentimentos });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Erro ao listar consentimentos",
    });
  }
});

// Fase 3: POST /api/lgpd/solicitacoes-lgpd — criar solicitação de direito
router.post("/solicitacoes-lgpd", requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = solicitacaoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Dados inválidos",
        issues: parsed.error.issues,
      });
    }

    const { tipo, motivo } = parsed.data;
    const usuarioId = req.usuarioId!;

    // LGPD Art. 18 §5 — prazo de 15 dias para responder
    const prazoLegal = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

    const [solicitacao] = await db
      .insert(solicitacoesLgpdTable)
      .values({
        usuarioId,
        tipo,
        motivo,
        prazoLegal,
        status: "pendente",
      })
      .returning();

    // Registrar auditoria de solicitação de direito (LGPD Art. 37)
    await registrarAuditoria({
      tabela: "solicitacoes_lgpd",
      operacao: "INSERT",
      registroId: solicitacao.id,
      usuarioId,
      ipOrigem: req.ip,
      endpoint: "POST /api/lgpd/solicitacoes-lgpd",
      statusHttp: 201,
      metodoHttp: "POST",
    });

    res.status(201).json({ solicitacao });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    res.status(500).json({ error: message });
  }
});

// Fase 3: GET /api/lgpd/solicitacoes-lgpd — listar solicitações do usuário
router.get("/solicitacoes-lgpd", requireAuth, async (req: Request, res: Response) => {
  try {
    const solicitacoes = await db
      .select()
      .from(solicitacoesLgpdTable)
      .where(eq(solicitacoesLgpdTable.usuarioId, req.usuarioId!))
      .orderBy(desc(solicitacoesLgpdTable.criadoEm));

    res.json({ solicitacoes });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Erro ao listar solicitações",
    });
  }
});

export default router;
