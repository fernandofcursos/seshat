import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowDownToLine, SlidersHorizontal, RotateCcw } from "lucide-react";

type Saldo = {
  id: string;
  itemId: string;
  itemNome: string;
  unidadeMedida: string;
  quantidadeDisponivel: number;
  quantidadeFisica?: number;
  quantidadeReservada?: number;
  alertaMinimo: boolean;
  alertaReposicao: boolean;
};

type Movimento = {
  id: string;
  itemId: string;
  itemNome?: string;
  tipo: "entrada" | "ajuste" | "saida" | "devolucao" | "reserva" | "estorno";
  quantidade: number;
  motivo?: string;
  observacao?: string;
  criadoEm: string;
  estornavel?: boolean;
};

function MovimentoDialog({
  open,
  onOpenChange,
  saldo,
  tipo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  saldo: Saldo;
  tipo: "entrada" | "ajuste";
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [lote, setLote] = useState("");
  const [validade, setValidade] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      customFetch<Movimento>("/api/almoxarifado/movimentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: saldo.itemId,
          tipo,
          quantidade: Number(quantidade),
          motivo,
          observacao: observacao || undefined,
          lote: lote || undefined,
          validade: validade || undefined,
          idempotenciaKey: `${saldo.itemId}-${tipo}-${Date.now()}`,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["almox-saldos"] });
      qc.invalidateQueries({ queryKey: ["almox-movimentos", saldo.itemId] });
      toast({ title: tipo === "entrada" ? "Entrada registrada" : "Ajuste registrado" });
      onOpenChange(false);
    },
    onError: () => toast({ title: "Erro ao registrar movimento", variant: "destructive" }),
  });

  const title = tipo === "entrada" ? "Registrar Entrada" : "Registrar Ajuste";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title} — {saldo.itemNome}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Quantidade ({saldo.unidadeMedida})</Label>
            <Input type="number" min="1" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          </div>
          <div>
            <Label>Motivo</Label>
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === "entrada" ? "Compra, doação…" : "Inventário, perda…"} />
          </div>
          {tipo === "entrada" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Lote (opcional)</Label>
                <Input value={lote} onChange={(e) => setLote(e.target.value)} />
              </div>
              <div>
                <Label>Validade (opcional)</Label>
                <Input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
              </div>
            </div>
          )}
          <div>
            <Label>Observação (opcional)</Label>
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => mutation.mutate()} disabled={!quantidade || !motivo || mutation.isPending}>
            {mutation.isPending ? "Salvando…" : "Registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistoricoTab({ itemId }: { itemId: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: movimentos = [] } = useQuery<Movimento[]>({
    queryKey: ["almox-movimentos", itemId],
    queryFn: () => customFetch<Movimento[]>(`/api/almoxarifado/movimentos?itemId=${itemId}`),
    enabled: !!itemId,
  });

  const estornarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch<void>(`/api/almoxarifado/movimentos/${id}/estornar`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["almox-movimentos", itemId] });
      qc.invalidateQueries({ queryKey: ["almox-saldos"] });
      toast({ title: "Movimento estornado" });
    },
    onError: () => toast({ title: "Erro ao estornar", variant: "destructive" }),
  });

  if (!itemId) {
    return <p className="text-muted-foreground text-sm mt-4">Selecione um item para ver o histórico.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Data</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead>Quantidade</TableHead>
          <TableHead>Motivo</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movimentos.map((m) => (
          <TableRow key={m.id}>
            <TableCell className="text-sm">{new Date(m.criadoEm).toLocaleDateString("pt-BR")}</TableCell>
            <TableCell>
              <Badge variant={m.tipo === "entrada" ? "default" : m.tipo === "estorno" ? "secondary" : "outline"}>
                {m.tipo}
              </Badge>
            </TableCell>
            <TableCell>{m.quantidade}</TableCell>
            <TableCell className="text-muted-foreground">{m.motivo ?? "—"}</TableCell>
            <TableCell className="text-right">
              {m.estornavel && (
                <Button size="sm" variant="ghost" onClick={() => estornarMutation.mutate(m.id)}>
                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Estornar
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
        {movimentos.length === 0 && (
          <TableRow>
            <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
              Nenhum movimento registrado
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export default function MovimentosPage() {
  const [dialogSaldo, setDialogSaldo] = useState<Saldo | null>(null);
  const [dialogTipo, setDialogTipo] = useState<"entrada" | "ajuste">("entrada");
  const [selectedItemId, setSelectedItemId] = useState<string>("");

  const { data: saldos = [] } = useQuery<Saldo[]>({
    queryKey: ["almox-saldos"],
    queryFn: () => customFetch<Saldo[]>("/api/almoxarifado/saldos"),
  });

  const openDialog = (saldo: Saldo, tipo: "entrada" | "ajuste") => {
    setDialogSaldo(saldo);
    setDialogTipo(tipo);
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Movimentos de Estoque</h1>

      <Tabs defaultValue="saldos">
        <TabsList>
          <TabsTrigger value="saldos">Saldos</TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="saldos" className="mt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Unidade</TableHead>
                <TableHead>Disponível</TableHead>
                <TableHead>Alertas</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saldos.map((saldo) => (
                <TableRow key={saldo.id}>
                  <TableCell className="font-medium">{saldo.itemNome}</TableCell>
                  <TableCell>{saldo.unidadeMedida}</TableCell>
                  <TableCell>
                    <span className={saldo.alertaMinimo ? "text-destructive font-semibold" : ""}>
                      {saldo.quantidadeDisponivel}
                    </span>
                  </TableCell>
                  <TableCell className="space-x-1">
                    {saldo.alertaMinimo && (
                      <Badge variant="destructive">Abaixo do mínimo</Badge>
                    )}
                    {saldo.alertaReposicao && !saldo.alertaMinimo && (
                      <Badge variant="outline" className="border-amber-600 dark:border-amber-500 [.a11y-high-contrast_&]:border-amber-500 text-amber-800 dark:text-amber-300 [.a11y-high-contrast_&]:text-amber-300">Repor</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    <Button size="sm" variant="outline" onClick={() => openDialog(saldo, "entrada")}>
                      <ArrowDownToLine className="w-3.5 h-3.5 mr-1" /> Entrada
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openDialog(saldo, "ajuste")}>
                      <SlidersHorizontal className="w-3.5 h-3.5 mr-1" /> Ajuste
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {saldos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                    Nenhum saldo encontrado
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="historico" className="mt-4">
          <div className="mb-4">
            <Label className="mb-1 block">Selecionar item</Label>
            <Select value={selectedItemId} onValueChange={setSelectedItemId}>
              <SelectTrigger className="w-72">
                <SelectValue placeholder="— escolha um item —" />
              </SelectTrigger>
              <SelectContent>
                {saldos.map((s) => (
                  <SelectItem key={s.itemId} value={s.itemId}>{s.itemNome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <HistoricoTab itemId={selectedItemId} />
        </TabsContent>
      </Tabs>

      {dialogSaldo && (
        <MovimentoDialog
          open={!!dialogSaldo}
          onOpenChange={(v) => !v && setDialogSaldo(null)}
          saldo={dialogSaldo}
          tipo={dialogTipo}
        />
      )}
    </div>
  );
}
