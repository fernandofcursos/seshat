/**
 * Serviço de envio das credenciais iniciais: gera senha nova no envio, nunca guarda senha,
 * nunca mexe em quem já definiu a própria e nunca vaza dado pessoal no resultado.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import {
  LIMITE_ENVIO, mascararEmail, gerarSenhaProvisoria, enviarCredenciais,
  type RepositorioCredenciais, type AlvoEnvio, type Selecao,
} from "../lib/credenciais-iniciais";

const alvo = (n: number, email = `pessoa${n}@escola.com`): AlvoEnvio => ({
  usuarioId: `u${n}`, nome: `Pessoa ${n}`, email, codigoAcesso: `COD0000${n}`,
});

function criarRepo(alvos: AlvoEnvio[], opcoes: { total?: number; pendente?: (id: string) => boolean } = {}) {
  const repo = {
    listar: vi.fn(),
    buscarAlvos: vi.fn(async (_e: string, _s: Selecao, _l: number) => ({ alvos, total: opcoes.total ?? alvos.length })),
    // Devolve o hash anterior (ou null quando a pessoa já definiu a própria senha).
    trocarSenhaSePendente: vi.fn(async (_e: string, id: string, _h: string) => ((opcoes.pendente ? opcoes.pendente(id) : true) ? "hash-anterior" : null)),
    restaurarSenha: vi.fn(async () => {}),
    registrarEnvio: vi.fn(async () => {}),
  };
  return repo as typeof repo & RepositorioCredenciais;
}

const params = { escolaId: "esc-1", adminId: "adm-1", selecao: { perfil: "professor" } as Selecao };
const esperar = vi.fn(async () => {});

describe("mascararEmail", () => {
  it("mantém a 1ª letra e o domínio", () => {
    expect(mascararEmail("fulana@x.com")).toBe("f***@x.com");
  });
  it("e-mail sem arroba não vaza o texto", () => {
    expect(mascararEmail("invalido")).toBe("***");
  });
});

describe("gerarSenhaProvisoria", () => {
  it("tem 10 caracteres base64url e muda a cada chamada", () => {
    const a = gerarSenhaProvisoria();
    expect(a).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(gerarSenhaProvisoria()).not.toBe(a);
  });
});

describe("enviarCredenciais", () => {
  beforeEach(() => { esperar.mockClear(); });

  it("grava o hash bcrypt da senha enviada e registra 'enviado'", async () => {
    const repo = criarRepo([alvo(1)]);
    const enviarEmail = vi.fn(async () => {});
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });

    expect(r).toEqual({ enviados: 1, ignorados: 0, restantes: 0, falhas: [] });
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    const [para, codigo, senha, nome] = enviarEmail.mock.calls[0] as unknown as [string, string, string, string];
    expect([para, codigo, nome]).toEqual(["pessoa1@escola.com", "COD00001", "Pessoa 1"]);
    const hash = repo.trocarSenhaSePendente.mock.calls[0][2];
    expect(await bcrypt.compare(senha, hash)).toBe(true);
    expect(repo.registrarEnvio).toHaveBeenCalledWith("esc-1", "u1", "adm-1", "enviado", undefined);
  });

  it("quem já definiu a própria senha é ignorado: sem e-mail e sem registro", async () => {
    const repo = criarRepo([alvo(1)], { pendente: () => false });
    const enviarEmail = vi.fn(async () => {});
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });
    expect(r).toEqual({ enviados: 0, ignorados: 1, restantes: 0, falhas: [] });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(repo.registrarEnvio).not.toHaveBeenCalled();
  });

  it("e-mail ilegível: falha 'email_invalido' e a senha NÃO é trocada", async () => {
    const repo = criarRepo([alvo(1, "")]);
    const enviarEmail = vi.fn(async () => {});
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });
    expect(r.falhas).toEqual([{ usuarioId: "u1", motivo: "email_invalido" }]);
    expect(repo.trocarSenhaSePendente).not.toHaveBeenCalled();
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(repo.registrarEnvio).toHaveBeenCalledWith("esc-1", "u1", "adm-1", "falhou", "email_invalido");
  });

  it("e-mail fictício também é 'email_invalido'", async () => {
    const repo = criarRepo([alvo(1, "pendente.abc@sem-email.invalid")]);
    const r = await enviarCredenciais(repo, params, { enviarEmail: vi.fn(), esperar });
    expect(r.falhas).toEqual([{ usuarioId: "u1", motivo: "email_invalido" }]);
    expect(repo.trocarSenhaSePendente).not.toHaveBeenCalled();
  });

  it("falha do provedor no 1º não impede o 2º; resultado só traz o código", async () => {
    const repo = criarRepo([alvo(1), alvo(2)]);
    const enviarEmail = vi
      .fn()
      .mockRejectedValueOnce(new Error("quota excedida para pessoa1@escola.com"))
      .mockResolvedValueOnce(undefined);
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });

    expect(r.enviados).toBe(1);
    expect(r.falhas).toEqual([{ usuarioId: "u1", motivo: "envio_falhou" }]);
    const texto = JSON.stringify(r);
    expect(texto).not.toContain("quota");
    expect(texto).not.toContain("pessoa1@escola.com");
    expect(repo.registrarEnvio).toHaveBeenCalledWith("esc-1", "u1", "adm-1", "falhou", "envio_falhou");
    expect(repo.registrarEnvio).toHaveBeenCalledWith("esc-1", "u2", "adm-1", "enviado", undefined);
  });

  it("pede no máximo LIMITE_ENVIO (500) e informa quantos restam", async () => {
    expect(LIMITE_ENVIO).toBe(500);
    const repo = criarRepo([alvo(1)], { total: 501 });
    const r = await enviarCredenciais(repo, params, { enviarEmail: vi.fn(), esperar });
    expect(repo.buscarAlvos).toHaveBeenCalledWith("esc-1", params.selecao, 500);
    expect(r.restantes).toBe(500); // total 501 − 1 processado
  });

  it("nenhum pendente → zeros, sem erro", async () => {
    const repo = criarRepo([]);
    const r = await enviarCredenciais(repo, params, { enviarEmail: vi.fn(), esperar });
    expect(r).toEqual({ enviados: 0, ignorados: 0, restantes: 0, falhas: [] });
  });

  it("pausa entre os envios (n−1 vezes)", async () => {
    const repo = criarRepo([alvo(1), alvo(2), alvo(3)]);
    await enviarCredenciais(repo, params, { enviarEmail: vi.fn(), esperar });
    expect(esperar).toHaveBeenCalledTimes(2);
  });

  it("a senha gerada não aparece no resultado nem nos registros", async () => {
    const repo = criarRepo([alvo(1)]);
    const enviarEmail = vi.fn(async () => {});
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });
    const senha = (enviarEmail.mock.calls[0] as unknown as [string, string, string])[2];
    expect(JSON.stringify(r)).not.toContain(senha);
    expect(JSON.stringify(repo.registrarEnvio.mock.calls)).not.toContain(senha);
  });
  it("falha de envio restaura a senha anterior (hash novo → hash anterior)", async () => {
    const repo = criarRepo([alvo(1)]);
    const enviarEmail = vi.fn().mockRejectedValue(new Error("fora do ar"));
    await enviarCredenciais(repo, params, { enviarEmail, esperar });
    const hashNovo = repo.trocarSenhaSePendente.mock.calls[0][2];
    expect(repo.restaurarSenha).toHaveBeenCalledWith("esc-1", "u1", hashNovo, "hash-anterior");
  });

  it("envio bem-sucedido não restaura a senha", async () => {
    const repo = criarRepo([alvo(1)]);
    await enviarCredenciais(repo, params, { enviarEmail: vi.fn(async () => {}), esperar });
    expect(repo.restaurarSenha).not.toHaveBeenCalled();
  });

  it("e-mail só capturado localmente (não entregue) conta como falha e restaura a senha", async () => {
    const repo = criarRepo([alvo(1)]);
    const enviarEmail = vi.fn(async () => ({ previewUrl: null, capturado: true, conteudo: null }));
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });
    expect(r.enviados).toBe(0);
    expect(r.falhas).toEqual([{ usuarioId: "u1", motivo: "envio_falhou" }]);
    expect(repo.restaurarSenha).toHaveBeenCalledTimes(1);
    expect(repo.registrarEnvio).toHaveBeenCalledWith("esc-1", "u1", "adm-1", "falhou", "envio_falhou");
  });

  it("se o restauro da senha também falhar, o lote continua e a falha é registrada", async () => {
    const repo = criarRepo([alvo(1), alvo(2)]);
    repo.restaurarSenha.mockRejectedValueOnce(new Error("banco fora"));
    const enviarEmail = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(undefined);
    const r = await enviarCredenciais(repo, params, { enviarEmail, esperar });
    expect(r.enviados).toBe(1);
    expect(r.falhas).toEqual([{ usuarioId: "u1", motivo: "envio_falhou" }]);
  });
});
