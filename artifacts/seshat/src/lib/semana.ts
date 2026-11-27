const DIA_MS = 24 * 60 * 60 * 1000;

function parse(data: string): Date {
  return new Date(`${data}T12:00:00`);
}

/** Conta ocorrências de Seg..Sex da semana de `hoje` (sáb/dom usam a semana anterior). */
export function contarPorDiaDaSemana(
  datas: string[],
  hoje: string,
): [number, number, number, number, number] {
  const ref = parse(hoje);
  const dow = ref.getDay(); // 0 = domingo
  const recuo = dow === 0 ? 6 : dow - 1; // sáb (6) -> 5
  const segunda = new Date(ref.getTime() - recuo * DIA_MS);
  const contagem: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const d of datas) {
    const idx = Math.round((parse(d).getTime() - segunda.getTime()) / DIA_MS);
    if (idx >= 0 && idx <= 4) contagem[idx] += 1;
  }
  return contagem;
}

export interface AreaGrafico {
  x0: number;
  x1: number;
  topo: number;
  base: number;
}

export function escalaSemana(valores: number[], area: AreaGrafico): { x: number; y: number }[] {
  const max = Math.max(...valores, 1);
  const passo = valores.length > 1 ? (area.x1 - area.x0) / (valores.length - 1) : 0;
  return valores.map((v, i) => ({
    x: area.x0 + i * passo,
    y: area.base - (v / max) * (area.base - area.topo),
  }));
}
