import { Request, Response, NextFunction } from "express";
import {
  db, usuariosRolesTable, rolesPermissoesTable, rolesPermissoesEscolaTable, permissoesTable, rolesTable,
  eq, and,
} from "@workspace/db";

const TTL_MS = 60_000; // 60 segundos

// ── Cache de permissões (recurso:acao) ────────────────────────────────────────
type PermEntry = { permissoes: string[]; expiraEm: number };
const permCache = new Map<string, PermEntry>();

type LinhaBase = { roleId: string; recurso: string; acao: string };
type LinhaAjuste = LinhaBase & { efeito: string };
const chave = (r: { recurso: string; acao: string }) => `${r.recurso}:${r.acao}`;

/**
 * Regra única de combinação, por role: efetivas = (base ∪ conceder da escola) − revogar da escola.
 * Usada por `permissoesEfetivas` (usuário) e `permissoesPorRole` (tela de roles).
 */
export function combinarPermissoesPorRole(
  baseRows: LinhaBase[],
  ajusteRows: LinhaAjuste[],
): Map<string, { base: string[]; efetivas: string[] }> {
  const base = new Map<string, Set<string>>();
  const efetivas = new Map<string, Set<string>>();
  const de = (m: Map<string, Set<string>>, roleId: string) => {
    let set = m.get(roleId);
    if (!set) { set = new Set(); m.set(roleId, set); }
    return set;
  };
  for (const r of baseRows) { de(base, r.roleId).add(chave(r)); de(efetivas, r.roleId).add(chave(r)); }
  for (const r of ajusteRows) if (r.efeito === "conceder") de(efetivas, r.roleId).add(chave(r));
  for (const r of ajusteRows) if (r.efeito === "revogar") de(efetivas, r.roleId).delete(chave(r));

  const resultado = new Map<string, { base: string[]; efetivas: string[] }>();
  for (const roleId of new Set([...base.keys(), ...efetivas.keys()])) {
    resultado.set(roleId, { base: [...(base.get(roleId) ?? [])], efetivas: [...(efetivas.get(roleId) ?? [])] });
  }
  return resultado;
}

/**
 * Permissões efetivas do usuário na escola: por role, (base ∪ conceder) − revogar da escola;
 * depois a união entre as roles. Sem `escolaId` só vale a base global.
 */
export async function permissoesEfetivas(usuarioId: string, escolaId: string | undefined): Promise<string[]> {
  const baseRows = await db
    .select({ roleId: usuariosRolesTable.roleId, recurso: permissoesTable.recurso, acao: permissoesTable.acao })
    .from(usuariosRolesTable)
    .innerJoin(rolesPermissoesTable, eq(rolesPermissoesTable.roleId, usuariosRolesTable.roleId))
    .innerJoin(permissoesTable, eq(permissoesTable.id, rolesPermissoesTable.permissaoId))
    .where(eq(usuariosRolesTable.usuarioId, usuarioId));

  if (!escolaId) return [...new Set(baseRows.map(chave))];

  const ajusteRows = await db
    .select({
      roleId: rolesPermissoesEscolaTable.roleId,
      recurso: permissoesTable.recurso,
      acao: permissoesTable.acao,
      efeito: rolesPermissoesEscolaTable.efeito,
    })
    .from(usuariosRolesTable)
    .innerJoin(rolesPermissoesEscolaTable, eq(rolesPermissoesEscolaTable.roleId, usuariosRolesTable.roleId))
    .innerJoin(permissoesTable, eq(permissoesTable.id, rolesPermissoesEscolaTable.permissaoId))
    .where(and(eq(usuariosRolesTable.usuarioId, usuarioId), eq(rolesPermissoesEscolaTable.escolaId, escolaId)));

  const uniao = new Set<string>();
  for (const { efetivas } of combinarPermissoesPorRole(baseRows, ajusteRows).values()) for (const p of efetivas) uniao.add(p);
  return [...uniao];
}

/**
 * Permissões por role (base global e efetivas na escola), em 2 consultas no total.
 * `roleId` restringe a uma role; sem ele devolve todas (listagem de roles, sem N+1).
 * Sem `escolaId` as efetivas são a própria base. Roles sem permissões ficam fora do mapa.
 */
export async function permissoesPorRole(
  escolaId: string | undefined,
  roleId?: string,
): Promise<Map<string, { base: string[]; efetivas: string[] }>> {
  const baseRows = await db
    .select({ roleId: rolesPermissoesTable.roleId, recurso: permissoesTable.recurso, acao: permissoesTable.acao })
    .from(rolesPermissoesTable)
    .innerJoin(permissoesTable, eq(rolesPermissoesTable.permissaoId, permissoesTable.id))
    .where(roleId ? eq(rolesPermissoesTable.roleId, roleId) : undefined);

  let ajusteRows: LinhaAjuste[] = [];
  if (escolaId) {
    ajusteRows = await db
      .select({
        roleId: rolesPermissoesEscolaTable.roleId,
        recurso: permissoesTable.recurso,
        acao: permissoesTable.acao,
        efeito: rolesPermissoesEscolaTable.efeito,
      })
      .from(rolesPermissoesEscolaTable)
      .innerJoin(permissoesTable, eq(rolesPermissoesEscolaTable.permissaoId, permissoesTable.id))
      .where(and(eq(rolesPermissoesEscolaTable.escolaId, escolaId), roleId ? eq(rolesPermissoesEscolaTable.roleId, roleId) : undefined));
  }
  return combinarPermissoesPorRole(baseRows, ajusteRows);
}

export async function buscarPermissoes(usuarioId: string, escolaId: string | undefined): Promise<string[]> {
  const chave = `${usuarioId}:${escolaId ?? "-"}`;
  const cached = permCache.get(chave);
  if (cached && Date.now() < cached.expiraEm) return cached.permissoes;

  const permissoes = await permissoesEfetivas(usuarioId, escolaId);
  permCache.set(chave, { permissoes, expiraEm: Date.now() + TTL_MS });
  return permissoes;
}

// ── Cache de roles (nomes) ────────────────────────────────────────────────────
type RoleEntry = { roles: string[]; expiraEm: number };
const roleCache = new Map<string, RoleEntry>();

export async function buscarRoles(usuarioId: string): Promise<string[]> {
  const cached = roleCache.get(usuarioId);
  if (cached && Date.now() < cached.expiraEm) return cached.roles;

  const rows = await db
    .select({ nome: rolesTable.nome })
    .from(usuariosRolesTable)
    .innerJoin(rolesTable, eq(rolesTable.id, usuariosRolesTable.roleId))
    .where(eq(usuariosRolesTable.usuarioId, usuarioId));

  const roles = rows.map(r => r.nome.trim());
  roleCache.set(usuarioId, { roles, expiraEm: Date.now() + TTL_MS });
  return roles;
}

// ── Invalidação ───────────────────────────────────────────────────────────────

export function invalidarCachePermissoes(usuarioId: string): void {
  for (const chave of [...permCache.keys()]) {
    if (chave.startsWith(`${usuarioId}:`)) permCache.delete(chave);
  }
  roleCache.delete(usuarioId);
}

export function limparCachePermissoes(): void {
  permCache.clear();
  roleCache.clear();
}

// ── Middleware requirePermissao ───────────────────────────────────────────────

export function requirePermissao(permissao: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.usuarioId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    try {
      const permissoes = await buscarPermissoes(req.usuarioId, req.escolaId);
      if (!permissoes.includes(permissao)) {
        res.status(403).json({ error: "Permissão negada" });
        return;
      }
      next();
    } catch {
      res.status(500).json({ error: "Erro ao verificar permissões" });
    }
  };
}

/** Permite a rota para quem tem QUALQUER uma das permissões informadas. */
export function requireQualquerPermissao(...permissoes: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.usuarioId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    try {
      const doUsuario = await buscarPermissoes(req.usuarioId, req.escolaId);
      if (!permissoes.some((p) => doUsuario.includes(p))) {
        res.status(403).json({ error: "Permissão negada" });
        return;
      }
      next();
    } catch {
      res.status(500).json({ error: "Erro ao verificar permissões" });
    }
  };
}

/**
 * Permite a rota para quem tem `permissao` OU para quem acessa o próprio cadastro (`:id` === usuário logado).
 * Quem passa só pelo "próprio" fica marcado em `res.locals.acessoProprio` e a rota deve limitar o que
 * pode ser lido/alterado. Quem tem a permissão segue o fluxo normal (sem a marca), mesmo no próprio id.
 */
export function permitirManageOuProprio(permissao: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.usuarioId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    try {
      const permissoes = await buscarPermissoes(req.usuarioId, req.escolaId);
      if (permissoes.includes(permissao)) {
        next();
        return;
      }
      if (String(req.params.id) === req.usuarioId) {
        res.locals.acessoProprio = true;
        next();
        return;
      }
      res.status(403).json({ error: "Permissão negada" });
    } catch {
      res.status(500).json({ error: "Erro ao verificar permissões" });
    }
  };
}
