/**
 * POST /api/mailer/teste — resposta do envio de teste (dica de visualização, captura local, validação).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";

const enviarEmailTeste = vi.hoisted(() => vi.fn());
const diagnosticoMailer = vi.hoisted(() => vi.fn());
vi.mock("../lib/mailer.js", () => ({ enviarEmailTeste, diagnosticoMailer }));
vi.mock("../lib/auth.js", () => ({ requireAuth: (_q: unknown, _s: unknown, next: () => void) => next() }));
vi.mock("../lib/permissions.js", () => ({ requirePermissao: () => (_q: unknown, _s: unknown, next: () => void) => next() }));

async function app() {
  const { default: router } = await import("../routes/mailer-test.js");
  const a = express();
  a.use(express.json());
  a.use("/api/mailer", router);
  return a;
}

const enviar = async (corpo: unknown) => request(await app()).post("/api/mailer/teste").send(corpo as object);

beforeEach(() => {
  enviarEmailTeste.mockReset();
  diagnosticoMailer.mockReset().mockResolvedValue({ modo: "local" });
});

describe("POST /api/mailer/teste", () => {
  it("com prévia (Ethereal): a dica traz o link para visualizar", async () => {
    enviarEmailTeste.mockResolvedValue({ previewUrl: "https://ethereal.email/message/abc", capturado: false, conteudo: null });
    const res = await enviar({ para: "a@x.com" });
    expect(res.status).toBe(200);
    expect(res.body.dica).toBe("Visualize em: https://ethereal.email/message/abc");
    expect(res.body.mensagem).toBe("E-mail de teste enviado para a@x.com.");
  });

  it("capturado localmente: sem dica (o conteúdo já vem na resposta) e mensagem de captura", async () => {
    const conteudo = { para: "a@x.com", assunto: "Teste", texto: "corpo" };
    enviarEmailTeste.mockResolvedValue({ previewUrl: null, capturado: true, conteudo });
    const res = await enviar({ para: "a@x.com" });
    expect(res.body.dica).toBeNull();
    expect(res.body.capturado).toBe(true);
    expect(res.body.conteudo).toEqual(conteudo);
    expect(res.body.mensagem).toMatch(/capturado localmente/);
  });

  it("enviado de verdade (sem prévia nem captura): dica nula", async () => {
    enviarEmailTeste.mockResolvedValue({ previewUrl: null, capturado: false, conteudo: null });
    const res = await enviar({ para: "a@x.com" });
    expect(res.body.dica).toBeNull();
    expect(res.body.modo).toBe("local");
  });

  it("Resend sem domínio verificado: avisa na mensagem e marca resendSemDominio", async () => {
    enviarEmailTeste.mockResolvedValue({ previewUrl: null, capturado: true, conteudo: null, resendSemDominio: true });
    const res = await enviar({ para: "a@x.com" });
    expect(res.body.resendSemDominio).toBe(true);
    expect(res.body.mensagem).toMatch(/Resend sem domínio verificado/);
  });

  it("destinatário inválido: 400 e nada é enviado", async () => {
    const res = await enviar({ para: "sem-arroba" });
    expect(res.status).toBe(400);
    expect(enviarEmailTeste).not.toHaveBeenCalled();
  });
});
