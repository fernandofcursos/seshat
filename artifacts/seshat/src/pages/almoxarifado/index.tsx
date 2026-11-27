import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SolicitacoesTab } from "./solicitacoes";
import { EmprestimosTab } from "./emprestimos";

export default function AlmoxarifadoDashboardPage() {
  const { data: solic = [] } = useQuery<any[]>({
    queryKey: ["almox-solicitacoes"],
    queryFn: () => customFetch<any[]>("/api/almoxarifado/solicitacoes"),
  });
  const { data: saldos = [] } = useQuery<any[]>({
    queryKey: ["almox-saldos"],
    queryFn: () => customFetch<any[]>("/api/almoxarifado/saldos"),
  });
  const { data: emprestimos = [] } = useQuery<any[]>({
    queryKey: ["almox-emprestimos"],
    queryFn: () => customFetch<any[]>("/api/almoxarifado/emprestimos"),
  });

  const pendentes = solic.filter((s) => s.status === "submetida");
  const separacao = solic.filter((s) => s.status === "em_separacao");
  const atrasados = emprestimos.filter((e) => e.status === "atrasado");
  const abaixoMinimo = saldos.filter((s) => s.alertaMinimo);

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Almoxarifado — Gestão</h1>

      <Tabs defaultValue="dashboard">
        <TabsList>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="solicitacoes">Solicitações</TabsTrigger>
          <TabsTrigger value="emprestimos">Empréstimos</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-4 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Pendentes aprovação</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{pendentes.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Em separação</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{separacao.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Empréstimos em atraso</CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-3xl font-bold ${atrasados.length > 0 ? "text-destructive" : ""}`}>
                  {atrasados.length}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Itens abaixo do mínimo</CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-3xl font-bold ${abaixoMinimo.length > 0 ? "text-amber-800 dark:text-amber-300 [.a11y-high-contrast_&]:text-amber-300" : ""}`}>
                  {abaixoMinimo.length}
                </p>
              </CardContent>
            </Card>
          </div>

          {atrasados.length > 0 && (
            <div>
              <h2 className="text-lg font-semibold mb-2">Empréstimos em atraso</h2>
              <div className="space-y-2">
                {atrasados.slice(0, 5).map((e: any) => (
                  <Card key={e.id}>
                    <CardContent className="py-3 flex items-center justify-between">
                      <div>
                        <p className="font-medium">{e.itemNome ?? "Empréstimo"}</p>
                        <p className="text-xs text-muted-foreground">
                          {e.solicitanteNome && `${e.solicitanteNome} · `}
                          Prazo: {new Date(e.dataPrazoDevolucao).toLocaleDateString("pt-BR")}
                        </p>
                      </div>
                      <Badge variant="destructive">Atrasado</Badge>
                    </CardContent>
                  </Card>
                ))}
                <Link href="/almoxarifado/emprestimos" className="text-sm text-primary">
                  Ver todos
                </Link>
              </div>
            </div>
          )}

          {pendentes.length > 0 && (
            <div>
              <h2 className="text-lg font-semibold mb-2">Solicitações pendentes</h2>
              <div className="space-y-2">
                {pendentes.slice(0, 5).map((s: any) => (
                  <Card key={s.id}>
                    <CardContent className="py-3 flex items-center justify-between">
                      <p className="text-sm">
                        Solicitação de {new Date(s.criadoEm).toLocaleDateString("pt-BR")}
                      </p>
                      <Badge>Aguardando</Badge>
                    </CardContent>
                  </Card>
                ))}
                <Link href="/almoxarifado/solicitacoes" className="text-sm text-primary">
                  Ver todas
                </Link>
              </div>
            </div>
          )}

          {abaixoMinimo.length > 0 && (
            <div>
              <h2 className="text-lg font-semibold mb-2">Itens abaixo do mínimo</h2>
              <div className="space-y-2">
                {abaixoMinimo.map((s: any) => (
                  <Card key={s.id}>
                    <CardContent className="py-3 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-sm">{s.itemNome ?? s.id}</p>
                        <p className="text-xs text-muted-foreground">
                          Disponível: {s.quantidadeDisponivel}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-amber-800 dark:text-amber-300 [.a11y-high-contrast_&]:text-amber-300 border-amber-600 dark:border-amber-500 [.a11y-high-contrast_&]:border-amber-500">
                        Estoque baixo
                      </Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="solicitacoes" className="mt-4">
          <SolicitacoesTab />
        </TabsContent>

        <TabsContent value="emprestimos" className="mt-4">
          <EmprestimosTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
