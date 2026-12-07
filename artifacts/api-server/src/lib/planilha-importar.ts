// artifacts/api-server/src/lib/planilha-importar.ts
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  db,
  cursosTable,
  turmasTable,
  turmaTurnosTable,
  turnosTable,
  disciplinasTable,
  disciplinaOfertasTable,
  usuariosTable,
  rolesTable,
  usuariosRolesTable,
  usuarioDisciplinasTable,
  eq,
  and,
  isNull,
} from "@workspace/db";
import type {
  CursoExtraido,
  TurmaExtraida,
  DisciplinaExtraida,
  ProfessorExtraido,
} from "./planilha-parser.js";
import { criptografarEmail } from "./crypto.js";

export interface EntityResult {
  novos: number;
  existentes: number;
  sem_email?: number;
  erros: string[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function hashEmail(email: string): string {
  return crypto.createHash("sha256").update(email.toLowerCase()).digest("hex");
}

function generateCodigoAcesso(): string {
  return crypto.randomBytes(6).toString("base64url").substring(0, 8).toUpperCase();
}

// ── Cursos ────────────────────────────────────────────────────────────────────

export async function importarCursos(
  cursos: CursoExtraido[],
  dry: boolean,
  escolaId?: string | null,
): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };
  for (const c of cursos) {
    try {
      const existing = await db
        .select({ id: cursosTable.id })
        .from(cursosTable)
        .where(and(eq(cursosTable.sigla, c.sigla), escolaId ? eq(cursosTable.escolaId, escolaId) : undefined))
        .limit(1);
      if (existing.length > 0) {
        result.existentes++;
        continue;
      }
      if (!dry) {
        await db
          .insert(cursosTable)
          .values({ sigla: c.sigla, nome: c.sigla, ativo: true, escolaId: escolaId ?? undefined })
          .onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Curso ${c.sigla}: ${String(err)}`);
    }
  }
  return result;
}

// ── Turmas ────────────────────────────────────────────────────────────────────

export async function importarTurmas(
  turmas: TurmaExtraida[],
  dry: boolean,
  escolaId?: string | null,
): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };

  const turnosRows = await db
    .select({ id: turnosTable.id, nome: turnosTable.nome })
    .from(turnosTable)
    .where(escolaId ? eq(turnosTable.escolaId, escolaId) : undefined);
  const turnoMap = new Map(turnosRows.map((t: { nome: string; id: string }) => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db
    .select({ id: cursosTable.id, sigla: cursosTable.sigla })
    .from(cursosTable)
    .where(escolaId ? eq(cursosTable.escolaId, escolaId) : undefined);
  const cursoMap = new Map(cursosRows.map((c: { sigla: string; id: string }) => [c.sigla.toUpperCase(), c.id]));

  for (const t of turmas) {
    const cursoId = cursoMap.get(t.cursoSigla.toUpperCase());
    if (!cursoId) {
      result.erros.push(`Turma ${t.sigla}: curso '${t.cursoSigla}' não encontrado`);
      continue;
    }
    const turnoId = turnoMap.get(t.turnoNome.toLowerCase());
    if (!turnoId) {
      result.erros.push(`Turma ${t.sigla}: turno '${t.turnoNome}' não encontrado`);
      continue;
    }

    try {
      const existing = await db
        .select({ id: turmasTable.id })
        .from(turmasTable)
        .where(
          and(
            eq(turmasTable.sigla, t.sigla),
            eq(turmasTable.cursoId, cursoId),
            isNull(turmasTable.deletadoEm),
            escolaId ? eq(turmasTable.escolaId, escolaId) : undefined,
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        result.existentes++;
        if (!dry) {
          await db
            .insert(turmaTurnosTable)
            .values({ turmaId: existing[0].id, turnoId })
            .onConflictDoNothing();
        }
        continue;
      }

      if (!dry) {
        const [nova] = await db
          .insert(turmasTable)
          .values({
            sigla: t.sigla,
            descricao: t.sigla,
            cursoId,
            escolaId: escolaId ?? undefined,
            modulo: "I",
            ano: t.ano ?? new Date().getFullYear(),
            semestre: (t.semestre ?? 1) as 1 | 2,
            ativo: true,
          })
          .returning({ id: turmasTable.id });
        await db
          .insert(turmaTurnosTable)
          .values({ turmaId: nova.id, turnoId })
          .onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Turma ${t.sigla}: ${String(err)}`);
    }
  }
  return result;
}

// ── Disciplinas ───────────────────────────────────────────────────────────────

export async function importarDisciplinas(
  disciplinas: DisciplinaExtraida[],
  dry: boolean,
  escolaId?: string | null,
): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };

  const turnosRows = await db
    .select({ id: turnosTable.id, nome: turnosTable.nome })
    .from(turnosTable)
    .where(escolaId ? eq(turnosTable.escolaId, escolaId) : undefined);
  const turnoMap = new Map(turnosRows.map((t: { nome: string; id: string }) => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db
    .select({ id: cursosTable.id, sigla: cursosTable.sigla })
    .from(cursosTable)
    .where(escolaId ? eq(cursosTable.escolaId, escolaId) : undefined);
  const cursoMap = new Map(cursosRows.map((c: { sigla: string; id: string }) => [c.sigla.toUpperCase(), c.id]));

  for (const d of disciplinas) {
    const cursoId = cursoMap.get(d.cursoSigla.toUpperCase());
    if (!cursoId) {
      result.erros.push(`Disciplina '${d.nome}': curso '${d.cursoSigla}' não encontrado`);
      continue;
    }
    const turnoId = turnoMap.get(d.turnoNome.toLowerCase());
    if (!turnoId) {
      result.erros.push(`Disciplina '${d.nome}': turno '${d.turnoNome}' não encontrado`);
      continue;
    }

    try {
      let disciplinaId: string;
      const existingDisc = await db
        .select({ id: disciplinasTable.id })
        .from(disciplinasTable)
        .where(eq(disciplinasTable.nome, d.nome))
        .limit(1);

      if (existingDisc.length > 0) {
        disciplinaId = existingDisc[0].id;
      } else {
        if (dry) {
          result.novos++;
          continue;
        }
        const sigla = d.nome.substring(0, 20);
        const [ins] = await db
          .insert(disciplinasTable)
          .values({
            nome: d.nome,
            sigla,
            codigoModulacao: d.nome.substring(0, 50),
          })
          .onConflictDoNothing()
          .returning({ id: disciplinasTable.id });
        if (!ins) {
          result.existentes++;
          continue;
        }
        disciplinaId = ins.id;
      }

      const existingOferta = await db
        .select({ id: disciplinaOfertasTable.id })
        .from(disciplinaOfertasTable)
        .where(
          and(
            eq(disciplinaOfertasTable.disciplinaId, disciplinaId),
            eq(disciplinaOfertasTable.cursoId, cursoId),
            eq(disciplinaOfertasTable.turnoId, turnoId),
          ),
        )
        .limit(1);

      if (existingOferta.length > 0) {
        result.existentes++;
        continue;
      }
      if (!dry) {
        await db
          .insert(disciplinaOfertasTable)
          .values({ disciplinaId, cursoId, turnoId, escolaId: escolaId ?? undefined })
          .onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Disciplina '${d.nome}': ${String(err)}`);
    }
  }
  return result;
}

// ── Professores ───────────────────────────────────────────────────────────────

export async function importarProfessores(
  professores: ProfessorExtraido[],
  semEmail: number,
  dry: boolean,
  escolaId?: string | null,
): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, sem_email: semEmail, erros: [] };

  const turnosRows = await db
    .select({ id: turnosTable.id, nome: turnosTable.nome })
    .from(turnosTable)
    .where(escolaId ? eq(turnosTable.escolaId, escolaId) : undefined);
  const turnoMap = new Map(turnosRows.map((t: { nome: string; id: string }) => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db
    .select({ id: cursosTable.id, sigla: cursosTable.sigla })
    .from(cursosTable)
    .where(escolaId ? eq(cursosTable.escolaId, escolaId) : undefined);
  const cursoMap = new Map(cursosRows.map((c: { sigla: string; id: string }) => [c.sigla.toUpperCase(), c.id]));

  const [profRole] = await db
    .select({ id: rolesTable.id })
    .from(rolesTable)
    .where(eq(rolesTable.nome, "professor"))
    .limit(1);
  if (!profRole) {
    result.erros.push("Role 'professor' não encontrada. Execute o seed-admin.");
    return result;
  }

  for (const p of professores) {
    if (!p.email.includes("@")) {
      result.erros.push(`Email inválido: '${p.email}'`);
      continue;
    }

    try {
      const emailHashVal = hashEmail(p.email);

      const existing = await db
        .select({ id: usuariosTable.id })
        .from(usuariosTable)
        .where(eq(usuariosTable.emailHash, emailHashVal))
        .limit(1);

      let usuarioId: string;
      if (existing.length > 0) {
        usuarioId = existing[0].id;
        result.existentes++;
      } else {
        if (dry) {
          result.novos++;
          continue;
        }
        const tempSenha = crypto.randomBytes(16).toString("hex");
        const senhaHash = await bcrypt.hash(tempSenha, 10);
        const codigoAcesso = generateCodigoAcesso();
        const emailEncrypted = criptografarEmail(p.email);

        const [novo] = await db
          .insert(usuariosTable)
          .values({
            nome: p.nome,
            emailEncrypted,
            emailHash: emailHashVal,
            senhaHash,
            codigoAcesso,
            primeiroAcesso: true,
          })
          .returning({ id: usuariosTable.id });
        usuarioId = novo.id;
        result.novos++;
      }

      if (!dry) {
        await db
          .insert(usuariosRolesTable)
          .values({ usuarioId, roleId: profRole.id })
          .onConflictDoNothing();
      }

      for (const disc of p.disciplinas) {
        const cursoId = cursoMap.get(disc.cursoSigla.toUpperCase());
        const turnoId = turnoMap.get(disc.turnoNome.toLowerCase());
        if (!cursoId || !turnoId) continue;

        const oferta = await db
          .select({ id: disciplinaOfertasTable.id })
          .from(disciplinaOfertasTable)
          .innerJoin(
            disciplinasTable,
            eq(disciplinasTable.id, disciplinaOfertasTable.disciplinaId),
          )
          .where(
            and(
              eq(disciplinasTable.nome, disc.disciplinaNome),
              eq(disciplinaOfertasTable.cursoId, cursoId),
              eq(disciplinaOfertasTable.turnoId, turnoId),
            ),
          )
          .limit(1);

        if (oferta.length === 0) continue;

        if (!dry) {
          await db
            .insert(usuarioDisciplinasTable)
            .values({ usuarioId, disciplinaOfertaId: oferta[0].id })
            .onConflictDoNothing();
        }
      }
    } catch (err) {
      result.erros.push(`Professor '${p.email}': ${String(err)}`);
    }
  }
  return result;
}
