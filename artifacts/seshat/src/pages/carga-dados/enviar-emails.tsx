// Carga de Dados → Enviar e-mails iniciais.
// Lista quem ainda não fez o primeiro acesso e envia código de acesso + senha provisória nova.
// A senha não é guardada nem exibida: o servidor gera uma nova no envio (LGPD / ISO 27001).
import { useState } from "react";
import { customFetch } from "@workspace/api-client-react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Mail, CheckCircle2 } from "lucide-react";
import { Paginacao } from "@/pages/usuarios/paginacao";

type Status = "nunca" | "enviado" | "falhou";
type Item = {
  usuarioId: string; nome: string | null; perfis: string[]; emailMascarado: string;
  codigoAcesso: string; status: Status; ultimoEnvioEm: string | null;
};
type Lista = { itens: Item[]; total: number; pagina: number; porPagina: number; perfis: string[] };
type Resultado = { enviados: number; ignorados: number; restantes: number; falhas: { usuarioId: string; motivo: string }[] };

const POR_PAGINA = 50;
const CHAVE = "credenciais-iniciais";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function rotuloStatus(i: Item) {
  if (i.status === "enviado") {
    const data = i.ultimoEnvioEm ? new Date(i.ultimoEnvioEm).toLocaleDateString("pt-BR") : "";
    return <Badge variant="secondary">Enviado em {data}</Badge>;
  }
  if (i.status === "falhou") return <Badge variant="destructive">Falhou</Badge>;
  return <Badge variant="outline">Nunca enviado</Badge>;
}

export default function EnviarEmailsIniciaisPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [perfil, setPerfil] = useState("");
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [todosDoFiltro, setTodosDoFiltro] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const params = new URLSearchParams({ pagina: String(pagina), porPagina: String(POR_PAGINA) });
  if (perfil) params.set("perfil", perfil);
  if (status) params.set("status", status);
  if (busca.trim()) params.set("busca", busca.trim());

  const { data, isLoading, isError } = useQuery({
    queryKey: [CHAVE, perfil, status, busca.trim(), pagina],
    queryFn: () => customFetch<Lista>(`/api/credenciais-iniciais?${params}`),
    placeholderData: keepPreviousData,
  });

  const mudarFiltro = (fn: () => void) => { fn(); setPagina(1); setMarcados(new Set()); setTodosDoFiltro(false); };
  const alternar = (id: string) => {
    setTodosDoFiltro(false);
    setMarcados((atual) => { const n = new Set(atual); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  const total = data?.total ?? 0;
  // "Todos" vale para o perfil inteiro (pendentes ainda não enviados): o servidor ignora busca e status.
  const podeTodos = !!perfil && !busca.trim() && !status && total > 0;
  const quantidade = todosDoFiltro ? total : marcados.size;

  async function enviar() {
    setConfirmando(false);
    setEnviando(true);
    try {
      const corpo = todosDoFiltro
        ? { perfil, somenteNaoEnviados: true }
        : { usuarioIds: [...marcados] };
      const r = await customFetch<Resultado>("/api/credenciais-iniciais/enviar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      // Só as contagens vão para a tela.
      setResultado({ enviados: r.enviados, ignorados: r.ignorados, restantes: r.restantes, falhas: r.falhas ?? [] });
      setMarcados(new Set());
      setTodosDoFiltro(false);
      await queryClient.invalidateQueries({ queryKey: [CHAVE] });
    } catch {
      toast({ title: "Não foi possível enviar os e-mails", variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-primary">Enviar e-mails iniciais</h1>
        <p className="text-muted-foreground mt-2">
          Envia o código de acesso e uma senha provisória a quem ainda não fez o primeiro acesso.
          A senha é gerada no momento do envio e não fica guardada.
        </p>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-wrap gap-3 items-end">
            <label className="text-sm space-y-1">
              <span className="block font-medium">Perfil</span>
              <select
                aria-label="Perfil" className="h-9 rounded-md border bg-background px-2 text-sm"
                value={perfil} onChange={(e) => mudarFiltro(() => setPerfil(e.target.value))}
              >
                <option value="">Todos</option>
                {(data?.perfis ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="text-sm space-y-1">
              <span className="block font-medium">Status</span>
              <select
                aria-label="Status" className="h-9 rounded-md border bg-background px-2 text-sm"
                value={status} onChange={(e) => mudarFiltro(() => setStatus(e.target.value))}
              >
                <option value="">Todos</option>
                <option value="nunca">Nunca enviado</option>
                <option value="enviado">Enviado</option>
                <option value="falhou">Falhou</option>
              </select>
            </label>
            <label className="text-sm space-y-1 flex-1 min-w-48">
              <span className="block font-medium">Buscar por nome</span>
              <Input aria-label="Buscar por nome" value={busca} onChange={(e) => mudarFiltro(() => setBusca(e.target.value))} />
            </label>
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            <Button
              type="button" variant="outline" disabled={!podeTodos && !todosDoFiltro}
              onClick={() => { setMarcados(new Set()); setTodosDoFiltro((v) => !v); }}
            >
              {todosDoFiltro ? "Limpar seleção" : "Selecionar todos do filtro"}
            </Button>
            <Button type="button" disabled={quantidade === 0 || enviando} onClick={() => setConfirmando(true)}>
              <Mail className="w-4 h-4 mr-1.5" />Enviar e-mails ({todosDoFiltro ? "todos" : quantidade})
            </Button>
            {!perfil && <span className="text-xs text-muted-foreground">Escolha um perfil para selecionar todos do filtro.</span>}
            {!!perfil && (!!busca.trim() || !!status) && (
              <span className="text-xs text-muted-foreground">Limpe a busca e o status para selecionar todos do perfil.</span>
            )}
          </div>

          {resultado && (
            <div role="status" className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950 dark:border-green-700 p-3 text-sm space-y-1">
              <div className="flex items-center gap-2 font-semibold text-green-800 dark:text-green-300">
                <CheckCircle2 className="w-4 h-4" />
                {plural(resultado.enviados, "enviado", "enviados")}
                {" · "}{plural(resultado.falhas.length, "falha", "falhas")}
                {" · "}{plural(resultado.ignorados, "ignorado", "ignorados")}
                {" · "}{plural(resultado.restantes, "restante", "restantes")}
              </div>
              {resultado.ignorados > 0 && <p className="text-xs">Ignorados já definiram a própria senha e não foram alterados.</p>}
              {resultado.restantes > 0 && <p className="text-xs">Há mais pendentes neste filtro: envie novamente para continuar.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : isError ? (
        <p className="text-destructive">Não foi possível carregar a lista.</p>
      ) : (data?.itens.length ?? 0) === 0 ? (
        <p className="text-muted-foreground">Nenhum usuário pendente neste filtro.</p>
      ) : (
        <Card>
          <CardContent className="pt-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="w-10 pb-2" />
                  <th className="pb-2">Nome</th><th className="pb-2">Perfil</th><th className="pb-2">E-mail</th>
                  <th className="pb-2">Código de acesso</th><th className="pb-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {data!.itens.map((i) => (
                  <tr key={i.usuarioId} className="border-b last:border-0">
                    <td className="py-2">
                      <Checkbox
                        aria-label={`Selecionar ${i.nome ?? "usuário"}`}
                        checked={todosDoFiltro || marcados.has(i.usuarioId)}
                        disabled={todosDoFiltro}
                        onCheckedChange={() => alternar(i.usuarioId)}
                      />
                    </td>
                    <td className="py-2">{i.nome}</td>
                    <td className="py-2">{i.perfis.join(", ")}</td>
                    <td className="py-2">{i.emailMascarado}</td>
                    <td className="py-2 font-mono">{i.codigoAcesso}</td>
                    <td className="py-2">{rotuloStatus(i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Paginacao pagina={pagina} porPagina={POR_PAGINA} total={total} onMudar={setPagina} />
          </CardContent>
        </Card>
      )}

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar e-mails iniciais?</AlertDialogTitle>
            <AlertDialogDescription>
              {todosDoFiltro
                ? `Serão geradas senhas novas para todos os pendentes do perfil ${perfil} que ainda não receberam o e-mail`
                : `Serão geradas senhas novas para ${plural(quantidade, "usuário", "usuários")}`}
              ; e-mails anteriores deixam de valer. Quem já definiu a própria senha não é alterado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={enviar}>Enviar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
