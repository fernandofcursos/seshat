// Implementação real do RepositorioImportacao: Drizzle + withTenant (RLS por escola).
import {
  sql, eq, and, isNull,
  turnosTable, cursosTable, turmasTable, turmaTurnosTable,
  estudantesTable, estudanteEmailsTable, estudanteTurmasTable,
  responsaveisTable, responsavelEstudantesTable, responsaveisEstudantesTable, usuariosTable,
} from "@workspace/db";
import { withTenant } from "../../middleware/tenant.js";
import { ErroImportacao, ErroRegistroDuplicado, type RepositorioImportacao } from "./repositorio.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

const igual = (col: unknown, valor: string) => sql`lower(${col}) = lower(${valor})`;

function violouUnicidade(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const code = e?.code ?? e?.cause?.code;
  const nome = e?.constraint ?? e?.cause?.constraint ?? "";
  return code === "23505" && (!constraint || nome.includes(constraint));
}

function operacoes(tx: Tx, escolaId: string): Omit<RepositorioImportacao, "transacao"> {
  return {
    async buscarTurno(nome) {
      const [t] = await tx.select({ id: turnosTable.id }).from(turnosTable)
        .where(and(eq(turnosTable.escolaId, escolaId), igual(turnosTable.nome, nome))).limit(1);
      return t?.id ?? null;
    },
    async criarTurno(nome) {
      const [t] = await tx.insert(turnosTable).values({ nome, escolaId }).returning({ id: turnosTable.id });
      return t.id;
    },
    async buscarCurso(sigla, nome) {
      const [c] = await tx.select({ id: cursosTable.id }).from(cursosTable)
        .where(and(isNull(cursosTable.deletadoEm), eq(cursosTable.escolaId, escolaId),
          sql`(${igual(cursosTable.sigla, sigla)} OR ${igual(cursosTable.nome, nome)})`))
        .limit(1);
      return c?.id ?? null;
    },
    async criarCurso(d) {
      try {
        // savepoint: uma violação de unicidade não aborta a transação do aluno/turma
        return await tx.transaction(async (sp: Tx) => {
          const [c] = await sp.insert(cursosTable).values({ sigla: d.sigla, nome: d.nome, escolaId }).returning({ id: cursosTable.id });
          return c.id as string;
        });
      } catch (err) {
        if (violouUnicidade(err)) throw new ErroImportacao("curso já existe nesta escola com a mesma sigla ou nome");
        throw err;
      }
    },
    async buscarTurmasPorSigla(sigla) {
      return tx.select({ id: turmasTable.id, modulo: turmasTable.modulo }).from(turmasTable)
        .where(and(isNull(turmasTable.deletadoEm), eq(turmasTable.escolaId, escolaId), igual(turmasTable.sigla, sigla)));
    },
    async criarTurma(d) {
      const [t] = await tx.insert(turmasTable).values({ ...d, ano: d.ano ?? null, semestre: d.semestre ?? null, escolaId }).returning({ id: turmasTable.id });
      return t.id;
    },
    async definirModuloTurma(turmaId, modulo) {
      await tx.update(turmasTable).set({ modulo, atualizadoEm: new Date() }).where(eq(turmasTable.id, turmaId));
    },
    async garantirTurmaTurno(turmaId, turnoId) {
      // turma_turnos, estudante_emails e responsaveis_estudantes: mesmo padrão das rotas atuais (sem escolaId no Drizzle)
      await tx.insert(turmaTurnosTable).values({ turmaId, turnoId }).onConflictDoNothing();
    },
    async buscarEstudantePorChave(chave) {
      const [e] = await tx.select({
        id: estudantesTable.id, nome: estudantesTable.nome, dataNascimento: estudantesTable.dataNascimento,
        sexo: estudantesTable.sexo, nomeMae: estudantesTable.nomeMae, filiacao2: estudantesTable.filiacao2,
        cpfEncrypted: estudantesTable.cpfEncrypted, cpfHash: estudantesTable.cpfHash, anee: estudantesTable.anee,
        dataMatricula: estudantesTable.dataMatricula, idBancoGeral: estudantesTable.idBancoGeral,
        telefones: estudantesTable.telefones,
      }).from(estudantesTable)
        .where(and(eq(estudantesTable.escolaId, escolaId), eq(estudantesTable.chaveImportacao, chave), isNull(estudantesTable.deletadoEm)))
        .limit(1);
      return e ?? null;
    },
    async registroEmUso(registro) {
      const [e] = await tx.select({ id: estudantesTable.id }).from(estudantesTable).where(eq(estudantesTable.registro, registro)).limit(1);
      return !!e;
    },
    async criarEstudante(d) {
      try {
        return await tx.transaction(async (sp: Tx) => {
          const [e] = await sp.insert(estudantesTable).values({ ...d, escolaId }).returning({ id: estudantesTable.id });
          return e.id as string;
        });
      } catch (err) {
        if (violouUnicidade(err, "registro")) throw new ErroRegistroDuplicado(d.registro);
        throw err;
      }
    },
    async atualizarEstudante(id, patch) {
      await tx.update(estudantesTable).set({ ...patch, atualizadoEm: new Date() }).where(eq(estudantesTable.id, id));
    },
    async garantirEstudanteTurma(estudanteId, turmaId) {
      await tx.insert(estudanteTurmasTable).values({ estudanteId, turmaId, escolaId }).onConflictDoNothing();
    },
    async listarEmailsProprios(estudanteId) {
      const rows = await tx.select({ email: estudanteEmailsTable.email }).from(estudanteEmailsTable)
        .where(and(eq(estudanteEmailsTable.estudanteId, estudanteId), eq(estudanteEmailsTable.tipo, "proprio")));
      return rows.map((r: { email: string }) => r.email);
    },
    async adicionarEmailProprio(estudanteId, email) {
      await tx.insert(estudanteEmailsTable).values({ estudanteId, email, tipo: "proprio" });
    },
    async buscarResponsavel(chaveHash) {
      const [r] = await tx.select({
        id: responsaveisTable.id, nome: responsaveisTable.nome, cpfEncrypted: responsaveisTable.cpfEncrypted,
        cpfHash: responsaveisTable.cpfHash, emailEncrypted: responsaveisTable.emailEncrypted,
        emailHash: responsaveisTable.emailHash, telefones: responsaveisTable.telefones, usuarioId: responsaveisTable.usuarioId,
      }).from(responsaveisTable)
        .where(and(eq(responsaveisTable.escolaId, escolaId), eq(responsaveisTable.chaveHash, chaveHash), isNull(responsaveisTable.deletadoEm)))
        .limit(1);
      return r ?? null;
    },
    async criarResponsavel(d) {
      const [r] = await tx.insert(responsaveisTable).values({ ...d, escolaId }).returning({ id: responsaveisTable.id });
      return r.id;
    },
    async atualizarResponsavel(id, patch) {
      await tx.update(responsaveisTable).set({ ...patch, atualizadoEm: new Date() }).where(eq(responsaveisTable.id, id));
    },
    async garantirVinculo(responsavelId, estudanteId, parentesco, legal) {
      const set: Record<string, unknown> = { atualizadoEm: new Date() };
      if (parentesco !== null) set.parentesco = parentesco;
      if (legal !== null) set.legal = legal;
      await tx.insert(responsavelEstudantesTable)
        .values({ responsavelId, estudanteId, parentesco, legal: legal ?? true, escolaId })
        .onConflictDoUpdate({ target: [responsavelEstudantesTable.responsavelId, responsavelEstudantesTable.estudanteId], set });
    },
    async estudantesDoResponsavel(responsavelId) {
      const rows = await tx.select({ id: responsavelEstudantesTable.estudanteId }).from(responsavelEstudantesTable)
        .where(eq(responsavelEstudantesTable.responsavelId, responsavelId));
      return rows.map((r: { id: string }) => r.id);
    },
    async buscarUsuarioPorEmailHash(emailHash) {
      const [u] = await tx.select({ id: usuariosTable.id }).from(usuariosTable)
        .where(and(eq(usuariosTable.emailHash, emailHash), eq(usuariosTable.escolaId, escolaId), isNull(usuariosTable.deletadoEm)))
        .limit(1);
      return u?.id ?? null;
    },
    async responsavelDoUsuario(usuarioId) {
      const [r] = await tx.select({ id: responsaveisTable.id }).from(responsaveisTable)
        .where(eq(responsaveisTable.usuarioId, usuarioId)).limit(1);
      return r?.id ?? null;
    },
    async responsaveisSemUsuarioPorEmailHash(emailHash) {
      const rows = await tx.select({ id: responsaveisTable.id }).from(responsaveisTable)
        .where(and(eq(responsaveisTable.escolaId, escolaId), eq(responsaveisTable.emailHash, emailHash),
          isNull(responsaveisTable.usuarioId), isNull(responsaveisTable.deletadoEm)));
      return rows.map((r: { id: string }) => r.id);
    },
    async garantirVinculoUsuario(usuarioId, estudanteId) {
      await tx.insert(responsaveisEstudantesTable).values({ usuarioId, estudanteId }).onConflictDoNothing();
    },
  };
}

export function criarRepositorioDrizzle(escolaId: string): RepositorioImportacao {
  const naTransacao = (tx: Tx): RepositorioImportacao => ({
    ...operacoes(tx, escolaId),
    transacao: (fn) => fn(naTransacao(tx)),
  });
  // Fora de uma transação explícita, cada operação roda em seu próprio withTenant.
  const avulso = Object.fromEntries(
    Object.keys(operacoes(null, escolaId)).map((nome) => [
      nome,
      (...args: unknown[]) => withTenant(escolaId, (tx) => (operacoes(tx, escolaId) as Record<string, (...a: unknown[]) => Promise<unknown>>)[nome](...args)),
    ]),
  ) as Omit<RepositorioImportacao, "transacao">;
  return {
    ...avulso,
    transacao: (fn) => withTenant(escolaId, (tx) => fn(naTransacao(tx))),
  };
}
