import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

// ── Types ─────────────────────────────────────────────────────────────────────

type ItemSolicitado = {
  id: string;
  itemId: string;
  itemNome: string;
  unidadeMedida: string;
  quantidadeSolicitada: number;
  quantidadeAtendida: number | null;
  observacaoItem: string | null;
};

type Emprestimo = {
  id: string;
  itemNome: string;
  quantidade: number;
  dataPrazoDevolucao: string | null;
  devolvido: boolean;
};

type SolicitacaoComItens = {
  id: string;
  status: string;
  observacao: string | null;
  parecer: string | null;
  criadoEm: string;
  itens: ItemSolicitado[];
  emprestimos: Emprestimo[];
};

type MeResponse = {
  solicitacoes: SolicitacaoComItens[];
};

type ItemComSaldo = {
  id: string;
  nome: string;
  tipo: string;
  unidadeMedida: string;
  quantidadeDisponivel: number;
};

type Categoria = {
  id: string;
  nome: string;
  itens: ItemComSaldo[];
};

type CatalogoResponse = {
  categorias: Categoria[];
};

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  rascunho:              { label: "Rascunho",              variant: "secondary" },
  submetida:             { label: "Aguardando análise",    variant: "default" },
  aprovada:              { label: "Aprovada",              variant: "default" },
  rejeitada:             { label: "Rejeitada",             variant: "destructive" },
  em_separacao:          { label: "Em separação",          variant: "default" },
  atendida:              { label: "Atendida",              variant: "outline" },
  parcialmente_atendida: { label: "Parcialmente atendida", variant: "outline" },
  cancelada:             { label: "Cancelada",             variant: "secondary" },
};

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PortalAlmoxarifadoPage() {
  const [tab, setTab] = useState("minhas");
  const [busca, setBusca] = useState("");
  const [itensSelecionados, setItensSelecionados] = useState<{ itemId: string; nome: string; quantidade: number }[]>([]);
  const [observacao, setObservacao] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const qc = useQueryClient();
  const { toast } = useToast();

  // ── Queries ─────────────────────────────────────────────────────────────────

  const { data: meData } = useQuery<MeResponse>({
    queryKey: ["portal-almoxarifado-me"],
    queryFn: () => customFetch<MeResponse>("/api/portal-almoxarifado/me"),
  });

  const minhasSols = meData?.solicitacoes ?? [];

  const { data: catalogoData } = useQuery<CatalogoResponse>({
    queryKey: ["portal-almoxarifado-catalogo"],
    queryFn: () => customFetch<CatalogoResponse>("/api/portal-almoxarifado/catalogo"),
    enabled: tab === "nova",
  });

  const categorias = catalogoData?.categorias ?? [];

  const categoriasFiltradas: Categoria[] = categorias
    .map((cat) => ({
      ...cat,
      itens: cat.itens.filter((item) =>
        item.nome.toLowerCase().includes(busca.toLowerCase())
      ),
    }))
    .filter((cat) => cat.itens.length > 0);

  // ── Mutations ────────────────────────────────────────────────────────────────

  const criarMutation = useMutation({
    mutationFn: async (payload: { observacao?: string; itens: { itemId: string; quantidadeSolicitada: number }[]; submeter?: boolean }) => {
      const body = await customFetch<{ id: string }>("/api/almoxarifado/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ observacao: payload.observacao, itens: payload.itens }),
      });
      if (payload.submeter) {
        await customFetch(`/api/almoxarifado/solicitacoes/${body.id}/submeter`, { method: "PUT" });
      }
      return body;
    },
    onSuccess: () => {
      toast({ title: "Solicitação criada com sucesso." });
      qc.invalidateQueries({ queryKey: ["portal-almoxarifado-me"] });
      setTab("minhas");
      setItensSelecionados([]);
      setObservacao("");
      setStep(1);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Erro desconhecido.";
      toast({ title: "Erro", description: msg, variant: "destructive" });
    },
  });

  const submeterMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/solicitacoes/${id}/submeter`, { method: "PUT" }),
    onSuccess: () => {
      toast({ title: "Solicitação submetida." });
      qc.invalidateQueries({ queryKey: ["portal-almoxarifado-me"] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Erro desconhecido.";
      toast({ title: "Erro", description: msg, variant: "destructive" });
    },
  });

  const cancelarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/almoxarifado/solicitacoes/${id}/cancelar`, { method: "PUT" }),
    onSuccess: () => {
      toast({ title: "Solicitação cancelada." });
      qc.invalidateQueries({ queryKey: ["portal-almoxarifado-me"] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Erro desconhecido.";
      toast({ title: "Erro", description: msg, variant: "destructive" });
    },
  });

  // ── Item selection helpers ───────────────────────────────────────────────────

  const adicionarItem = (item: ItemComSaldo) => {
    if (itensSelecionados.find((i) => i.itemId === item.id)) return;
    setItensSelecionados((prev) => [...prev, { itemId: item.id, nome: item.nome, quantidade: 1 }]);
  };

  const removerItem = (itemId: string) =>
    setItensSelecionados((prev) => prev.filter((i) => i.itemId !== itemId));

  const alterarQtd = (itemId: string, quantidade: number) =>
    setItensSelecionados((prev) =>
      prev.map((i) => (i.itemId === itemId ? { ...i, quantidade } : i))
    );

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Portal Almoxarifado</h1>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="minhas">Minhas Solicitações</TabsTrigger>
          <TabsTrigger value="nova">Nova Solicitação</TabsTrigger>
        </TabsList>

        {/* ── Tab: Minhas Solicitações ── */}
        <TabsContent value="minhas" className="space-y-3 mt-4">
          {minhasSols.length === 0 && (
            <p className="text-muted-foreground">Nenhuma solicitação encontrada.</p>
          )}

          {minhasSols.map((sol) => {
            const st = STATUS_LABELS[sol.status] ?? { label: sol.status, variant: "default" as const };
            return (
              <Card key={sol.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium">
                      Solicitação de{" "}
                      {new Date(sol.criadoEm).toLocaleDateString("pt-BR")}
                    </CardTitle>
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>
                </CardHeader>

                <CardContent className="text-sm space-y-2">
                  {sol.observacao && (
                    <p className="text-muted-foreground">{sol.observacao}</p>
                  )}
                  {sol.parecer && (
                    <p className="text-destructive">Parecer: {sol.parecer}</p>
                  )}

                  {/* Itens */}
                  {sol.itens.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5">
                      {sol.itens.map((item) => (
                        <li key={item.id}>
                          {item.itemNome} — {item.quantidadeSolicitada}{" "}
                          {item.unidadeMedida}
                          {item.quantidadeAtendida !== null &&
                            item.quantidadeAtendida !== item.quantidadeSolicitada && (
                              <span className="text-muted-foreground">
                                {" "}(atendido: {item.quantidadeAtendida})
                              </span>
                            )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Empréstimos */}
                  {sol.emprestimos.length > 0 && (
                    <div className="mt-1">
                      <p className="font-medium text-xs text-muted-foreground mb-1">
                        Empréstimos:
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {sol.emprestimos.map((emp) => (
                          <li key={emp.id}>
                            {emp.itemNome} × {emp.quantidade}
                            {emp.dataPrazoDevolucao && (
                              <span className="text-muted-foreground">
                                {" "}— devolver até{" "}
                                {new Date(emp.dataPrazoDevolucao).toLocaleDateString("pt-BR")}
                              </span>
                            )}
                            {emp.devolvido && (
                              <span className="text-green-800 dark:text-green-300 [.a11y-high-contrast_&]:text-green-300"> (devolvido)</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex gap-2 pt-1">
                    {sol.status === "rascunho" && (
                      <Button
                        size="sm"
                        onClick={() => submeterMutation.mutate(sol.id)}
                        disabled={submeterMutation.isPending}
                      >
                        Submeter
                      </Button>
                    )}
                    {["rascunho", "submetida"].includes(sol.status) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cancelarMutation.mutate(sol.id)}
                        disabled={cancelarMutation.isPending}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        {/* ── Tab: Nova Solicitação ── */}
        <TabsContent value="nova" className="mt-4">
          {step === 1 && (
            <div className="space-y-4">
              <Input
                placeholder="Buscar item..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />

              {categoriasFiltradas.map((cat) => (
                <div key={cat.id}>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                    {cat.nome}
                  </p>
                  <div className="grid gap-2">
                    {cat.itens.map((item) => {
                      const disponivel = Number(item.quantidadeDisponivel);
                      const selecionado = itensSelecionados.some((i) => i.itemId === item.id);
                      return (
                        <Card
                          key={item.id}
                          className={`cursor-pointer hover:bg-accent ${selecionado ? "border-primary" : ""}`}
                          onClick={() => disponivel > 0 && adicionarItem(item)}
                        >
                          <CardContent className="py-3 flex items-center justify-between">
                            <div>
                              <p className="font-medium">{item.nome}</p>
                              <p className="text-xs text-muted-foreground">
                                {item.tipo === "emprestavel" ? "Emprestável" : "Consumível"} ·{" "}
                                {item.unidadeMedida}
                              </p>
                            </div>
                            {disponivel > 0 ? (
                              <Badge variant={selecionado ? "default" : "outline"}>
                                {selecionado ? "Adicionado" : `+ Adicionar`}
                              </Badge>
                            ) : (
                              <Badge variant="secondary">Indisponível</Badge>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}

              {itensSelecionados.length > 0 && (
                <Button onClick={() => setStep(2)}>
                  Revisar ({itensSelecionados.length}{" "}
                  {itensSelecionados.length === 1 ? "item" : "itens"})
                </Button>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="font-semibold">Revisão dos itens</h2>

              <div className="space-y-2">
                {itensSelecionados.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex items-center gap-3 border rounded p-3"
                  >
                    <span className="flex-1">{item.nome}</span>
                    <Input
                      type="number"
                      min={1}
                      value={item.quantidade}
                      onChange={(e) => alterarQtd(item.itemId, Number(e.target.value))}
                      className="w-20"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removerItem(item.itemId)}
                    >
                      ✕
                    </Button>
                  </div>
                ))}
              </div>

              <Input
                placeholder="Observação (opcional)"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />

              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Voltar
                </Button>
                <Button
                  variant="outline"
                  disabled={criarMutation.isPending}
                  onClick={() =>
                    criarMutation.mutate({
                      observacao,
                      itens: itensSelecionados.map((i) => ({
                        itemId: i.itemId,
                        quantidadeSolicitada: i.quantidade,
                      })),
                      submeter: false,
                    })
                  }
                >
                  Salvar Rascunho
                </Button>
                <Button
                  disabled={criarMutation.isPending}
                  onClick={() =>
                    criarMutation.mutate({
                      observacao,
                      itens: itensSelecionados.map((i) => ({
                        itemId: i.itemId,
                        quantidadeSolicitada: i.quantidade,
                      })),
                      submeter: true,
                    })
                  }
                >
                  Submeter
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
