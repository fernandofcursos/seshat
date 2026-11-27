import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, KeyRound, CheckCircle2, AlertCircle, UserPlus } from "lucide-react";

type Escola = {
  id: string;
  nome: string;
  sigla: string;
  cidade: string;
  uf: string;
  email: string | null;
  inep: string | null;
  cnpj: string | null;
  plano: string;
  ativo: boolean;
  signingPublicKey: string | null;
  criadoEm: string;
};

type EscolaForm = {
  nome: string;
  sigla: string;
  cidade: string;
  uf: string;
  email: string;
  inep: string;
  cnpj: string;
  plano: "basico" | "pro" | "enterprise";
};

const EMPTY_FORM: EscolaForm = { nome: "", sigla: "", cidade: "Brasília", uf: "DF", email: "", inep: "", cnpj: "", plano: "basico" };

function EscolaFormDialog({ open, onClose, escola }: { open: boolean; onClose: () => void; escola?: Escola }) {
  const [form, setForm] = useState<EscolaForm>(escola ? {
    nome: escola.nome, sigla: escola.sigla, cidade: escola.cidade, uf: escola.uf,
    email: escola.email ?? "", inep: escola.inep ?? "", cnpj: escola.cnpj ?? "", plano: escola.plano as EscolaForm["plano"],
  } : EMPTY_FORM);
  const { toast } = useToast();
  const qc = useQueryClient();

  const save = useMutation({
    mutationFn: (data: EscolaForm) => escola
      ? customFetch<Escola>(`/api/admin/escolas/${escola.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
      : customFetch<Escola>("/api/admin/escolas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-escolas"] });
      toast({ title: escola ? "Escola atualizada." : "Escola criada com sucesso!" });
      onClose();
    },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao salvar escola", variant: "destructive" }),
  });

  const f = (k: keyof EscolaForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(v => ({ ...v, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{escola ? "Editar Escola" : "Nova Escola"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 py-2">
          <div className="col-span-2 space-y-1">
            <Label>Nome *</Label>
            <Input value={form.nome} onChange={f("nome")} placeholder="Nome completo da escola" />
          </div>
          <div className="space-y-1">
            <Label>Sigla *</Label>
            <Input value={form.sigla} onChange={f("sigla")} placeholder="ETSM" maxLength={20} />
          </div>
          <div className="space-y-1">
            <Label>Plano</Label>
            <Select value={form.plano} onValueChange={v => setForm(f => ({ ...f, plano: v as EscolaForm["plano"] }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="basico">Básico</SelectItem>
                <SelectItem value="pro">Pro</SelectItem>
                <SelectItem value="enterprise">Enterprise</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Cidade</Label>
            <Input value={form.cidade} onChange={f("cidade")} placeholder="Brasília" />
          </div>
          <div className="space-y-1">
            <Label>UF</Label>
            <Input value={form.uf} onChange={f("uf")} placeholder="DF" maxLength={2} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label>E-mail</Label>
            <Input value={form.email} onChange={f("email")} placeholder="contato@escola.edu.br" type="email" />
          </div>
          <div className="space-y-1">
            <Label>INEP</Label>
            <Input value={form.inep} onChange={f("inep")} placeholder="12345678" maxLength={8} />
          </div>
          <div className="space-y-1">
            <Label>CNPJ</Label>
            <Input value={form.cnpj} onChange={f("cnpj")} placeholder="00000000000000" maxLength={14} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!form.nome || !form.sigla || save.isPending} onClick={() => save.mutate(form)}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CriarAdminDialog({ escola, open, onClose }: { escola: Escola; open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [resultado, setResultado] = useState<{ senhaGerada?: string; codigoAcesso?: string; criado?: boolean } | null>(null);

  const mutation = useMutation({
    mutationFn: () => customFetch<{ senhaGerada?: string; codigoAcesso?: string; criado?: boolean }>(
      `/api/admin/escolas/${escola.id}/admin`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, nome }) }
    ),
    onSuccess: (data) => {
      setResultado(data);
      toast({ title: data.criado ? "Administrador criado com sucesso!" : "Role atribuído ao usuário existente." });
    },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao criar administrador", variant: "destructive" }),
  });

  const handleClose = () => { setEmail(""); setNome(""); setResultado(null); onClose(); };

  return (
    <Dialog open={open} onOpenChange={v => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar Administrador — {escola.nome}</DialogTitle>
        </DialogHeader>
        {resultado ? (
          <div className="space-y-3">
            <p className="text-sm text-green-800 dark:text-green-300 font-medium">
              {resultado.criado ? "Conta criada com sucesso!" : "Role administrador_escola atribuído ao usuário."}
            </p>
            {resultado.senhaGerada && (
              <div className="space-y-2 p-3 bg-muted rounded-md text-sm">
                <p><strong>Código de acesso:</strong> {resultado.codigoAcesso}</p>
                <p><strong>Senha temporária:</strong> {resultado.senhaGerada}</p>
                <p className="text-xs text-muted-foreground">Salve estas credenciais — elas não serão exibidas novamente.</p>
              </div>
            )}
            <DialogFooter>
              <Button onClick={handleClose}>Fechar</Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>E-mail *</Label>
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@escola.edu.br" />
              </div>
              <div className="space-y-1">
                <Label>Nome</Label>
                <Input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome completo" />
              </div>
              <p className="text-xs text-muted-foreground">
                Se o e-mail já existir, o role <strong>administrador_escola</strong> será atribuído à conta existente. Caso contrário, uma nova conta será criada.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>Cancelar</Button>
              <Button disabled={!email || mutation.isPending} onClick={() => mutation.mutate()}>
                {mutation.isPending ? "Criando..." : "Criar Administrador"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EscolaCard({ escola }: { escola: Escola }) {
  const [showEdit, setShowEdit] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  const gerarChave = useMutation({
    mutationFn: () => customFetch(`/api/admin/escolas/${escola.id}/gerar-chave`, { method: "POST" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-escolas"] }); toast({ title: "Chaves Ed25519 geradas com sucesso!" }); },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao gerar chaves", variant: "destructive" }),
  });

  const del = useMutation({
    mutationFn: () => customFetch(`/api/admin/escolas/${escola.id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-escolas"] }); toast({ title: "Escola removida." }); },
    onError: (err: { message?: string }) => toast({ title: err?.message ?? "Erro ao remover escola", variant: "destructive" }),
  });

  return (
    <>
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">{escola.nome}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">{escola.sigla} · {escola.cidade}/{escola.uf}</p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <Badge variant={escola.ativo ? "default" : "secondary"}>{escola.ativo ? "Ativa" : "Inativa"}</Badge>
              <Badge variant="outline" className="text-xs capitalize">{escola.plano}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            {escola.signingPublicKey
              ? <><CheckCircle2 className="w-3.5 h-3.5 text-green-800 dark:text-green-300" /><span className="text-green-800 dark:text-green-300">Chaves JWT geradas</span></>
              : <><AlertCircle className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" /><span className="text-amber-800 dark:text-amber-300">Sem chaves JWT — login impossível</span></>
            }
          </div>
          {escola.email && <p className="text-xs text-muted-foreground">{escola.email}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowEdit(true)}>
              <Pencil className="w-3 h-3" />Editar
            </Button>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowAdmin(true)}>
              <UserPlus className="w-3 h-3" />Criar Admin
            </Button>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={gerarChave.isPending} onClick={() => gerarChave.mutate()}>
              <KeyRound className="w-3 h-3" />{escola.signingPublicKey ? "Rotacionar Chaves" : "Gerar Chaves JWT"}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-destructive hover:text-destructive">
                  <Trash2 className="w-3 h-3" />Remover
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remover escola?</AlertDialogTitle>
                  <AlertDialogDescription>Esta ação não pode ser desfeita. Todos os dados da escola "{escola.nome}" serão perdidos.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => del.mutate()}>Remover</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
      {showEdit && <EscolaFormDialog open={showEdit} onClose={() => setShowEdit(false)} escola={escola} />}
      {showAdmin && <CriarAdminDialog escola={escola} open={showAdmin} onClose={() => setShowAdmin(false)} />}
    </>
  );
}

export default function AdminEscolasPage() {
  const [showNova, setShowNova] = useState(false);
  const { data: escolas = [], isLoading, isError } = useQuery<Escola[]>({
    queryKey: ["admin-escolas"],
    queryFn: () => customFetch<Escola[]>("/api/admin/escolas"),
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-primary">Escolas</h1>
          <p className="text-muted-foreground mt-1 text-sm">Gerenciamento de tenants da plataforma.</p>
        </div>
        <Button onClick={() => setShowNova(true)} className="gap-2">
          <Plus className="w-4 h-4" />Nova Escola
        </Button>
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Carregando...</p>}
      {isError && <p className="text-destructive text-sm">Erro ao carregar escolas.</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {escolas.map(e => <EscolaCard key={e.id} escola={e} />)}
        {!isLoading && escolas.length === 0 && (
          <div className="col-span-2 border-2 border-dashed rounded-lg p-10 text-center text-muted-foreground">
            Nenhuma escola cadastrada.
          </div>
        )}
      </div>

      {showNova && <EscolaFormDialog open={showNova} onClose={() => setShowNova(false)} />}
    </div>
  );
}
