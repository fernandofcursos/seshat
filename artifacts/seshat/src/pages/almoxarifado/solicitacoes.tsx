import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

interface SolicitacaoItem {
  id: string;
  itemId: string;
  itemNome?: string;
  quantidade: number;
  quantidadeAprovada?: number;
}

interface Solicitacao {
  id: string;
  status: string;
  criadoEm: string;
  observacao?: string;
  solicitanteNome?: string;
  itens?: SolicitacaoItem[];
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "submetida": return "default";
    case "aprovada": return "secondary";
    case "em_separacao": return "secondary";
    case "atendida": return "outline";
    case "rejeitada": return "destructive";
    case "cancelada": return "outline";
    default: return "default";
  }
}

export function SolicitacoesTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [modalAprovar, setModalAprovar] = useState<Solicitacao | null>(null);
  const [modalRejeitar, setModalRejeitar] = useState<Solicitacao | null>(null);
  const [modalEntregar, setModalEntregar] = useState<Solicitacao | null>(null);
  const [parecer, setParecer] = useState("");
  const [itensAprovados, setItensAprovados] = useState<Record<string, number>>({});
  const [itensEntregues, setItensEntregues] = useState<Record<string, number>>({});

  const { data: solic = [] } = useQuery<Solicitacao[]>({
    queryKey: ["almox-solicitacoes"],
    queryFn: () => customFetch<Solicitacao[]>("/api/almoxarifado/solicitacoes"),
  });

  const pendentes = solic.filter((s) => s.status === "submetida");
  const emAndamento = solic.filter((s) => ["aprovada", "em_separacao"].includes(s.status));
  const historico = solic.filter((s) => ["atendida", "rejeitada", "cancelada", "parcialmente_atendida"].includes(s.status));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["almox-solicitacoes"] });

  const aprovarMutation = useMutation({
    mutationFn: (sol: Solicitacao) => {
      const itens = (sol.itens ?? []).map((item) => ({
        itemId: item.itemId,
        quantidadeAprovada: itensAprovados[item.id] ?? item.quantidade,
      }));
      return customFetch(`/api/almoxarifado/solicitacoes/${sol.id}/aprovar`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itens }),
      });
    },
    onSuccess: () => {
      toast({ title: "Solicitação aprovada." });
      setModalAprovar(null);
      setItensAprovados({});
      invalidate();
    },
    onError: () => toast({ title: "Erro ao aprovar.", variant: "destructive" }),
  });

  const rejeitarMutation = useMutation({
    mutationFn: ({ id, parecer }: { id: string; parecer: string }) =>
      customFetch(`/api/almoxarifado/solicitacoes/${id}/rejeitar`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parecer }),
      }),
    onSuccess: () => {
      toast({ title: "Solicitação rejeitada." });
      setModalRejeitar(null);
      setParecer("");
      invalidate();
    },
    onError: () => toast({ title: "Erro ao rejeitar.", variant: "destructive" }),
  });

  const separarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/solicitacoes/${id}/separar`, { method: "PUT" }),
    onSuccess: () => {
      toast({ title: "Em separação." });
      invalidate();
    },
    onError: () => toast({ title: "Erro ao iniciar separação.", variant: "destructive" }),
  });

  const entregarMutation = useMutation({
    mutationFn: (sol: Solicitacao) => {
      const itensEntreguesArray = (sol.itens ?? []).map((item) => ({
        solicitacaoItemId: item.id,
        quantidadeEntregue: itensEntregues[item.id] ?? (item.quantidadeAprovada ?? item.quantidade),
      }));
      return customFetch(`/api/almoxarifado/solicitacoes/${sol.id}/entregar`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itensEntregues: itensEntreguesArray }),
      });
    },
    onSuccess: () => {
      toast({ title: "Entrega registrada." });
      setModalEntregar(null);
      setItensEntregues({});
      invalidate();
    },
    onError: () => toast({ title: "Erro ao registrar entrega.", variant: "destructive" }),
  });

  const openAprovar = async (sol: Solicitacao) => {
    // List endpoint has no itens — fetch detail to get them
    const detalhe = await customFetch<Solicitacao>(`/api/almoxarifado/solicitacoes/${sol.id}`);
    const defaults: Record<string, number> = {};
    (detalhe.itens ?? []).forEach((item: SolicitacaoItem) => { defaults[item.id] = item.quantidade; });
    setItensAprovados(defaults);
    setModalAprovar(detalhe);
  };

  const openEntregar = async (sol: Solicitacao) => {
    // List endpoint has no itens — fetch detail to get them
    const detalhe = await customFetch<Solicitacao>(`/api/almoxarifado/solicitacoes/${sol.id}`);
    const defaults: Record<string, number> = {};
    (detalhe.itens ?? []).forEach((item: SolicitacaoItem) => { defaults[item.id] = item.quantidadeAprovada ?? item.quantidade; });
    setItensEntregues(defaults);
    setModalEntregar(detalhe);
  };

  const SolCard = ({ sol, actions }: { sol: Solicitacao; actions: React.ReactNode }) => (
    <Card>
      <CardContent className="py-3 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">
              {sol.solicitanteNome ?? "Solicitação"}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(sol.criadoEm).toLocaleDateString("pt-BR")}
            </p>
          </div>
          <Badge variant={statusVariant(sol.status)}>{sol.status.replace("_", " ")}</Badge>
        </div>
        {sol.observacao && (
          <p className="text-xs text-muted-foreground">{sol.observacao}</p>
        )}
        <div className="flex gap-2">{actions}</div>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <Tabs defaultValue="pendentes">
        <TabsList className="max-w-full overflow-x-auto justify-start">
          <TabsTrigger value="pendentes">Pendentes ({pendentes.length})</TabsTrigger>
          <TabsTrigger value="andamento">Em andamento ({emAndamento.length})</TabsTrigger>
          <TabsTrigger value="historico">Histórico ({historico.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="pendentes" className="space-y-2 mt-4">
          {pendentes.length === 0 && (
            <p className="text-muted-foreground text-sm">Nenhuma solicitação pendente.</p>
          )}
          {pendentes.map((s) => (
            <SolCard
              key={s.id}
              sol={s}
              actions={
                <>
                  <Button size="sm" onClick={() => openAprovar(s)}>
                    Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setModalRejeitar(s)}
                  >
                    Rejeitar
                  </Button>
                </>
              }
            />
          ))}
        </TabsContent>

        <TabsContent value="andamento" className="space-y-2 mt-4">
          {emAndamento.length === 0 && (
            <p className="text-muted-foreground text-sm">Nenhuma solicitação em andamento.</p>
          )}
          {emAndamento.map((s) => (
            <SolCard
              key={s.id}
              sol={s}
              actions={
                s.status === "aprovada" ? (
                  <Button
                    size="sm"
                    onClick={() => separarMutation.mutate(s.id)}
                    disabled={separarMutation.isPending}
                  >
                    Iniciar Separação
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => openEntregar(s)}>
                    Confirmar Entrega
                  </Button>
                )
              }
            />
          ))}
        </TabsContent>

        <TabsContent value="historico" className="space-y-2 mt-4">
          {historico.length === 0 && (
            <p className="text-muted-foreground text-sm">Nenhum registro no histórico.</p>
          )}
          {historico.map((s) => (
            <SolCard key={s.id} sol={s} actions={null} />
          ))}
        </TabsContent>
      </Tabs>

      {/* Dialog: Aprovar */}
      <Dialog open={!!modalAprovar} onOpenChange={() => { setModalAprovar(null); setItensAprovados({}); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aprovar Solicitação</DialogTitle>
          </DialogHeader>
          {modalAprovar?.itens && modalAprovar.itens.length > 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Ajuste as quantidades aprovadas para cada item:
              </p>
              {modalAprovar.itens.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <span className="flex-1 text-sm">{item.itemNome ?? item.itemId}</span>
                  <span className="text-xs text-muted-foreground">Sol: {item.quantidade}</span>
                  <Input
                    type="number"
                    min={0}
                    max={item.quantidade}
                    value={itensAprovados[item.id] ?? item.quantidade}
                    onChange={(e) =>
                      setItensAprovados((prev) => ({
                        ...prev,
                        [item.id]: Number(e.target.value),
                      }))
                    }
                    className="w-20"
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Confirmar aprovação com as quantidades solicitadas?
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalAprovar(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => modalAprovar && aprovarMutation.mutate(modalAprovar)}
              disabled={aprovarMutation.isPending}
            >
              Aprovar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Rejeitar */}
      <Dialog
        open={!!modalRejeitar}
        onOpenChange={() => { setModalRejeitar(null); setParecer(""); }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar Solicitação</DialogTitle>
          </DialogHeader>
          <Textarea
            placeholder="Informe o motivo da rejeição..."
            value={parecer}
            onChange={(e) => setParecer(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalRejeitar(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={!parecer.trim() || rejeitarMutation.isPending}
              onClick={() =>
                modalRejeitar && rejeitarMutation.mutate({ id: modalRejeitar.id, parecer })
              }
            >
              Rejeitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Entregar */}
      <Dialog open={!!modalEntregar} onOpenChange={() => { setModalEntregar(null); setItensEntregues({}); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Entrega</DialogTitle>
          </DialogHeader>
          {modalEntregar?.itens && modalEntregar.itens.length > 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Informe a quantidade efetivamente entregue para cada item:
              </p>
              {modalEntregar.itens.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <span className="flex-1 text-sm">{item.itemNome ?? item.itemId}</span>
                  <span className="text-xs text-muted-foreground">
                    Aprov: {item.quantidadeAprovada ?? item.quantidade}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    max={item.quantidadeAprovada ?? item.quantidade}
                    value={itensEntregues[item.id] ?? (item.quantidadeAprovada ?? item.quantidade)}
                    onChange={(e) =>
                      setItensEntregues((prev) => ({
                        ...prev,
                        [item.id]: Number(e.target.value),
                      }))
                    }
                    className="w-20"
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Confirmar entrega desta solicitação?</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalEntregar(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => modalEntregar && entregarMutation.mutate(modalEntregar)}
              disabled={entregarMutation.isPending}
            >
              Confirmar Entrega
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default SolicitacoesTab;
