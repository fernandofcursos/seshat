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

import { enviarEmailTeste } from "../lib/mailer";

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
});
