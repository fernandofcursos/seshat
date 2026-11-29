// Repositório Drizzle do envio de credenciais iniciais.
// Fila = usuários da escola com primeiro_acesso = true, não excluídos e com e-mail real.
// O e-mail é cifrado no banco, então a exclusão dos fictícios e a paginação são feitas em memória
// sobre o conjunto de pendentes da escola (cargas de centenas a poucos milhares de pessoas).
import {
  db, usuariosTable, usuariosRolesTable, rolesTable, enviosCredenciaisIniciaisTable,
  eq, and, isNull, inArray, desc,
} from "@workspace/db";
import { withTenant } from "../middleware/tenant.js";
import { descriptografarEmail } from "./crypto.js";
import { ehEmailFicticio } from "./email-ficticio.js";
import {
  mascararEmail,
  type RepositorioCredenciais, type ItemPendente, type StatusEnvio, type AlvoEnvio, type Selecao, type FiltrosListagem,
} from "./credenciais-iniciais.js";

type Pendente = ItemPendente & { email: string };

async function carregarPendentes(tx: typeof db, escolaId: string, ids?: string[]): Promise<Pendente[]> {
  if (ids && ids.length === 0) return [];
  const usuarios = await tx
    .select({
      id: usuariosTable.id, nome: usuariosTable.nome,
      codigoAcesso: usuariosTable.codigoAcesso, emailEncrypted: usuariosTable.emailEncrypted,
    })
    .from(usuariosTable)
    .where(and(
      eq(usuariosTable.escolaId, escolaId),
      isNull(usuariosTable.deletadoEm),
      eq(usuariosTable.primeiroAcesso, true),
      ids ? inArray(usuariosTable.id, ids) : undefined,
    ))
    .orderBy(usuariosTable.nome);

  const reais = usuarios
    .map((u) => ({ u, email: descriptografarEmail(u.emailEncrypted as unknown as string) }))
    .filter(({ email }) => !ehEmailFicticio(email));
  if (reais.length === 0) return [];
  const idsReais = reais.map(({ u }) => u.id);

  const [perfisRows, enviosRows] = await Promise.all([
    tx.select({ usuarioId: usuariosRolesTable.usuarioId, nome: rolesTable.nome })
      .from(usuariosRolesTable)
      .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
      .where(inArray(usuariosRolesTable.usuarioId, idsReais)),
    tx.select({
      usuarioId: enviosCredenciaisIniciaisTable.usuarioId,
      status: enviosCredenciaisIniciaisTable.status,
      criadoEm: enviosCredenciaisIniciaisTable.criadoEm,
    })
      .from(enviosCredenciaisIniciaisTable)
      .where(inArray(enviosCredenciaisIniciaisTable.usuarioId, idsReais))
      .orderBy(desc(enviosCredenciaisIniciaisTable.criadoEm)),
  ]);

  const perfis = new Map<string, string[]>();
  for (const r of perfisRows) perfis.set(r.usuarioId, [...(perfis.get(r.usuarioId) ?? []), r.nome]);
  const ultimo = new Map<string, { status: "enviado" | "falhou"; criadoEm: Date }>();
  for (const e of enviosRows) if (!ultimo.has(e.usuarioId)) ultimo.set(e.usuarioId, { status: e.status, criadoEm: e.criadoEm });

  return reais.map(({ u, email }) => {
    const e = ultimo.get(u.id);
    return {
      usuarioId: u.id, nome: u.nome, perfis: perfis.get(u.id) ?? [], email,
      emailMascarado: mascararEmail(email), codigoAcesso: u.codigoAcesso,
      status: (e?.status ?? "nunca") as StatusEnvio,
      ultimoEnvioEm: e ? e.criadoEm.toISOString() : null,
    };
  });
}

function filtrar(lista: Pendente[], f: { perfil?: string; status?: StatusEnvio; busca?: string }): Pendente[] {
  const busca = f.busca?.trim().toLowerCase();
  return lista.filter((p) =>
    (!f.perfil || p.perfis.includes(f.perfil)) &&
    (!f.status || p.status === f.status) &&
    (!busca || (p.nome ?? "").toLowerCase().includes(busca)),
  );
}

export function criarRepositorioCredenciais(): RepositorioCredenciais {
  return {
    listar: (escolaId, f: FiltrosListagem) =>
      withTenant(escolaId, async (tx) => {
        const todos = await carregarPendentes(tx, escolaId);
        const perfis = [...new Set(todos.flatMap((p) => p.perfis))].sort((a, b) => a.localeCompare(b, "pt-BR"));
        const filtrados = filtrar(todos, f);
        const inicio = (f.pagina - 1) * f.porPagina;
        const itens: ItemPendente[] = filtrados
          .slice(inicio, inicio + f.porPagina)
          .map(({ email: _email, ...item }) => item);
        return { itens, total: filtrados.length, perfis };
      }),

    buscarAlvos: (escolaId, s: Selecao, limite) =>
      withTenant(escolaId, async (tx) => {
        const todos = await carregarPendentes(tx, escolaId, s.usuarioIds);
        const filtrados = filtrar(todos, { perfil: s.perfil }).filter(
          (p) => !s.somenteNaoEnviados || p.status !== "enviado",
        );
        const alvos: AlvoEnvio[] = filtrados
          .slice(0, limite)
          .map((p) => ({ usuarioId: p.usuarioId, nome: p.nome, email: p.email, codigoAcesso: p.codigoAcesso }));
        return { alvos, total: filtrados.length };
      }),

    trocarSenhaSePendente: (escolaId, usuarioId, senhaHash) =>
      withTenant(escolaId, async (tx) => {
        // Trava a linha para ler o hash anterior e trocá-lo de forma atômica.
        const [atual] = await tx
          .select({ senhaHash: usuariosTable.senhaHash })
          .from(usuariosTable)
          .where(and(
            eq(usuariosTable.id, usuarioId),
            eq(usuariosTable.escolaId, escolaId),
            eq(usuariosTable.primeiroAcesso, true),
            isNull(usuariosTable.deletadoEm),
          ))
          .for("update");
        if (!atual) return null;
        await tx
          .update(usuariosTable)
          .set({
            senhaHash, primeiroAcesso: true, tentativasLoginFalhas: 0,
            bloqueadoAte: null, atualizadoEm: new Date(),
          })
          .where(eq(usuariosTable.id, usuarioId));
        return atual.senhaHash as string;
      }),

    restaurarSenha: (escolaId, usuarioId, hashAtual, hashAnterior) =>
      withTenant(escolaId, async (tx) => {
        await tx
          .update(usuariosTable)
          .set({ senhaHash: hashAnterior, atualizadoEm: new Date() })
          .where(and(
            eq(usuariosTable.id, usuarioId),
            eq(usuariosTable.escolaId, escolaId),
            eq(usuariosTable.senhaHash, hashAtual),
          ));
      }),

    registrarEnvio: (escolaId, usuarioId, adminId, status, erroCodigo) =>
      withTenant(escolaId, async (tx) => {
        await tx.insert(enviosCredenciaisIniciaisTable).values({
          escolaId, usuarioId, enviadoPor: adminId, status, erroCodigo: erroCodigo ?? null,
        });
      }),
  };
}
