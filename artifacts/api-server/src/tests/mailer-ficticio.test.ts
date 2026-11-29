import { describe, it, expect, vi, beforeEach } from "vitest";

const sendMail = vi.fn();
vi.mock("nodemailer", () => {
  const api = {
    createTransport: vi.fn(() => ({ sendMail })),
    getTestMessageUrl: vi.fn(() => false),
  };
  return { default: api, ...api };
});
vi.mock("dotenv", () => ({ config: vi.fn() }));

import { enviarEmailTeste, _enviarParaTeste as _enviar } from "../lib/mailer";

describe("mailer ignora e-mails fictícios", () => {
  beforeEach(() => {
    sendMail.mockReset();
    sendMail.mockResolvedValue({ messageId: "1" });
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;
  });

  it("não chama o transporte quando o único destinatário é fictício", async () => {
    const r = await enviarEmailTeste("pendente.x@sem-email.invalid");
    expect(sendMail).not.toHaveBeenCalled();
    expect(r).toEqual({ previewUrl: null, capturado: false, conteudo: null });
  });

  it("não chama Resend quando o único destinatário é fictício", async () => {
    process.env.RESEND_API_KEY = "re_x";
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await enviarEmailTeste("pendente.x@sem-email.invalid");
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("envia só aos reais numa lista mista", async () => {
    await enviarEmailTeste("a@x.com, pendente.y@sem-email.invalid");
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toEqual(["a@x.com"]);
  });

  it("não envia quando to é fictício e só cc/bcc são reais", async () => {
    await _enviar({ to: "pendente.x@sem-email.invalid", cc: "a@x.com", bcc: "b@x.com", subject: "s", text: "t" });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("remove cc fictício e envia ao to real", async () => {
    await _enviar({ to: "a@x.com", cc: "pendente.x@sem-email.invalid", bcc: ["b@x.com", "pendente.y@sem-email.invalid"], subject: "s", text: "t" });
    const arg = sendMail.mock.calls[0][0];
    expect(arg.to).toEqual(["a@x.com"]);
    expect(arg.cc).toBeUndefined();
    expect(arg.bcc).toEqual(["b@x.com"]);
  });

  it("Resend recebe só os reais no body.to", async () => {
    process.env.RESEND_API_KEY = "re_x";
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "1" }) });
    vi.stubGlobal("fetch", f);
    await enviarEmailTeste('"Silva, João" <a@x.com>, Fulano <pendente.x@sem-email.invalid>');
    expect(JSON.parse(f.mock.calls[0][1].body).to).toEqual(['"Silva, João" <a@x.com>']);
    vi.unstubAllGlobals();
  });
});
