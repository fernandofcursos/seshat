import { Router, Request, Response } from "express";
import { db, rolesTable, permissoesTable, rolesPermissoesTable, usuariosRolesTable, eq, and } from "@workspace/db";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao, buscarPermissoes } from "../lib/permissions.js";
import { registrarAuditoria } from "../lib/audit.js";

const ROLES_PRIVILEGIADOS = ["super_admin", "administrador_escola"];

// Roles que um administrador de escola não pode editar (apenas neste guard; roles são globais).
// Inclui "administrador", role de sistema com todas as permissões exceto admin-escolas:manage.
const ROLES_NAO_EDITAVEIS_POR_ADMIN_ESCOLA = [...ROLES_PRIVILEGIADOS, "administrador"];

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

    const rolesComPermissoes = await Promise.all(
      roles.map(async (role) => {
        const permissoes = await db
          .select({
            recurso:  permissoesTable.recurso,
            acao:     permissoesTable.acao,
          })
          .from(rolesPermissoesTable)
          .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
          .where(eq(rolesPermissoesTable.roleId, role.id));

        return {
          ...role,
          permissoes: permissoes.map((p) => `${p.recurso}:${p.acao}`),
        };
      })
    );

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

    const permissoes = await db
      .select({ recurso: permissoesTable.recurso, acao: permissoesTable.acao })
      .from(rolesPermissoesTable)
      .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
      .where(eq(rolesPermissoesTable.roleId, role.id));

    res.json({ ...role, permissoes: permissoes.map((p) => `${p.recurso}:${p.acao}`) });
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
 * Só contam as permissões ADICIONADAS (pedidas e ausentes no role) e as REMOVIDAS (presentes
 * no role e ausentes do pedido): ambas devem estar entre as permissões do chamador. Manter
 * uma permissão que ele não possui é permitido, pois a tela reenvia o conjunto completo.
 */
export function validarEdicaoPorAdminEscola(params: {
  role: { nome: string };
  permissoesAtuaisDaRole: string[];
  chavesPedidas: string[];
  permissoesChamador: string[];
}): { status: 403; error: string } | null {
  const { role, permissoesAtuaisDaRole, chavesPedidas, permissoesChamador } = params;

  if (ROLES_NAO_EDITAVEIS_POR_ADMIN_ESCOLA.includes(role.nome) || permissoesAtuaisDaRole.includes("admin-escolas:manage")) {
    return { status: 403, error: "Role privilegiada: somente o super admin pode alterar suas permissões" };
  }

  const adicionadas = chavesPedidas.filter((c) => !permissoesAtuaisDaRole.includes(c));
  const negada = adicionadas.find((c) => c === "admin-escolas:manage" || !permissoesChamador.includes(c));
  if (negada !== undefined) {
    return { status: 403, error: `Você não pode conceder a permissão: ${negada}` };
  }
  const removida = permissoesAtuaisDaRole.find((c) => !chavesPedidas.includes(c) && !permissoesChamador.includes(c));
  if (removida !== undefined) {
    return { status: 403, error: `Você não pode remover a permissão: ${removida}` };
  }
  return null;
}

// PUT /api/roles/:id/permissoes — substituir permissões do role
// Super admin (admin-escolas:manage): qualquer role. Demais: só roles não privilegiadas e
// apenas permissões que eles próprios possuem (ver validarEdicaoPorAdminEscola).
router.put("/:id/permissoes", requirePermissao("roles:manage"), async (req: Request, res: Response) => {
  try {
    const { permissoes: chaves } = z.object({
      permissoes: z.array(z.string()),
    }).parse(req.body);

    const roleId = String(req.params.id);
    const permissoesChamador = await buscarPermissoes(req.usuarioId!, req.escolaId);
    const ehSuperAdmin = permissoesChamador.includes("admin-escolas:manage");

    if (!ehSuperAdmin) {
      const [role] = await db.select().from(rolesTable).where(eq(rolesTable.id, roleId));
      if (!role) return res.status(404).json({ error: "Role não encontrado" });

      const atuais = await db
        .select({ recurso: permissoesTable.recurso, acao: permissoesTable.acao })
        .from(rolesPermissoesTable)
        .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
        .where(eq(rolesPermissoesTable.roleId, roleId));

      const negado = validarEdicaoPorAdminEscola({
        role,
        permissoesAtuaisDaRole: atuais.map((p) => `${p.recurso}:${p.acao}`),
        chavesPedidas: chaves,
        permissoesChamador,
      });
      if (negado) return res.status(negado.status).json({ error: negado.error });
    }

    // Resolver chaves para IDs
    const todasPermissoes = await db.select().from(permissoesTable);
    const permissaoIds = chaves
      .map((chave) => {
        const [recurso, acao] = chave.split(":");
        return todasPermissoes.find((p) => p.recurso === recurso && p.acao === acao)?.id;
      })
      .filter((id): id is string => !!id);

    await db.delete(rolesPermissoesTable).where(eq(rolesPermissoesTable.roleId, roleId));

    if (permissaoIds.length > 0) {
      await db.insert(rolesPermissoesTable).values(
        permissaoIds.map((permissaoId) => ({ roleId: roleId, permissaoId }))
      );
    }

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
