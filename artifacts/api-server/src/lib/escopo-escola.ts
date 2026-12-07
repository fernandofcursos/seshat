import type { Request } from "express";
import { buscarPermissoes } from "./permissions.js";

/**
 * Token sem escola: só o super admin (`admin-escolas:manage`) enxerga registros de escola por id,
 * como nas listagens. Retorna true quando o acesso deve ser negado (a rota responde 404).
 * Com escola no token sempre retorna false: o filtro `escola_id` da própria consulta isola.
 */
export async function semEscolaSemPrivilegio(req: Request): Promise<boolean> {
  if (req.escolaId) return false;
  const perms = await buscarPermissoes(req.usuarioId!, req.escolaId);
  return !perms.includes("admin-escolas:manage");
}
