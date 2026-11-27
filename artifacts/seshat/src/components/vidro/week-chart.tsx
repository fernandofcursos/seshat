import { useId } from "react";
import { escalaSemana } from "@/lib/semana";

const AREA = { x0: 14, x1: 206, topo: 16, base: 74 };
const ROTULOS_PADRAO = ["Seg", "Ter", "Qua", "Qui", "Sex"];

interface WeekChartProps {
  valores: number[];
  rotulos?: string[];
}

export function WeekChart({ valores, rotulos = ROTULOS_PADRAO }: WeekChartProps) {
  const gradId = useId();
  const pontos = escalaSemana(valores, AREA);
  const temPico = valores.some((v) => v > 0);
  const idxPico = temPico ? valores.indexOf(Math.max(...valores)) : -1;
  const linha = pontos.map((p) => `${p.x},${p.y}`).join(" ");
  const primeiro = pontos[0];
  const ultimo = pontos[pontos.length - 1];
  const poligono = primeiro && ultimo ? `${linha} ${ultimo.x},${AREA.base} ${primeiro.x},${AREA.base}` : "";
  const descricao = valores.map((v, i) => `${rotulos[i] ?? i + 1} ${v}`).join(", ");
  const metade = AREA.base - (AREA.base - AREA.topo) / 2;

  return (
    <svg
      viewBox="0 0 220 96"
      role="img"
      aria-label={`Ocorrências por dia: ${descricao}`}
      className="w-full h-auto"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--vd-destaque)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--vd-destaque)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[AREA.base, metade, AREA.topo].map((y) => (
        <line
          key={y}
          x1={AREA.x0}
          x2={AREA.x1}
          y1={y}
          y2={y}
          stroke="var(--vd-texto-suave)"
          strokeOpacity="0.4"
          strokeWidth="0.6"
          strokeDasharray="3 3"
        />
      ))}
      {poligono && <polygon points={poligono} fill={`url(#${gradId})`} />}
      <polyline
        points={linha}
        fill="none"
        stroke="var(--vd-destaque)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {idxPico >= 0 && pontos[idxPico] && (
        <>
          <circle cx={pontos[idxPico].x} cy={pontos[idxPico].y} r="4.5" fill="var(--vd-destaque)" />
          <text
            x={pontos[idxPico].x}
            y={pontos[idxPico].y - 8}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="var(--vd-texto)"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {valores[idxPico]}
          </text>
        </>
      )}
      {pontos.map((p, i) => (
        <text
          key={i}
          x={p.x}
          y={90}
          textAnchor="middle"
          fontSize="9"
          fill="var(--vd-texto-suave)"
        >
          {rotulos[i] ?? ""}
        </text>
      ))}
    </svg>
  );
}
