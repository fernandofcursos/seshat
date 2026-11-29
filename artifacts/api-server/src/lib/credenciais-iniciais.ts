// Envio do e-mail inicial (código de acesso + senha provisória) depois da carga de dados.
// A senha NÃO é guardada: é gerada no instante do envio, só o hash vai ao banco e ela
// existe em memória apenas até o e-mail sair (LGPD / ISO 27001).
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { enviarEmailBoasVindas } from "./mailer.js";
import { ehEmailFicticio } from "./email-ficticio.js";

export const LIMITE_ENVIO = 500;
const PAUSA_MS = 200;

export type StatusEnvio = "nunca" | "enviado" | "falhou";

export type ItemPendente = {
  usuarioId: string;
  nome: string | null;
  perfis: string[];
  emailMascarado: string;
  codigoAcesso: string;
  status: StatusEnvio;
  ultimoEnvioEm: string | null;
};

export type FiltrosListagem = {
  perfil?: string;
  status?: StatusEnvio;
  busca?: string;
  pagina: number;
  porPagina: number;
};

export type Selecao = { usuarioIds?: string[]; perfil?: string; somenteNaoEnviados?: boolean };

export type AlvoEnvio = { usuarioId: string; nome: string | null; email: string; codigoAcesso: string };

export type ResultadoEnvio = {
  enviados: number;
  ignorados: number;
  restantes: number;
  falhas: { usuarioId: string; motivo: "email_invalido" | "envio_falhou" }[];
};

export interface RepositorioCredenciais {
  listar(escolaId: string, f: FiltrosListagem): Promise<{ itens: ItemPendente[]; total: number; perfis: string[] }>;
  buscarAlvos(escolaId: string, s: Selecao, limite: number): Promise<{ alvos: AlvoEnvio[]; total: number }>;
  /** Troca o hash só de quem ainda está no primeiro acesso. Devolve o hash anterior, ou null se não for pendente. */
  trocarSenhaSePendente(escolaId: string, usuarioId: string, senhaHash: string): Promise<string | null>;
  /** Desfaz a troca (só se o hash atual ainda for `hashAtual`, para não pisar numa senha escolhida nesse meio-tempo). */
  restaurarSenha(escolaId: string, usuarioId: string, hashAtual: string, hashAnterior: string): Promise<void>;
  registrarEnvio(
    escolaId: string, usuarioId: string, adminId: string,
    status: "enviado" | "falhou", erroCodigo?: string,
  ): Promise<void>;
}

export function mascararEmail(email: string): string {
  const [local, dominio] = email.split("@");
  if (!local || !dominio) return "***";
  return `${local[0]}***@${dominio}`;
}

export function gerarSenhaProvisoria(): string {
  return randomBytes(8).toString("base64url").slice(0, 10);
}

type Deps = {
  enviarEmail?: (para: string, codigoAcesso: string, senha: string, nome?: string | null) => Promise<{ capturado?: boolean } | void>;
  esperar?: (ms: number) => Promise<void>;
  gerarSenha?: () => string;
};

export async function enviarCredenciais(
  repo: RepositorioCredenciais,
  p: { escolaId: string; adminId: string; selecao: Selecao },
  deps: Deps = {},
): Promise<ResultadoEnvio> {
  const enviarEmail = deps.enviarEmail ?? enviarEmailBoasVindas;
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const gerarSenha = deps.gerarSenha ?? gerarSenhaProvisoria;

  const { alvos, total } = await repo.buscarAlvos(p.escolaId, p.selecao, LIMITE_ENVIO);
  const resultado: ResultadoEnvio = { enviados: 0, ignorados: 0, restantes: Math.max(0, total - alvos.length), falhas: [] };

  for (let i = 0; i < alvos.length; i++) {
    const a = alvos[i];
    if (i > 0) await esperar(PAUSA_MS);

    // Sem e-mail utilizável: não troca a senha (ninguém a receberia).
    if (!a.email || ehEmailFicticio(a.email)) {
      resultado.falhas.push({ usuarioId: a.usuarioId, motivo: "email_invalido" });
      await repo.registrarEnvio(p.escolaId, a.usuarioId, p.adminId, "falhou", "email_invalido");
      continue;
    }

    const senha = gerarSenha();
    const hash = await bcrypt.hash(senha, 12);
    // Só troca se ainda for primeiro acesso: nunca sobrescreve a senha que a pessoa escolheu.
    const hashAnterior = await repo.trocarSenhaSePendente(p.escolaId, a.usuarioId, hash);
    if (hashAnterior === null) {
      resultado.ignorados++;
      continue;
    }

    try {
      const info = await enviarEmail(a.email, a.codigoAcesso, senha, a.nome);
      // Capturado localmente = não saiu de verdade: tratar como falha, nunca como "enviado".
      if (info && info.capturado) throw new Error("capturado");
      resultado.enviados++;
      await repo.registrarEnvio(p.escolaId, a.usuarioId, p.adminId, "enviado", undefined);
    } catch {
      // Ninguém recebeu a senha nova: devolve a anterior (que pode ter sido entregue por outro caminho).
      // Restauro é best-effort: se falhar, a pessoa segue pendente e pode receber novo envio.
      await repo.restaurarSenha(p.escolaId, a.usuarioId, hash, hashAnterior).catch(() => {});
      // Código fixo: a mensagem do provedor pode conter o e-mail do destinatário.
      resultado.falhas.push({ usuarioId: a.usuarioId, motivo: "envio_falhou" });
      await repo.registrarEnvio(p.escolaId, a.usuarioId, p.adminId, "falhou", "envio_falhou");
    }
  }

  return resultado;
}
