// Envio do e-mail inicial (código de acesso + senha provisória) depois da carga de dados.
// Spec: docs/superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md
// Nenhuma senha é guardada nem devolvida: a lógica fica em lib/credenciais-iniciais.ts.
import { Router, Request, Response } from "express";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";
import { requireTenant } from "../middleware/tenant.js";
import { enviarCredenciais, LIMITE_ENVIO, type StatusEnvio } from "../lib/credenciais-iniciais.js";
import { criarRepositorioCredenciais } from "../lib/credenciais-iniciais-repositorio.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("credenciais:enviar"));
router.use(requireTenant);

const STATUS: StatusEnvio[] = ["nunca", "enviado", "falhou"];
const POR_PAGINA_PADRAO = 50;
const POR_PAGINA_MAX = 100;

const inteiroPositivo = (v: unknown, padrao: number, max = Number.MAX_SAFE_INTEGER): number => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : padrao;
};
const texto = (v: unknown): string | undefined => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, 64) : undefined;
};

// GET /api/credenciais-iniciais — fila de pendentes (primeiro acesso) da escola do token
router.get("/", async (req: Request, res: Response) => {
  try {
    const pagina = inteiroPositivo(req.query.pagina, 1);
    const porPagina = inteiroPositivo(req.query.porPagina, POR_PAGINA_PADRAO, POR_PAGINA_MAX);
    const status = STATUS.find((s) => s === req.query.status);
    const filtros = {
      perfil: texto(req.query.perfil), status, busca: texto(req.query.busca), pagina, porPagina,
    };
    const limpos = Object.fromEntries(Object.entries(filtros).filter(([, v]) => v !== undefined)) as typeof filtros;
    const r = await criarRepositorioCredenciais().listar(req.escolaId!, limpos);
    res.json({ ...r, pagina, porPagina });
  } catch (err) {
    console.error("[credenciais-iniciais] falha ao listar:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: "Erro ao listar credenciais pendentes" });
  }
});

const corpoEnviarSchema = z.union([
  z.object({ usuarioIds: z.array(z.string().uuid()).min(1).max(LIMITE_ENVIO) }),
  z.object({
    perfil: z.string().trim().min(1).max(64),
    somenteNaoEnviados: z.boolean().optional(),
  }),
]);

// POST /api/credenciais-iniciais/enviar — gera senha nova, grava só o hash e envia o e-mail
router.post("/enviar", async (req: Request, res: Response) => {
  const parsed = corpoEnviarSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: `Informe usuarioIds (até ${LIMITE_ENVIO}) ou perfil.` });
  }
  const d = parsed.data;
  // escolaId do corpo é ignorado: o tenant vem sempre do token.
  const selecao = "usuarioIds" in d
    ? { usuarioIds: d.usuarioIds }
    : { perfil: d.perfil, ...(d.somenteNaoEnviados !== undefined ? { somenteNaoEnviados: d.somenteNaoEnviados } : {}) };
  try {
    const resultado = await enviarCredenciais(criarRepositorioCredenciais(), {
      escolaId: req.escolaId!, adminId: req.usuarioId!, selecao,
    });
    // Auditoria só com contagens — nunca senha, e-mail ou nome
    await registrarAuditoria({
      tabela: "envios_credenciais_iniciais", operacao: "INSERT",
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/credenciais-iniciais/enviar", metodoHttp: "POST", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
      dadosDepois: {
        enviados: resultado.enviados, falhas: resultado.falhas.length,
        ignorados: resultado.ignorados, restantes: resultado.restantes,
      },
    });
    res.json(resultado);
  } catch (err) {
    console.error("[credenciais-iniciais] falha ao enviar:", (err as { cause?: { code?: string } })?.cause?.code ?? "erro");
    res.status(500).json({ error: "Erro ao enviar credenciais iniciais" });
  }
});

export default router;
