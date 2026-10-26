import { Router } from "express";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { db, escolasTable, usuariosTable, rolesTable, usuariosRolesTable, eq, and, sql } from "@workspace/db";
import { withSuperAdmin } from "../middleware/tenant.js";

const router = Router();
router.use(requireAuth, requirePermissao("admin-escolas:manage"));

// GET /api/admin/dashboard
router.get("/", async (_req, res) => {
  try {
    const [escolas, totalUsuarios] = await Promise.all([
      withSuperAdmin((tx) =>
        tx.select({
          id: escolasTable.id,
          nome: escolasTable.nome,
          sigla: escolasTable.sigla,
          plano: escolasTable.plano,
          ativo: escolasTable.ativo,
          signingPublicKey: escolasTable.signingPublicKey,
          criadoEm: escolasTable.criadoEm,
        }).from(escolasTable).orderBy(escolasTable.nome)
      ) as Promise<{ id: string; nome: string; sigla: string; plano: string; ativo: boolean; signingPublicKey: string | null; criadoEm: Date }[]>,
      withSuperAdmin((tx) =>
        tx.select({ count: sql<number>`cast(count(*) as int)` }).from(usuariosTable)
      ) as Promise<{ count: number }[]>,
    ]);

    // Buscar quais escolas têm pelo menos um admin (role administrador_escola)
    const adminRoleRows = await withSuperAdmin((tx) =>
      tx.select({ id: rolesTable.id })
        .from(rolesTable)
        .where(eq(rolesTable.nome, "administrador_escola"))
    ) as { id: string }[];
    const adminRoleId = adminRoleRows[0]?.id;

    const escolasComAdmin = new Set<string>();
    if (adminRoleId) {
      const adminLinks = await withSuperAdmin((tx) =>
        tx.selectDistinct({ escolaId: usuariosTable.escolaId })
          .from(usuariosRolesTable)
          .innerJoin(usuariosTable, eq(usuariosTable.id, usuariosRolesTable.usuarioId))
          .where(eq(usuariosRolesTable.roleId, adminRoleId))
      ) as { escolaId: string | null }[];
      for (const { escolaId } of adminLinks) {
        if (escolaId) escolasComAdmin.add(escolaId);
      }
    }

    const escolasEnriquecidas = escolas.map((e) => ({
      ...e,
      semJwt: !e.signingPublicKey,
      semAdmin: !escolasComAdmin.has(e.id),
    }));

    const totalEscolas = escolas.length;
    const escolasAtivas = escolas.filter((e) => e.ativo).length;
    const semJwt = escolasEnriquecidas.filter((e) => e.semJwt).length;

    const porPlano: Record<string, number> = {};
    for (const e of escolas) {
      if (e.ativo) porPlano[e.plano] = (porPlano[e.plano] ?? 0) + 1;
    }

    res.json({
      kpis: {
        totalEscolas,
        escolasAtivas,
        totalUsuarios: totalUsuarios[0]?.count ?? 0,
        semJwt,
        porPlano,
      },
      escolas: escolasEnriquecidas,
    });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar dashboard" });
  }
});

export default router;
