import { Router, Request, Response } from "express";
import { db, rolesTable, permissoesTable, rolesPermissoesTable, rolesPermissoesEscolaTable, usuariosRolesTable, eq, and } from "@workspace/db";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, buscarPermissoes, limparCachePermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";

const ROLES_PRIVILEGIADOS = ["super_admin", "administrador_escola"];

// Roles que um administrador de escola não pode editar (apenas neste guard; roles são globais).
// Inclui "administrador", role de sistema com todas as permissões exceto admin-escolas:manage.
const ROLES_NAO_EDITAVEIS_POR_ADMIN_ESCOLA = new Set([...ROLES_PRIVILEGIADOS, "administrador"]);

/** Permissões da role: base global e conjunto efetivo (base + ajustes da escola, se houver). */
async function permissoesDaRole(roleId: string, escolaId: string | undefined): Promise<{ base: string[]; efetivas: string[] }> {
  const baseRows = await db
    .select({ recurso: permissoesTable.recurso, acao: permissoesTable.acao })
    .from(rolesPermissoesTable)
    .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
    .where(eq(rolesPermissoesTable.roleId, roleId));
  const base = baseRows.map((p) => `${p.recurso}:${p.acao}`);
  if (!escolaId) return { base, efetivas: base };

  const ajustes = await db
    .select({ recurso: permissoesTable.recurso, acao: permissoesTable.acao, efeito: rolesPermissoesEscolaTable.efeito })
    .from(rolesPermissoesEscolaTable)
    .innerJoin(permissoesTable, eq(rolesPermissoesEscolaTable.permissaoId, permissoesTable.id))
    .where(and(eq(rolesPermissoesEscolaTable.escolaId, escolaId), eq(rolesPermissoesEscolaTable.roleId, roleId)));
  const set = new Set(base);
  for (const a of ajustes) if (a.efeito === "conceder") set.add(`${a.recurso}:${a.acao}`);
  for (const a of ajustes) if (a.efeito === "revogar") set.delete(`${a.recurso}:${a.acao}`);
  return { base, efetivas: [...set] };
}

const router = Router();
router.use(requireAuth);

const insertRoleSchema = z.object({
  nome: z.string().min(2).max(50),
  descricao: z.string().optional(),
  ativo: z.boolean().optional().default(true),
});

// GET /api/roles/disponiveis — roles que podem ser atribuídos a usuários (usuarios:manage)
// Exclui roles privilegiados (super_admin, administrador_escola, e roles com admin-escolas:manage)
router.get("/disponiveis", requirePermissao("usuarios:manage"), async (req: Request, res: Response) => {
  try {
    const [permAdminEscolas] = await db
      .select({ id: permissoesTable.id })
      .from(permissoesTable)
      .where(and(eq(permissoesTable.recurso, "admin-escolas"), eq(permissoesTable.acao, "manage")));

    const rolesPrivilegiadosIds = permAdminEscolas
      ? (await db
          .select({ roleId: rolesPermissoesTable.roleId })
          .from(rolesPermissoesTable)
          .where(eq(rolesPermissoesTable.permissaoId, permAdminEscolas.id))
        ).map((r) => r.roleId)
      : [];

    const todos = await db.select({ id: rolesTable.id, nome: rolesTable.nome }).from(rolesTable).orderBy(rolesTable.nome);
    const filtrados = todos.filter(
      (r) => !ROLES_PRIVILEGIADOS.includes(r.nome) && !rolesPrivilegiadosIds.includes(r.id),
    );
    res.json(filtrados);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar roles disponíveis" });
  }
});

// GET /api/roles/permissoes — DEVE vir ANTES de /:id para não ser interceptado
router.get("/permissoes", requirePermissao("roles:manage"), async (req: Request, res: Response) => {
  try {
    const permissoes = await db
      .select()
      .from(permissoesTable)
      .orderBy(permissoesTable.recurso, permissoesTable.acao);

    res.json(permissoes.map((p) => ({
      ...p,
      chave: `${p.recurso}:${p.acao}`,
    })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar permissões" });
  }
});

// GET /api/roles — listar roles com suas permissões (como chaves "recurso:acao")
router.get("/", requirePermissao("roles:manage"), async (req: Request, res: Response) => {
  try {
    const permissoesChamador = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdmin = permissoesChamador.includes("admin-escolas:manage");

    const todos = await db.select().from(rolesTable).orderBy(rolesTable.nome);
    const roles = isSuperAdmin ? todos : todos.filter((r) => !ROLES_PRIVILEGIADOS.includes(r.nome));

    // Super admin vê a base; administrador da escola vê o efetivo da escola do token.
    const escolaDoCalculo = isSuperAdmin ? undefined : req.escolaId;
    const rolesComPermissoes = [];
    for (const role of roles) {
      const { efetivas } = await permissoesDaRole(role.id, escolaDoCalculo);
      rolesComPermissoes.push({ ...role, permissoes: efetivas });
    }

    res.json(rolesComPermissoes);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar roles" });
  }
});

// GET /api/roles/:id
router.get("/:id", requirePermissao("roles:manage"), async (req: Request, res: Response) => {
  try {
    const [role] = await db.select().from(rolesTable).where(eq(rolesTable.id, String(req.params.id)));
    if (!role) return res.status(404).json({ error: "Role não encontrado" });

    const permissoesChamador = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const isSuperAdmin = permissoesChamador.includes("admin-escolas:manage");
    // a listagem já esconde as roles privilegiadas do administrador da escola; o detalhe também
    if (!isSuperAdmin && ROLES_PRIVILEGIADOS.includes(role.nome)) return res.status(404).json({ error: "Role não encontrado" });
    const { efetivas } = await permissoesDaRole(role.id, isSuperAdmin ? undefined : req.escolaId);

    res.json({ ...role, permissoes: efetivas });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar role" });
  }
});

// POST /api/roles — criar role (somente super admin)
router.post("/", requirePermissao("roles:manage"), requirePermissao("admin-escolas:manage"), async (req: Request, res: Response) => {
  try {
    const data = insertRoleSchema.parse(req.body);
    const [role] = await db.insert(rolesTable).values(data).returning();
    await registrarAuditoria({
      tabela: "roles", operacao: "INSERT", registroId: role.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "POST /api/roles", metodoHttp: "POST", statusHttp: 201,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.status(201).json({ ...role, permissoes: [] });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// PUT /api/roles/:id — atualizar role (somente super admin)
router.put("/:id", requirePermissao("roles:manage"), requirePermissao("admin-escolas:manage"), async (req: Request, res: Response) => {
  try {
    const data = insertRoleSchema.parse(req.body);
    const [role] = await db
      .update(rolesTable)
      .set({ ...data, atualizadoEm: new Date() })
      .where(eq(rolesTable.id, String(req.params.id)))
      .returning();
    if (!role) return res.status(404).json({ error: "Role não encontrado" });

    const permissoes = await db
      .select({ recurso: permissoesTable.recurso, acao: permissoesTable.acao })
      .from(rolesPermissoesTable)
      .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
      .where(eq(rolesPermissoesTable.roleId, role.id));

    await registrarAuditoria({
      tabela: "roles", operacao: "UPDATE", registroId: role.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/roles/:id", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ...role, permissoes: permissoes.map((p) => `${p.recurso}:${p.acao}`) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

/**
 * Validação (pura, sem I/O) da edição de permissões de um role por quem NÃO é super admin.
 * Retorna o erro 403 a aplicar, ou null se a edição é permitida.
 * Só a CONCESSÃO é restrita: permissões pedidas que a role ainda não tem efetivamente na escola
 * (`permissoesEfetivasDaRole`, padrão = base) devem estar entre as do chamador e nunca podem ser
 * `admin-escolas:manage`. Revogar é livre, pois o efeito fica confinado à escola do token.
 */
export function validarEdicaoPorAdminEscola(params: {
  role: { nome: string };
  permissoesBaseDaRole: string[];
  permissoesEfetivasDaRole?: string[];
  chavesPedidas: string[];
  permissoesChamador: string[];
}): { status: 403; error: string } | null {
  const { role, permissoesBaseDaRole, chavesPedidas, permissoesChamador } = params;
  const efetivas = params.permissoesEfetivasDaRole ?? permissoesBaseDaRole;

  if (ROLES_NAO_EDITAVEIS_POR_ADMIN_ESCOLA.has(role.nome) || permissoesBaseDaRole.includes("admin-escolas:manage")) {
    return { status: 403, error: "Role privilegiada: somente o super admin pode alterar suas permissões" };
  }

  const concedidas = chavesPedidas.filter((c) => !efetivas.includes(c));
  const negada = concedidas.find((c) => c === "admin-escolas:manage" || !permissoesChamador.includes(c));
  if (negada !== undefined) {
    return { status: 403, error: `Você não pode conceder a permissão: ${negada}` };
  }
  return null;
}

// PUT /api/roles/:id/permissoes — substituir permissões do role
// Super admin (admin-escolas:manage): grava a base global. Administrador da escola: grava só os
// ajustes (conceder/revogar) da escola do token em roles_permissoes_escola; nunca a base.
router.put("/:id/permissoes", requirePermissao("roles:manage"), async (req: Request, res: Response) => {
  try {
    const { permissoes: chaves } = z.object({
      permissoes: z.array(z.string()),
    }).parse(req.body);

    const roleId = String(req.params.id);
    const permissoesChamador = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const ehSuperAdmin = permissoesChamador.includes("admin-escolas:manage");

    let ajustes: { base: string[]; efetivas: string[] } | undefined;
    if (!ehSuperAdmin) {
      if (!req.escolaId) return res.status(400).json({ error: "Contexto de escola não definido." });

      const [role] = await db.select().from(rolesTable).where(eq(rolesTable.id, roleId));
      if (!role) return res.status(404).json({ error: "Role não encontrado" });

      ajustes = await permissoesDaRole(roleId, req.escolaId);

      const negado = validarEdicaoPorAdminEscola({
        role,
        permissoesBaseDaRole: ajustes.base,
        permissoesEfetivasDaRole: ajustes.efetivas,
        chavesPedidas: chaves,
        permissoesChamador,
      });
      if (negado) return res.status(negado.status).json({ error: negado.error });
    }

    // Resolver chaves para IDs
    const todasPermissoes = await db.select().from(permissoesTable);
    const idPorChave = new Map(todasPermissoes.map((p) => [`${p.recurso}:${p.acao}`, p.id]));

    if (ajustes) {
      const escolaId = req.escolaId!;
      const desejado = new Set(chaves);
      if ([...desejado].some((c) => !idPorChave.has(c))) {
        const desconhecida = [...desejado].find((c) => !idPorChave.has(c))!;
        return res.status(403).json({ error: `Você não pode conceder a permissão: ${desconhecida}` });
      }

      const mesmoConjunto = desejado.size === ajustes.efetivas.length && ajustes.efetivas.every((c) => desejado.has(c));
      if (!mesmoConjunto) {
        const base = new Set(ajustes.base);
        const conceder = [...desejado].filter((c) => !base.has(c));
        const revogar = ajustes.base.filter((c) => !desejado.has(c));

        const linhas = [
          ...conceder.map((c) => ({ escolaId, roleId, permissaoId: idPorChave.get(c)!, efeito: "conceder" as const, criadoPor: req.usuarioId })),
          ...revogar.map((c) => ({ escolaId, roleId, permissaoId: idPorChave.get(c)!, efeito: "revogar" as const, criadoPor: req.usuarioId })),
        ];
        // Delete + insert atômicos: se o insert falhar, os ajustes anteriores (revogações) permanecem.
        try {
          await db.transaction(async (tx) => {
            await tx.delete(rolesPermissoesEscolaTable).where(
              and(eq(rolesPermissoesEscolaTable.escolaId, escolaId), eq(rolesPermissoesEscolaTable.roleId, roleId)),
            );
            if (linhas.length > 0) await tx.insert(rolesPermissoesEscolaTable).values(linhas);
          });
        } catch (e) {
          const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
          if (code === "23505") {
            return res.status(409).json({ error: "Os ajustes da role foram alterados por outra requisição. Recarregue e tente novamente." });
          }
          throw e;
        }

        limparCachePermissoes();
        await registrarAuditoria({
          tabela: "roles_permissoes_escola", operacao: "UPDATE", registroId: roleId,
          usuarioId: req.usuarioId, ipOrigem: req.ip,
          endpoint: "PUT /api/roles/:id/permissoes", metodoHttp: "PUT", statusHttp: 200,
          duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
        });
      }
      return res.json({ ok: true, total: desejado.size });
    }

    const permissaoIds = chaves
      .map((chave) => idPorChave.get(chave))
      .filter((id): id is string => !!id);

    await db.delete(rolesPermissoesTable).where(eq(rolesPermissoesTable.roleId, roleId));

    if (permissaoIds.length > 0) {
      await db.insert(rolesPermissoesTable).values(
        permissaoIds.map((permissaoId) => ({ roleId: roleId, permissaoId }))
      );
    }

    limparCachePermissoes();
    await registrarAuditoria({
      tabela: "roles_permissoes", operacao: "UPDATE", registroId: roleId,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "PUT /api/roles/:id/permissoes", metodoHttp: "PUT", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });

    res.json({ ok: true, total: permissaoIds.length });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos" });
  }
});

// DELETE /api/roles/:id — excluir role (somente super admin; rejeita se tem usuários)
router.delete("/:id", requirePermissao("roles:manage"), requirePermissao("admin-escolas:manage"), async (req: Request, res: Response) => {
  try {
    const usuariosVinculados = await db
      .select({ id: usuariosRolesTable.usuarioId })
      .from(usuariosRolesTable)
      .where(eq(usuariosRolesTable.roleId, String(req.params.id)))
      .limit(1);

    if (usuariosVinculados.length > 0) {
      return res.status(409).json({ error: "Não é possível excluir: role possui usuários vinculados" });
    }

    const [role] = await db.delete(rolesTable).where(eq(rolesTable.id, String(req.params.id))).returning();
    if (!role) return res.status(404).json({ error: "Role não encontrado" });

    await registrarAuditoria({
      tabela: "roles", operacao: "DELETE", registroId: role.id,
      usuarioId: req.usuarioId, ipOrigem: req.ip,
      endpoint: "DELETE /api/roles/:id", metodoHttp: "DELETE", statusHttp: 200,
      duracaoMs: req.startTime ? Date.now() - req.startTime : undefined,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao excluir role" });
  }
});

export default router;
