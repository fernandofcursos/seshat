import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

interface Emprestimo {
  id: string;
  status: string;
  itemNome?: string;
  solicitanteNome?: string;
  dataPrazoDevolucao: string;
  dataRetirada?: string;
  observacao?: string;
}

const STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  retirado: "Retirado",
  atrasado: "Atrasado",
  devolvido: "Devolvido",
  extraviado: "Extraviado",
};

function badgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "pendente": return "secondary";
    case "retirado": return "default";
    case "atrasado": return "destructive";
    case "devolvido": return "outline";
    case "extraviado": return "destructive";
    default: return "default";
  }
}

export function EmprestimosTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [statusFiltro, setStatusFiltro] = useState("todos");

  const { data: emprestimos = [] } = useQuery<Emprestimo[]>({
    queryKey: ["almox-emprestimos", statusFiltro],
    queryFn: () => {
      const url =
        statusFiltro && statusFiltro !== "todos"
          ? `/api/almoxarifado/emprestimos?status=${statusFiltro}`
          : "/api/almoxarifado/emprestimos";
      return customFetch<Emprestimo[]>(url);
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["almox-emprestimos"] });

  const retirarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/emprestimos/${id}/retirar`, { method: "PUT" }),
    onSuccess: () => { toast({ title: "Retirada registrada." }); invalidate(); },
    onError: () => toast({ title: "Erro ao registrar retirada.", variant: "destructive" }),
  });

  const devolverMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/emprestimos/${id}/devolver`, { method: "PUT" }),
    onSuccess: () => { toast({ title: "Devolução registrada." }); invalidate(); },
    onError: () => toast({ title: "Erro ao registrar devolução.", variant: "destructive" }),
  });

  const extraviarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/emprestimos/${id}/extraviar`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    onSuccess: () => { toast({ title: "Extravio registrado." }); invalidate(); },
    onError: () => toast({ title: "Erro ao registrar extravio.", variant: "destructive" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">Filtrar por status:</span>
        <Select value={statusFiltro} onValueChange={setStatusFiltro}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="pendente">Pendente</SelectItem>
            <SelectItem value="retirado">Retirado</SelectItem>
            <SelectItem value="atrasado">Atrasado</SelectItem>
            <SelectItem value="devolvido">Devolvido</SelectItem>
            <SelectItem value="extraviado">Extraviado</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {emprestimos.length === 0 && (
        <p className="text-muted-foreground text-sm">Nenhum empréstimo encontrado.</p>
      )}

      {emprestimos.map((e) => (
        <Card key={e.id}>
          <CardContent className="py-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">{e.itemNome ?? "Item"}</p>
                <p className="text-xs text-muted-foreground">
                  {e.solicitanteNome && `${e.solicitanteNome} · `}
                  Prazo: {new Date(e.dataPrazoDevolucao).toLocaleDateString("pt-BR")}
                </p>
                {e.dataRetirada && (
                  <p className="text-xs text-muted-foreground">
                    Retirado em: {new Date(e.dataRetirada).toLocaleDateString("pt-BR")}
                  </p>
                )}
              </div>
              <Badge variant={badgeVariant(e.status)}>
                {STATUS_LABELS[e.status] ?? e.status}
              </Badge>
            </div>

            <div className="flex gap-2">
              {e.status === "pendente" && (
                <Button
                  size="sm"
                  onClick={() => retirarMutation.mutate(e.id)}
                  disabled={retirarMutation.isPending}
                >
                  Registrar Retirada
                </Button>
              )}
              {["retirado", "atrasado"].includes(e.status) && (
                <>
                  <Button
                    size="sm"
                    onClick={() => devolverMutation.mutate(e.id)}
                    disabled={devolverMutation.isPending}
                  >
                    Devolver
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => extraviarMutation.mutate(e.id)}
                    disabled={extraviarMutation.isPending}
                  >
                    Extraviar
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default EmprestimosTab;
