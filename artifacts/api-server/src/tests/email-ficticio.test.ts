import { describe, it, expect } from "vitest";
import { gerarEmailFicticio, ehEmailFicticio, semFicticios, DOMINIO_EMAIL_FICTICIO } from "../lib/email-ficticio";

describe("email fictício", () => {
  it("domínio", () => expect(DOMINIO_EMAIL_FICTICIO).toBe("sem-email.invalid"));
  it("gera no formato esperado", () => expect(gerarEmailFicticio()).toMatch(/^pendente\.[0-9a-f]{16}@sem-email\.invalid$/));
  it("gera valores diferentes", () => expect(gerarEmailFicticio()).not.toBe(gerarEmailFicticio()));
  it.each(["pendente.abc@sem-email.invalid", " PENDENTE.ABC@SEM-EMAIL.INVALID "])("reconhece %s", (e) => expect(ehEmailFicticio(e)).toBe(true));
  it.each(["fulano@escola.edu.br", "", null, undefined, "x@sem-email.invalid.com"])("não reconhece %s", (e) => expect(ehEmailFicticio(e as any)).toBe(false));
  it("semFicticios normaliza string, array e objetos", () => {
    expect(semFicticios("a@x.com, pendente.y@sem-email.invalid")).toEqual(["a@x.com"]);
    expect(semFicticios(["a@x.com", { name: "B", address: "pendente.z@sem-email.invalid" }, { name: "C", address: "c@x.com" }])).toEqual(["a@x.com", "\"C\" <c@x.com>"]);
    expect(semFicticios(undefined)).toEqual([]);
  });
  it("reconhece fictício com nome de exibição", () => expect(ehEmailFicticio("Fulano <pendente.x@sem-email.invalid>")).toBe(true));
  it("remove fictício com nome e mantém real com nome", () => {
    expect(semFicticios("Fulano <pendente.x@sem-email.invalid>")).toEqual([]);
    expect(semFicticios("Ana <a@x.com>, Fulano <pendente.x@sem-email.invalid>")).toEqual(['"Ana" <a@x.com>']);
  });
  it("mantém nome com vírgula entre aspas", () => {
    expect(semFicticios('"Silva, João" <a@x.com>')).toEqual(['"Silva, João" <a@x.com>']);
  });
  it("achata grupos", () => {
    expect(semFicticios("G: a@b.com, pendente.x@sem-email.invalid;")).toEqual(["a@b.com"]);
    expect(semFicticios([{ name: "G", group: [{ address: "a@b.com", name: "" }, { address: "pendente.x@sem-email.invalid", name: "" }] } as any])).toEqual(["a@b.com"]);
  });
});
