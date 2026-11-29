import { randomBytes } from "node:crypto";
import type { SendMailOptions } from "nodemailer";

export const DOMINIO_EMAIL_FICTICIO = "sem-email.invalid";

/** E-mail fictício único, usado para usuários sem e-mail real. Nunca recebe mensagens. */
export function gerarEmailFicticio(): string {
  return `pendente.${randomBytes(8).toString("hex")}@${DOMINIO_EMAIL_FICTICIO}`;
}

export function ehEmailFicticio(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${DOMINIO_EMAIL_FICTICIO}`);
}

/** Normaliza destinatários (string com vírgulas, array, objetos `{address}`) e remove os fictícios. */
export function semFicticios(to: SendMailOptions["to"]): string[] {
  if (to == null) return [];
  const itens = Array.isArray(to) ? to : [to];
  const enderecos: string[] = [];
  for (const item of itens) {
    const bruto = typeof item === "string" ? item : item?.address ?? "";
    for (const parte of bruto.split(",")) {
      const e = parte.trim();
      if (e) enderecos.push(e);
    }
  }
  return enderecos.filter((e) => !ehEmailFicticio(e));
}
