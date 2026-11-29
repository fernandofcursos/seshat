import { randomBytes } from "node:crypto";
import addressparser from "nodemailer/lib/addressparser";
import type { SendMailOptions } from "nodemailer";

export const DOMINIO_EMAIL_FICTICIO = "sem-email.invalid";

/** E-mail fictício único, usado para usuários sem e-mail real. Nunca recebe mensagens. */
export function gerarEmailFicticio(): string {
  return `pendente.${randomBytes(8).toString("hex")}@${DOMINIO_EMAIL_FICTICIO}`;
}

export function ehEmailFicticio(email: string | null | undefined): boolean {
  if (!email) return false;
  const m = email.match(/<([^<>]*)>\s*$/);
  const endereco = (m ? m[1] : email).trim().toLowerCase();
  return endereco.endsWith(`@${DOMINIO_EMAIL_FICTICIO}`);
}

/**
 * Forma de expor o e-mail de um usuário na API: o endereço fictício nunca sai —
 * vira `email: ""` com `emailPendente: true`.
 */
export function emailParaResposta(email: string | null | undefined): { email: string; emailPendente: boolean } {
  return ehEmailFicticio(email) ? { email: "", emailPendente: true } : { email: email ?? "", emailPendente: false };
}

function formatar(name: string | undefined, address: string): string {
  return name ? `"${name.replace(/(["\\])/g, "\\$1")}" <${address}>` : address;
}

/**
 * Normaliza destinatários (string com nomes/vírgulas/grupos, array, objetos `{name,address}`)
 * e remove os fictícios, preservando o nome de exibição dos reais.
 */
export function semFicticios(to: SendMailOptions["to"]): string[] {
  if (to == null) return [];
  const itens = Array.isArray(to) ? to : [to];
  const saida: string[] = [];
  const visitar = (nodes: { address?: string; name?: string; group?: any[] }[]) => {
    for (const n of nodes) {
      if (n.group) visitar(n.group);
      else if (n.address && !ehEmailFicticio(n.address)) saida.push(formatar(n.name, n.address));
    }
  };
  for (const item of itens) {
    if (typeof item === "string") visitar(addressparser(item));
    else if ((item as any)?.group) visitar((item as any).group);
    else if (item?.address) visitar(addressparser(item.address).map((a) => ({ ...a, name: a.name || item.name })));
  }
  return saida;
}
