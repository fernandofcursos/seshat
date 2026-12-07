// Implementação real do RepositorioProfessores: Drizzle + withTenant (RLS por escola).
import { randomBytes, randomInt } from "crypto";
import bcrypt from "bcryptjs";
import {
  sql, eq, and, isNull, isNotNull, or,
  disciplinasTable, disciplinaOfertasTable, usuarioDisciplinasTable, horariosAulasTable,
  servidoresTable, servidorVinculosTable, servidorJornadaTable,
  usuariosTable, usuariosRolesTable, rolesTable, turmasTable, turnosTable, cursosTable, coordenadorCursosTable,
} from "@workspace/db";
import { withTenant } from "../../middleware/tenant.js";
import { descriptografarEmail } from "../crypto.js";
import {
  ErroEmailEmUso, ErroNomeDisciplinaEmUso, ErroSiglaEmUso,
  type RepositorioProfessores, type ServidorRegistro,
} from "./repositorio.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

const MAX_TENTATIVAS_CODIGO = 5;
const CHARSET_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function violacaoUnica(err: unknown): string | null {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const code = e?.code ?? e?.cause?.code;
  if (code !== "23505") return null;
  return e?.constraint ?? e?.cause?.constraint ?? "";
}

function codigoAcesso(): string {
  let r = "";
  for (let i = 0; i < 8; i++) r += CHARSET_CODIGO[randomInt(CHARSET_CODIGO.length)];
  return r;
}

// "08:00" → "08:00:00"
const hora = (h: string | null) => (h === null ? null : h.length === 5 ? `${h}:00` : h);

const colunasServidor = {
  id: servidoresTable.id, chaveHash: servidoresTable.chaveHash, nomeHash: servidoresTable.nomeHash,
  nome: servidoresTable.nome, emailEncrypted: servidoresTable.emailEncrypted, emailHash: servidoresTable.emailHash,
  usuarioId: servidoresTable.usuarioId, perfis: servidoresTable.perfis, funcoes: servidoresTable.funcoes,
  abas: servidoresTable.abas, cargasTexto: servidoresTable.cargasTexto, cargaHoraria: servidoresTable.cargaHoraria,
};

function operacoes(tx: Tx, escolaId: string): Omit<RepositorioProfessores, "transacao"> {
  const doTenantOuSemEscola = (col: unknown) => or(eq(col as never, escolaId), isNull(col as never));
  return {
    async listarDisciplinas() {
      return tx.select({ id: disciplinasTable.id, nome: disciplinasTable.nome, sigla: disciplinasTable.sigla })
        .from(disciplinasTable).where(doTenantOuSemEscola(disciplinasTable.escolaId));
    },
    async criarDisciplina(d) {
      try {
        // savepoint: a violação de unicidade não aborta a transação de fora
        return await tx.transaction(async (sp: Tx) => {
          const [row] = await sp.insert(disciplinasTable).values({ ...d, escolaId }).returning({ id: disciplinasTable.id });
          return row.id as string;
        });
      } catch (err) {
        const c = violacaoUnica(err);
        if (c !== null && c.includes("sigla")) throw new ErroSiglaEmUso(d.sigla);
        if (c !== null && c.includes("nome")) throw new ErroNomeDisciplinaEmUso(d.nome);
        throw err;
      }
    },
    async buscarServidorPorChave(chaveHash) {
      const [s] = await tx.select(colunasServidor).from(servidoresTable)
        .where(and(eq(servidoresTable.escolaId, escolaId), eq(servidoresTable.chaveHash, chaveHash), isNull(servidoresTable.deletadoEm)))
        .limit(1);
      return (s as ServidorRegistro | undefined) ?? null;
    },
    async servidoresSemEmailPorNome(nomeHash) {
      return tx.select(colunasServidor).from(servidoresTable)
        .where(and(eq(servidoresTable.escolaId, escolaId), eq(servidoresTable.nomeHash, nomeHash),
          isNull(servidoresTable.emailHash), isNull(servidoresTable.deletadoEm)));
    },
    async servidoresComEmailPorNome(nomeHash) {
      return tx.select(colunasServidor).from(servidoresTable)
        .where(and(eq(servidoresTable.escolaId, escolaId), eq(servidoresTable.nomeHash, nomeHash),
          isNotNull(servidoresTable.emailHash), isNull(servidoresTable.deletadoEm)));
    },
    async criarServidor(d) {
      const [s] = await tx.insert(servidoresTable).values({ ...d, escolaId }).returning({ id: servidoresTable.id });
      return s.id;
    },
    async atualizarServidor(id, patch) {
      await tx.update(servidoresTable).set({ ...patch, atualizadoEm: new Date() }).where(eq(servidoresTable.id, id));
    },
    async buscarUsuarioPorEmailHash(emailHash) {
      const [u] = await tx.select({ id: usuariosTable.id }).from(usuariosTable)
        .where(and(eq(usuariosTable.emailHash, emailHash), eq(usuariosTable.escolaId, escolaId), isNull(usuariosTable.deletadoEm)))
        .limit(1);
      return u?.id ?? null;
    },
    async servidorDoUsuario(usuarioId) {
      const [s] = await tx.select({ id: servidoresTable.id }).from(servidoresTable).where(eq(servidoresTable.usuarioId, usuarioId)).limit(1);
      return s?.id ?? null;
    },
    async criarUsuario(d) {
      // Senha temporária aleatória: o acesso é pelo fluxo de primeiro acesso/recuperação.
      const senhaHash = await bcrypt.hash(randomBytes(18).toString("base64url"), 10);
      for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_CODIGO; tentativa++) {
        try {
          return await tx.transaction(async (sp: Tx) => {
            const [u] = await sp.insert(usuariosTable).values({
              escolaId, nome: d.nome, emailEncrypted: d.emailEncrypted, emailHash: d.emailHash,
              senhaHash, codigoAcesso: codigoAcesso(), primeiroAcesso: true,
            }).returning({ id: usuariosTable.id });
            return u.id as string;
          });
        } catch (err) {
          const c = violacaoUnica(err);
          if (c !== null && c.includes("email_hash")) throw new ErroEmailEmUso();
          if (c !== null && c.includes("codigo_acesso")) continue;
          throw err;
        }
      }
      throw new Error("codigo_acesso sem valor livre");
    },
    async emailDoUsuario(usuarioId) {
      const [u] = await tx.select({ emailEncrypted: usuariosTable.emailEncrypted }).from(usuariosTable)
        .where(and(eq(usuariosTable.id, usuarioId), eq(usuariosTable.escolaId, escolaId)))
        .limit(1);
      return u?.emailEncrypted ? descriptografarEmail(u.emailEncrypted) : null;
    },
    async atualizarEmailUsuario(usuarioId, d) {
      try {
        // savepoint: a violação de unicidade não aborta a transação de fora
        await tx.transaction(async (sp: Tx) => {
          await sp.update(usuariosTable)
            .set({ emailEncrypted: d.emailEncrypted, emailHash: d.emailHash, atualizadoEm: new Date() })
            .where(and(eq(usuariosTable.id, usuarioId), eq(usuariosTable.escolaId, escolaId)));
        });
      } catch (err) {
        const c = violacaoUnica(err);
        if (c !== null && c.includes("email_hash")) throw new ErroEmailEmUso();
        throw err;
      }
    },
    async buscarRole(nome) {
      const [r] = await tx.select({ id: rolesTable.id }).from(rolesTable).where(eq(rolesTable.nome, nome)).limit(1);
      return r?.id ?? null;
    },
    async garantirUsuarioRole(usuarioId, roleId) {
      await tx.insert(usuariosRolesTable).values({ usuarioId, roleId, escolaId }).onConflictDoNothing();
    },
    async buscarTurmasPorSigla(sigla) {
      return tx.select({ id: turmasTable.id, cursoId: turmasTable.cursoId }).from(turmasTable)
        .where(and(isNull(turmasTable.deletadoEm), eq(turmasTable.escolaId, escolaId), sql`lower(${turmasTable.sigla}) = lower(${sigla})`));
    },
    async buscarCursoPorSigla(sigla) {
      const [c] = await tx.select({ id: cursosTable.id }).from(cursosTable)
        .where(and(isNull(cursosTable.deletadoEm), eq(cursosTable.escolaId, escolaId), sql`lower(${cursosTable.sigla}) = lower(${sigla})`))
        .limit(1);
      return (c?.id as string | undefined) ?? null;
    },
    async garantirCoordenadorCurso(usuarioId, cursoId) {
      const inseridas = await tx.insert(coordenadorCursosTable)
        .values({ usuarioId, cursoId, escolaId }).onConflictDoNothing()
        .returning({ usuarioId: coordenadorCursosTable.usuarioId });
      return inseridas.length > 0;
    },
    async listarTurnos() {
      return tx.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable).where(eq(turnosTable.escolaId, escolaId));
    },
    async garantirOferta(disciplinaId, cursoId, turnoId) {
      const inseridas = await tx.insert(disciplinaOfertasTable)
        .values({ disciplinaId, cursoId, turnoId, escolaId }).onConflictDoNothing()
        .returning({ id: disciplinaOfertasTable.id });
      if (inseridas.length) return { id: inseridas[0].id as string, criada: true };
      const [o] = await tx.select({ id: disciplinaOfertasTable.id }).from(disciplinaOfertasTable)
        .where(and(eq(disciplinaOfertasTable.disciplinaId, disciplinaId), eq(disciplinaOfertasTable.cursoId, cursoId),
          eq(disciplinaOfertasTable.turnoId, turnoId)))
        .limit(1);
      return { id: o.id as string, criada: false };
    },
    async substituirGrade(servidorId, ano, semestre, g) {
      const doSemestre = <T extends { servidorId: unknown; ano: unknown; semestre: unknown }>(t: T) =>
        and(eq(t.servidorId as never, servidorId), eq(t.ano as never, ano), eq(t.semestre as never, semestre));
      await tx.delete(servidorVinculosTable).where(doSemestre(servidorVinculosTable));
      await tx.delete(horariosAulasTable).where(doSemestre(horariosAulasTable));
      await tx.delete(servidorJornadaTable).where(doSemestre(servidorJornadaTable));
      if (g.vinculos.length) {
        await tx.insert(servidorVinculosTable).values(g.vinculos.map((v) => ({
          escolaId, servidorId, ano, semestre, turmaId: v.turmaId, disciplinaOfertaId: v.ofertaId, turmaArquivoEmails: v.turmaArquivoEmails,
        })));
      }
      if (g.aulas.length) {
        await tx.insert(horariosAulasTable).values(g.aulas.map((a) => ({
          escolaId, servidorId, ano, semestre, turmaId: a.turmaId, disciplinaOfertaId: a.ofertaId,
          diaSemana: a.diaSemana, horaInicio: hora(a.horaInicio)!, horaFim: hora(a.horaFim)!,
        })));
      }
      if (g.jornada.length) {
        await tx.insert(servidorJornadaTable).values(g.jornada.map((j) => ({
          escolaId, servidorId, ano, semestre, diaSemana: j.diaSemana, horaInicio: hora(j.horaInicio)!, horaFim: hora(j.horaFim),
          atividade: j.atividade, texto: j.texto,
        })));
      }
    },
    async garantirUsuarioDisciplina(usuarioId, ofertaId) {
      await tx.insert(usuarioDisciplinasTable).values({ usuarioId, disciplinaOfertaId: ofertaId, escolaId }).onConflictDoNothing();
    },
  };
}

export function criarRepositorioProfessoresDrizzle(escolaId: string): RepositorioProfessores {
  const naTransacao = (tx: Tx): RepositorioProfessores => ({
    ...operacoes(tx, escolaId),
    transacao: (fn) => fn(naTransacao(tx)),
  });
  // Fora de uma transação explícita, cada operação roda em seu próprio withTenant.
  const avulso = Object.fromEntries(
    Object.keys(operacoes(null, escolaId)).map((nome) => [
      nome,
      (...args: unknown[]) => withTenant(escolaId, (tx) => (operacoes(tx, escolaId) as Record<string, (...a: unknown[]) => Promise<unknown>>)[nome](...args)),
    ]),
  ) as Omit<RepositorioProfessores, "transacao">;
  return {
    ...avulso,
    transacao: (fn) => withTenant(escolaId, (tx) => fn(naTransacao(tx))),
  };
}
