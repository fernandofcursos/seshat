import { Router, Request, Response } from "express";
import { db, estudantesTable, turmasTable, cursosTable, turnosTable, isNull, sql, and, eq } from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { buscarPermissoes } from "../lib/permissions.js";

const router = Router();
router.use(requireAuth);

// GET /api/stats — estatísticas gerais do sistema
router.get("/", async (req: Request, res: Response) => {
  try {
    if (!req.escolaId) {
      const perms = await buscarPermissoes(req.usuarioId!);
      if (!perms.includes("admin-escolas:manage")) return res.json({});
    }
    const [[estudantes], [turmas], [cursos], [turnos]] = await Promise.all([
      db.select({ total: sql<number>`count(*)::int`, comFoto: sql<number>`count(*) filter (where ${estudantesTable.fotoId} is not null or ${estudantesTable.fotoStorageKey} is not null)::int` })
        .from(estudantesTable)
        .innerJoin(turmasTable, eq(turmasTable.id, estudantesTable.turmaId))
        .where(and(isNull(estudantesTable.deletadoEm), req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined)),
      db.select({ total: sql<number>`count(*)::int` }).from(turmasTable).where(req.escolaId ? eq(turmasTable.escolaId, req.escolaId) : undefined),
      db.select({ total: sql<number>`count(*)::int` }).from(cursosTable),
      db.select({ total: sql<number>`count(*)::int` }).from(turnosTable),
    ]);

    const totalEstudantes = Number(estudantes?.total ?? 0);
    const comFoto = Number(estudantes?.comFoto ?? 0);

    res.json({
      totalEstudantes,
      totalTurmas: Number(turmas?.total ?? 0),
      totalCursos: Number(cursos?.total ?? 0),
      totalTurnos: Number(turnos?.total ?? 0),
      comFoto,
      semFoto: totalEstudantes - comFoto,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao buscar estatísticas" });
  }
});

export default router;
