// Repositório Drizzle do escopo do carômetro.
import {
  coordenadorCursosTable, servidoresTable, servidorVinculosTable, disciplinaOfertasTable,
  usuarioDisciplinasTable, turmasTable, turmaTurnosTable, eq, and, isNull,
} from "@workspace/db";
import { withTenant } from "../middleware/tenant.js";
import { buscarRoles, buscarPermissoes } from "./permissions.js";
import type { RepositorioEscopo } from "./escopo-carometro.js";

type Par = { turmaId: string; turnoId: string };

const unicos = (pares: Par[]): Par[] => {
  const vistos = new Set<string>();
  return pares.filter((p) => {
    const k = `${p.turmaId}|${p.turnoId}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};

export function criarRepositorioEscopo(): RepositorioEscopo {
  return {
    papeis: (usuarioId) => buscarRoles(usuarioId),
    permissoes: (usuarioId, escolaId) => buscarPermissoes(usuarioId, escolaId),

    cursosCoordenados: (usuarioId, escolaId) =>
      withTenant(escolaId, async (tx) => {
        const rows = await tx
          .select({ cursoId: coordenadorCursosTable.cursoId })
          .from(coordenadorCursosTable)
          .where(and(eq(coordenadorCursosTable.usuarioId, usuarioId), eq(coordenadorCursosTable.escolaId, escolaId)));
        return rows.map((r: { cursoId: string }) => r.cursoId);
      }),

    turmaTurnosDoProfessor: (usuarioId, escolaId) =>
      withTenant(escolaId, async (tx) => {
        // 1) Vínculos exatos do servidor ligado ao usuário (turma + turno da oferta).
        const servidor = await tx
          .select({ id: servidoresTable.id })
          .from(servidoresTable)
          .where(and(
            eq(servidoresTable.usuarioId, usuarioId),
            eq(servidoresTable.escolaId, escolaId),
            isNull(servidoresTable.deletadoEm),
          ));
        if (servidor.length > 0) {
          const vinculos: Par[] = await tx
            .select({ turmaId: servidorVinculosTable.turmaId, turnoId: disciplinaOfertasTable.turnoId })
            .from(servidorVinculosTable)
            .innerJoin(disciplinaOfertasTable, eq(disciplinaOfertasTable.id, servidorVinculosTable.disciplinaOfertaId))
            .where(and(
              eq(servidorVinculosTable.servidorId, servidor[0].id),
              eq(servidorVinculosTable.escolaId, escolaId),
            ));
          if (vinculos.length > 0) return unicos(vinculos);
        }

        // 2) Legado: turmas do curso de cada oferta do professor, no turno da oferta.
        const legado: Par[] = await tx
          .select({ turmaId: turmasTable.id, turnoId: turmaTurnosTable.turnoId })
          .from(usuarioDisciplinasTable)
          .innerJoin(disciplinaOfertasTable, eq(disciplinaOfertasTable.id, usuarioDisciplinasTable.disciplinaOfertaId))
          .innerJoin(turmasTable, and(
            eq(turmasTable.cursoId, disciplinaOfertasTable.cursoId),
            eq(turmasTable.escolaId, escolaId),
            isNull(turmasTable.deletadoEm),
          ))
          .innerJoin(turmaTurnosTable, and(
            eq(turmaTurnosTable.turmaId, turmasTable.id),
            eq(turmaTurnosTable.turnoId, disciplinaOfertasTable.turnoId),
          ))
          .where(eq(usuarioDisciplinasTable.usuarioId, usuarioId));
        return unicos(legado);
      }),
  };
}
