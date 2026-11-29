import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sendMail = vi.fn();
vi.mock("nodemailer", () => {
  const api = {
    createTransport: vi.fn(() => ({ sendMail })),
    getTestMessageUrl: vi.fn(() => false),
  };
  return { default: api, ...api };
});
vi.mock("dotenv", () => ({ config: vi.fn() }));

import { REMETENTE, enviarEmailTeste, enviarEmailBoasVindas } from "../lib/mailer";

const SENHA = "SenhaXyz123";

describe("remetente fixo do mailer", () => {
  beforeEach(() => {
    sendMail.mockReset();
    sendMail.mockResolvedValue({ messageId: "1" });
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM;
    delete process.env.SMTP_FROM;
    delete process.env.SMTP_HOST;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("REMETENTE é noreply@seshat.app.br", () => {
    expect(REMETENTE).toBe("Seshat <noreply@seshat.app.br>");
  });

  it("SMTP usa REMETENTE mesmo com SMTP_FROM definido", async () => {
    process.env.SMTP_HOST = "smtp.exemplo.com";
    process.env.SMTP_FROM = "Outro <x@y.com>";
    await enviarEmailTeste("a@x.com");
    expect(sendMail.mock.calls[0][0].from).toBe(REMETENTE);
  });

  it("Resend usa REMETENTE mesmo com RESEND_FROM definido", async () => {
    process.env.RESEND_API_KEY = "re_x";
    process.env.RESEND_FROM = "Outro <x@y.com>";
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ id: "1" }) }));
    vi.stubGlobal("fetch", f);
    await enviarEmailTeste("a@x.com");
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(corpo.from).toBe(REMETENTE);
  });

  it("Resend sem RESEND_FROM nunca cai em onboarding@resend.dev", async () => {
    process.env.RESEND_API_KEY = "re_x";
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ id: "1" }) }));
    vi.stubGlobal("fetch", f);
    await enviarEmailTeste("a@x.com");
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(corpo.from).toBe(REMETENTE);
    expect(corpo.from).not.toContain("resend.dev");
  });

  it.each(["resend", "smtp"] as const)("boas-vindas não escreve a senha em console (%s)", async (modo) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    if (modo === "resend") {
      process.env.RESEND_API_KEY = "re_x";
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ id: "1" }) })));
    } else {
      process.env.SMTP_HOST = "smtp.exemplo.com";
    }
    await enviarEmailBoasVindas("a@x.com", "COD12345", SENHA, "Fulana");
    const saida = [...log.mock.calls, ...err.mock.calls].flat().join(" ");
    expect(saida).not.toContain(SENHA);
  });

  it("enviarEmailBoasVindas devolve o EnvioInfo (permite saber se foi só capturado)", async () => {
    process.env.RESEND_API_KEY = "re_x";
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false, status: 403,
      json: async () => ({ message: "You can only send testing emails to your own email address. verify a domain" }),
    })));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const info = await enviarEmailBoasVindas("a@x.com", "COD12345", SENHA, "Fulana");
    expect(info.capturado).toBe(true);
    expect(JSON.stringify(info)).not.toContain(SENHA);
  });
});
