import { Router, Request, Response } from "express";
import {
  db, estudantesTable, turmasTable, cursosTable, turnosTable,
  usuariosTable, usuariosRolesTable, rolesTable,
  isNull, sql, and, eq, inArray,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { buscarPermissoes } from "../lib/permissions.js";

// Papel (rolesTable.nome) → campo de porPapel
const CAMPO_POR_PAPEL = {
  professor: "professores",
  supervisao_pedagogica: "supervisores",
  coordenador: "coordenadores",
  equipe_gestora: "equipeGestora",
  secretaria: "secretaria",
  administracao: "administrativo",
} as const;

const router = Router();
router.use(requireAuth);

// GET /api/stats — estatísticas gerais do sistema
router.get("/", async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) {
      const perms = await buscarPermissoes(req.usuarioId!, req.escolaId);
      if (!perms.includes("admin-escolas:manage")) return res.json({});
    }
    const [[estudantes], [turmas], [cursos], [turnos], papeis] = await Promise.all([
      db.select({ total: sql<number>`count(*)::int`, comFoto: sql<number>`count(*) filter (where ${estudantesTable.fotoId} is not null or ${estudantesTable.fotoStorageKey} is not null)::int` })
        .from(estudantesTable)
        .innerJoin(turmasTable, eq(turmasTable.id, estudantesTable.turmaId))
        .where(and(isNull(estudantesTable.deletadoEm), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined)),
      db.select({ total: sql<number>`count(*)::int` }).from(turmasTable).where(req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined),
      db.select({ total: sql<number>`count(*)::int` }).from(cursosTable),
      db.select({ total: sql<number>`count(*)::int` }).from(turnosTable).where(req.escolaId ? eq(turnosTable.escolaId, req.escolaId) : undefined),
      db.select({ papel: rolesTable.nome, total: sql<number>`count(distinct ${usuariosTable.id})::int` })
        .from(usuariosRolesTable)
        .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
        .innerJoin(usuariosTable, eq(usuariosTable.id, usuariosRolesTable.usuarioId))
        .where(and(
          inArray(rolesTable.nome, Object.keys(CAMPO_POR_PAPEL)),
          isNull(usuariosTable.deletadoEm),
          req.escolaId ? eq(usuariosTable.escolaId, req.escolaId) : undefined,
        ))
        .groupBy(rolesTable.nome),
    ]);

    const porPapel = {
      professores: 0, supervisores: 0, coordenadores: 0,
      equipeGestora: 0, secretaria: 0, administrativo: 0,
    };
    for (const { papel, total } of papeis) {
      const campo = CAMPO_POR_PAPEL[papel as keyof typeof CAMPO_POR_PAPEL];
      if (campo) porPapel[campo] = Number(total ?? 0);
    }

    const totalEstudantes = Number(estudantes?.total ?? 0);
    const comFoto = Number(estudantes?.comFoto ?? 0);

    res.json({
      totalEstudantes,
      totalTurmas: Number(turmas?.total ?? 0),
      totalCursos: Number(cursos?.total ?? 0),
      totalTurnos: Number(turnos?.total ?? 0),
      comFoto,
      semFoto: totalEstudantes - comFoto,
      porPapel,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar estatísticas" });
  }
});

export default router;
