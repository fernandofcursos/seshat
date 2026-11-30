import { describe, it, expect } from "vitest";
import { porNome } from "./ordenar";

describe("porNome", () => {
  it("ordena em ordem alfabética do português: acentos e maiúsculas não mudam a posição da letra", () => {
    const nomes = ["Redes", "informática", "Édificações", "Administração", "enfermagem"];
    expect([...nomes].sort(porNome)).toEqual(["Administração", "Édificações", "enfermagem", "informática", "Redes"]);
  });

  it("a ordem padrão do JS não serve: põe 'Redes' antes de 'Édificações'", () => {
    const nomes = ["Redes", "Édificações"];
    expect([...nomes].sort()).toEqual(["Redes", "Édificações"]);
    expect([...nomes].sort(porNome)).toEqual(["Édificações", "Redes"]);
  });

  it("textos iguais ficam em empate (0)", () => {
    expect(porNome("Redes", "Redes")).toBe(0);
  });
});
