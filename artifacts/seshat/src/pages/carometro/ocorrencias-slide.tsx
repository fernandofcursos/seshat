import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  contarOcorrenciasPorTipo,
  semestreAtual,
  textoOcorrencias,
  type SemestreCalendario,
} from "@/lib/carrossel-carometro";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type OcorrenciaResumo = { tipoDescricao: string | null; dataOcorrencia: string };

// Mesma chave do EstudanteModal (seshat.tsx): o cache é compartilhado e a invalidação
// feita pelo modal atualiza a contagem. As duas rotas devolvem os mesmos campos usados aqui.
const chaveOcorrencias = (estudanteId: string) => ["ocorrencias", "estudante", estudanteId];

async function buscarOcorrencias(estudanteId: string): Promise<OcorrenciaResumo[]> {
  const res = await fetch(`${BASE}/api/ocorrencias?estudanteId=${estudanteId}`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao buscar ocorrências");
  return res.json();
}

async function buscarSemestres(ano: number): Promise<SemestreCalendario[]> {
  try {
    const res = await fetch(`${BASE}/api/calendario/semestres?ano=${ano}`, { credentials: "include" });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export function OcorrenciasSlide({
  estudanteId,
  proximoId,
  onVer,
}: {
  estudanteId: string;
  proximoId?: string;
  onVer: () => void;
}) {
  const queryClient = useQueryClient();
  const hoje = new Date();
  const ano = hoje.getFullYear();

  const ocorrencias = useQuery<OcorrenciaResumo[]>({
    queryKey: chaveOcorrencias(estudanteId),
    queryFn: () => buscarOcorrencias(estudanteId),
  });
  const semestres = useQuery<SemestreCalendario[]>({
    queryKey: ["calendario-semestres", ano],
    queryFn: () => buscarSemestres(ano),
  });

  useEffect(() => {
    if (!proximoId) return;
    void queryClient.prefetchQuery({
      queryKey: chaveOcorrencias(proximoId),
      queryFn: () => buscarOcorrencias(proximoId),
    });
  }, [proximoId, queryClient]);

  let texto: string | null = null;
  if (ocorrencias.data && semestres.data) {
    const periodo = semestreAtual(hoje, semestres.data);
    texto = textoOcorrencias(contarOcorrenciasPorTipo(ocorrencias.data, periodo), periodo);
  }
  const carregando = !ocorrencias.isError && (ocorrencias.isPending || semestres.isPending);

  return (
    <div className="mt-6 flex flex-col items-center gap-4">
      {texto && <p className="text-xl">{texto}</p>}
      {carregando && <p className="text-xl text-muted-foreground">Carregando ocorrências…</p>}
      <Button type="button" variant="outline" onClick={onVer}>
        Ver ocorrências
      </Button>
    </div>
  );
}
