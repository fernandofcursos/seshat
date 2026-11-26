import { describe, it, expect } from "vitest";
import { contarPorDiaDaSemana, escalaSemana } from "./semana";

describe("semana", () => {
  it("conta a semana de uma quinta-feira", () =>
    expect(contarPorDiaDaSemana(["2026-11-23","2026-11-24","2026-11-24","2026-11-26","2026-11-30"], "2026-11-26")).toEqual([1,2,0,1,0]));
  it("no sábado conta a semana que acabou", () =>
    expect(contarPorDiaDaSemana(["2026-11-27","2026-11-23"], "2026-11-28")).toEqual([1,0,0,0,1]));
  it("no domingo conta a semana que acabou", () =>
    expect(contarPorDiaDaSemana(["2026-11-27"], "2026-11-29")).toEqual([0,0,0,0,1]));
  it("ignora fim de semana e outras semanas", () =>
    expect(contarPorDiaDaSemana(["2026-11-22","2026-11-28","2026-11-16"], "2026-11-26")).toEqual([0,0,0,0,0]));
  it("escala os pontos", () =>
    expect(escalaSemana([2,4,3,6,3], { x0: 14, x1: 206, topo: 16, base: 74 })).toEqual([
      { x: 14, y: 74 - (2/6)*58 }, { x: 62, y: 74 - (4/6)*58 }, { x: 110, y: 74 - (3/6)*58 }, { x: 158, y: 16 }, { x: 206, y: 74 - (3/6)*58 },
    ]));
  it("valores zerados ficam na base", () =>
    expect(escalaSemana([0,0,0,0,0], { x0: 14, x1: 206, topo: 16, base: 74 }).every(p => p.y === 74)).toBe(true));
});
