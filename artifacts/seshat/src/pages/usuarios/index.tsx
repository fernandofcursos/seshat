import { useState, useEffect, useRef } from "react";
import {
  useListUsuarios, useCreateUsuario, useUpdateUsuario, useDeleteUsuario,
  useUploadFotoUsuario, useListDisciplinas, useListRoles, useListRolesDisponiveis, useSetUsuarioRoles,
  useResetarSenhaUsuario, getListUsuariosQueryKey, useGetMe,
} from "@workspace/api-client-react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Paginacao } from "./paginacao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { UserCog, Plus, Trash2, Edit2, Lock, Copy, BookOpen, Camera, ShieldCheck, RefreshCw, AlertCircle, GraduationCap, Search, X, Users } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { CameraCapture } from "@/components/camera-capture";
import { copiarTexto } from "@/lib/copiar-texto";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type RoleSummary = { id: string; nome: string };
type DisciplinaOferta = { id: string; disciplinaId: string; cursoId: string; cursoNome: string; turnoId: string; turnoNome: string };
type EnrichedDisc = { id: string; nome: string; criadoEm: string; ofertas: DisciplinaOferta[] };
type UsuarioDisciplina = { ofertaId: string; disciplinaId: string; disciplinaNome: string; cursoId: string; cursoNome: string; turnoId: string; turnoNome: string };
type CursoSummary = { id: string; nome: string };
type ResponsavelSummary = { id: string; nome: string | null; codigoAcesso: string; email: string };

function ResponsaveisSelector({
  selected, onChange,
}: { selected: ResponsavelSummary[]; onChange: (v: ResponsavelSummary[]) => void }) {
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<ResponsavelSummary[]>([]);
  const [carregando, setCarregando] = useState(false);
  const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timerRef.current);
    if (!q.trim()) { setResultados([]); return; }
    timerRef.current = setTimeout(async () => {
      setCarregando(true);
      try {
        const res = await fetch(`${BASE}/api/usuarios/responsaveis?q=${encodeURIComponent(q)}`, { credentials: "include" });
        const data = await res.json();
        setResultados(Array.isArray(data) ? data : []);
      } catch { setResultados([]); }
      finally { setCarregando(false); }
    }, 300);
    return () => clearTimeout(timerRef.current);
  }, [q, BASE]);

  const toggle = (r: ResponsavelSummary) => {
    if (selected.find((s) => s.id === r.id)) {
      onChange(selected.filter((s) => s.id !== r.id));
    } else {
      onChange([...selected, r]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nome, código ou e-mail..."
          className="pl-8 text-sm"
        />
      </div>
      {carregando && <p className="text-xs text-muted-foreground px-1">Buscando...</p>}
      {resultados.length > 0 && (
        <div className="border rounded-lg divide-y max-h-40 overflow-y-auto">
          {resultados.map((r) => {
            const isSel = !!selected.find((s) => s.id === r.id);
            return (
              <label key={r.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted/50 select-none">
                <Checkbox checked={isSel} onCheckedChange={() => toggle(r)} />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{r.nome ?? "Sem nome"}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.codigoAcesso} · {r.email}</p>
                </div>
              </label>
            );
          })}
        </div>
      )}
      {q.trim() && !carregando && resultados.length === 0 && (
        <p className="text-xs text-muted-foreground px-1">Nenhum responsável encontrado.</p>
      )}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {selected.map((r) => (
            <span key={r.id} className="flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 rounded-full px-2 py-0.5 text-xs">
              {r.nome ?? r.codigoAcesso}
              <button type="button" onClick={() => toggle(r)} className="ml-0.5 hover:text-red-700 dark:hover:text-red-300">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
type Usuario = {
  id: string; nome: string | null; email: string; emailPendente?: boolean; codigoAcesso: string;
  dataNascimento: string | null;
  primeiroAcesso: boolean; fotoUrl: string | null;
  roles: RoleSummary[]; disciplinas: UsuarioDisciplina[];
  cursosCoordenados: CursoSummary[];
  criadoEm: string;
};

function getInitials(u: Pick<Usuario, "nome" | "email">) {
  if (u.nome?.trim()) {
    const parts = u.nome.trim().split(/\s+/);
    return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
  }
  const parts = (u.email.split("@")[0] ?? "").split(/[._\-]/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "U";
}

function DisciplinasModal({
  usuario, allDisciplinas, onClose,
}: { usuario: Usuario; allDisciplinas: EnrichedDisc[]; onClose: () => void }) {
  const [selected, setSelected] = useState<Set<string>>(new Set((usuario.disciplinas ?? []).map((d) => d.ofertaId)));
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const toggle = (id: string) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSelected(s);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BASE}/api/usuarios/${usuario.id}/disciplinas`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ disciplinaOfertaIds: [...selected] }),
      });
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
        toast({ title: "Disciplinas atualizadas" });
        onClose();
      } else {
        toast({ title: "Erro ao salvar disciplinas", variant: "destructive" });
      }
    } catch {
      toast({ title: "Erro de conexão", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const hasAnyOfertas = allDisciplinas.some((d) => d.ofertas.length > 0);

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Disciplinas de {usuario.nome ?? usuario.email}</DialogTitle></DialogHeader>
      <div className="space-y-4 max-h-80 overflow-y-auto py-2">
        {allDisciplinas.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">Nenhuma disciplina cadastrada.</p>
        ) : !hasAnyOfertas ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma disciplina possui cursos/turnos configurados. Configure-os na página de Disciplinas.
          </p>
        ) : (
          allDisciplinas.filter((d) => d.ofertas.length > 0).map((disc) => (
            <div key={disc.id}>
              <p className="text-sm font-semibold text-foreground mb-1.5 flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-violet-800 dark:text-violet-300" />{disc.nome}
              </p>
              <div className="space-y-1 pl-5">
                {disc.ofertas.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 cursor-pointer hover:bg-muted/50 rounded p-1.5 select-none">
                    <Checkbox checked={selected.has(o.id)} onCheckedChange={() => toggle(o.id)} />
                    <span className="text-sm">{o.cursoNome} / {o.turnoNome}</span>
                  </label>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
      <div className="flex gap-2 pt-2">
        <Button onClick={save} disabled={saving} className="flex-1">{saving ? "Salvando..." : "Salvar"}</Button>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
      </div>
    </DialogContent>
  );
}

function CursosModal({
  usuario, onClose,
}: { usuario: Usuario; onClose: () => void }) {
  const [allCursos, setAllCursos] = useState<CursoSummary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set((usuario.cursosCoordenados ?? []).map((c) => c.id)));
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

  useEffect(() => {
    fetch(`${BASE}/api/cursos`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setAllCursos(Array.isArray(data) ? data : []))
      .catch(() => setAllCursos([]));
  }, [BASE]);

  const toggle = (id: string) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSelected(s);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BASE}/api/usuarios/${usuario.id}/cursos`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ cursoIds: [...selected] }),
      });
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
        toast({ title: "Coordenações atualizadas" });
        onClose();
      } else {
        toast({ title: "Erro ao salvar coordenações", variant: "destructive" });
      }
    } catch {
      toast({ title: "Erro de conexão", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Coordenações de {usuario.nome ?? usuario.email}</DialogTitle></DialogHeader>
      <div className="space-y-2 max-h-72 overflow-y-auto py-2">
        {allCursos.length === 0
          ? <p className="text-sm text-muted-foreground text-center py-4">Nenhum curso cadastrado.</p>
          : allCursos.map((c) => (
            <label key={c.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer">
              <Checkbox checked={selected.has(c.id)} onCheckedChange={() => toggle(c.id)} />
              <span className="text-sm font-medium">{c.nome}</span>
            </label>
          ))}
      </div>
      <div className="flex gap-2 pt-2">
        <Button onClick={save} disabled={saving} className="flex-1">{saving ? "Salvando..." : "Salvar"}</Button>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
      </div>
    </DialogContent>
  );
}

function RolesModal({
  usuario, allRoles, onClose,
}: { usuario: Usuario; allRoles: RoleSummary[]; onClose: () => void }) {
  const [selected, setSelected] = useState<Set<string>>(new Set(usuario.roles.map((r) => r.id)));
  const setRoles = useSetUsuarioRoles();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const toggle = (id: string) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSelected(s);
  };

  const save = () => {
    setRoles.mutate(
      { id: usuario.id, data: { roleIds: [...selected] } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
          toast({ title: "Perfis atualizados" });
          onClose();
        },
        onError: () => toast({ title: "Erro ao salvar perfis", variant: "destructive" }),
      }
    );
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Perfis de {usuario.nome ?? usuario.email}</DialogTitle></DialogHeader>
      <div className="space-y-2 max-h-72 overflow-y-auto py-2">
        {allRoles.length === 0
          ? <p className="text-sm text-muted-foreground text-center py-4">Nenhum perfil cadastrado.</p>
          : allRoles.map((r) => (
            <label key={r.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer">
              <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} />
              <span className="text-sm font-medium capitalize">{r.nome}</span>
            </label>
          ))}
      </div>
      <div className="flex gap-2 pt-2">
        <Button onClick={save} disabled={setRoles.isPending} className="flex-1">
          {setRoles.isPending ? "Salvando..." : "Salvar"}
        </Button>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
      </div>
    </DialogContent>
  );
}

function FotoModal({
  usuario, onClose,
}: { usuario: Usuario; onClose: () => void }) {
  const uploadFoto = useUploadFotoUsuario();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleCapture = (base64Url: string) => {
    uploadFoto.mutate(
      { id: usuario.id, data: { fotoBase64: base64Url } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
          toast({ title: "Foto atualizada com sucesso" });
          onClose();
        },
        onError: () => toast({ title: "Erro ao salvar foto", variant: "destructive" }),
      }
    );
  };

  return (
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <DialogTitle>Foto de {usuario.nome ?? usuario.email}</DialogTitle>
      </DialogHeader>
      <div className="py-2">
        <CameraCapture
          onCapture={handleCapture}
          onCancel={onClose}
          initialImage={usuario.fotoUrl}
          aspectRatio="1/1"
        />
      </div>
    </DialogContent>
  );
}

function calcIdadeStr(d: string | null): number | null {
  if (!d) return null;
  const hoje = new Date();
  const nasc = new Date(d);
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

function EditarUsuarioModal({
  usuario, onClose,
}: { usuario: Usuario; onClose: () => void }) {
  const [nome, setNome] = useState(usuario.nome ?? "");
  const [email, setEmail] = useState(usuario.emailPendente ? "" : usuario.email);
  const [semEmailReset, setSemEmailReset] = useState(false);
  const [dataNascimento, setDataNascimento] = useState(usuario.dataNascimento ?? "");
  const [primeiroAcesso, setPrimeiroAcesso] = useState(usuario.primeiroAcesso);
  const [senhaReset, setSenhaReset] = useState<string | null>(null);
  const [responsaveisSelecionados, setResponsaveisSelecionados] = useState<ResponsavelSummary[]>([]);
  const [estudanteId, setEstudanteId] = useState<string | null>(null);
  const update = useUpdateUsuario();
  const resetarSenha = useResetarSenhaUsuario();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

  const isEstudante = usuario.roles.some((r) => r.nome === "estudante");
  const idadeAtual = calcIdadeStr(dataNascimento || null);

  // Carregar estudante vinculado e seus responsáveis quando for role estudante
  useEffect(() => {
    if (!isEstudante) return;
    fetch(`${BASE_URL}/api/estudantes?usuarioId=${usuario.id}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data: unknown) => {
        const list = Array.isArray(data) ? data : [];
        if (list.length === 0) return;
        const est = list[0] as { id: string };
        setEstudanteId(est.id);
        // Buscar responsáveis do estudante
        return fetch(`${BASE_URL}/api/estudantes/${est.id}`, { credentials: "include" })
          .then((r) => r.json())
          .then((d: unknown) => {
            const detail = d as { responsaveis?: ResponsavelSummary[] };
            setResponsaveisSelecionados(detail.responsaveis ?? []);
          });
      })
      .catch(() => {});
  }, [isEstudante, usuario.id, BASE_URL]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() && !usuario.emailPendente) return;

    // 1. Salvar dados básicos do usuário
    await new Promise<void>((resolve, reject) => {
      update.mutate(
        {
          id: usuario.id,
          data: {
            nome: nome.trim() || undefined,
            email: email.trim() || undefined,
            dataNascimento: dataNascimento || null,
            primeiroAcesso,
          },
        },
        { onSuccess: () => resolve(), onError: reject }
      );
    }).catch((err) => {
      const msg = (err as { data?: { error?: string } }).data?.error ?? "Erro ao atualizar usuário";
      toast({ title: msg, variant: "destructive" });
      return Promise.reject(err);
    });

    // 2. Se for estudante e tiver estudanteId, salvar responsáveis
    if (isEstudante && estudanteId !== null) {
      try {
        const res = await fetch(`${BASE_URL}/api/estudantes/${estudanteId}`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ responsavelIds: responsaveisSelecionados.map((r) => r.id) }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          toast({ title: (err as { error?: string }).error ?? "Erro ao salvar responsáveis", variant: "destructive" });
          return;
        }
      } catch {
        toast({ title: "Erro ao salvar responsáveis", variant: "destructive" });
        return;
      }
    }

    queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
    toast({ title: "Usuário atualizado" });
    onClose();
  };

  const handleResetSenha = () => {
    resetarSenha.mutate(
      { id: usuario.id },
      {
        onSuccess: (data) => {
          queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
          const d = data as unknown as { senhaGerada: string; semEmail?: boolean };
          setSenhaReset(d.senhaGerada);
          setSemEmailReset(d.semEmail === true);
          toast({ title: "Senha resetada com sucesso" });
        },
        onError: () => toast({ title: "Erro ao resetar senha", variant: "destructive" }),
      }
    );
  };

  return (
    <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Editar Usuário</DialogTitle>
      </DialogHeader>
      <form onSubmit={save} className="space-y-5 pt-1">
        <div className="space-y-1.5">
          <Label htmlFor="edit-nome">Nome</Label>
          <Input
            id="edit-nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome completo"
            className="bg-background"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-email">E-mail{!usuario.emailPendente && <> <span className="text-destructive">*</span></>}</Label>
          <Input
            id="edit-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@escola.edu.br"
            className="bg-background"
            required={!usuario.emailPendente}
            aria-describedby={usuario.emailPendente ? "edit-email-ajuda" : undefined}
          />
          {usuario.emailPendente && (
            <p id="edit-email-ajuda" className="text-xs text-muted-foreground">E-mail pendente — informe o e-mail real</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-nasc">Data de nascimento</Label>
          <Input
            id="edit-nasc"
            type="date"
            value={dataNascimento}
            onChange={(e) => setDataNascimento(e.target.value)}
            className="bg-background"
          />
          {idadeAtual !== null && (
            <p className="text-xs text-muted-foreground">{idadeAtual} anos</p>
          )}
        </div>

        {isEstudante && (
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-800 dark:text-indigo-300" />
              Pai / Responsável
              <span className="text-xs font-normal text-muted-foreground ml-1">(opcional)</span>
            </Label>
            {!estudanteId && (
              <p className="text-xs text-muted-foreground italic">
                Carregando vínculo do estudante...
              </p>
            )}
            <ResponsaveisSelector
              selected={responsaveisSelecionados}
              onChange={setResponsaveisSelecionados}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-sm">Código de Acesso</Label>
          <div className="flex items-center gap-2 px-3 py-2 rounded-md border bg-muted/30 text-sm font-mono text-muted-foreground">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{usuario.codigoAcesso}</span>
            <span className="text-xs text-muted-foreground ml-1">(gerado automaticamente, não editável)</span>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border px-4 py-3 bg-muted/10">
          <div>
            <p className="text-sm font-medium">Primeiro acesso</p>
            <p className="text-xs text-muted-foreground">Se ativado, o usuário será forçado a redefinir a senha no próximo login.</p>
          </div>
          <Switch checked={primeiroAcesso} onCheckedChange={setPrimeiroAcesso} />
        </div>

        <Separator />

        <div className="space-y-2">
          <Label className="text-sm">Resetar Senha</Label>
          <p className="text-xs text-muted-foreground">Gera uma nova senha provisória{usuario.emailPendente ? "" : " e a envia por e-mail ao usuário"}. O flag "primeiro acesso" será ativado automaticamente.</p>
          {senhaReset ? (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-700">
              <AlertCircle className="w-4 h-4 text-amber-800 dark:text-amber-300 shrink-0" />
              <div>
                <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">Nova senha provisória (anote agora):</p>
                <p className="font-mono font-bold text-amber-900 dark:text-amber-100">{senhaReset}</p>
                {semEmailReset && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">Usuário sem e-mail: entregue o código de acesso e esta senha pessoalmente.</p>
                )}
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full border-destructive/40 text-destructive hover:bg-destructive/5"
              onClick={handleResetSenha}
              disabled={resetarSenha.isPending}
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              {resetarSenha.isPending ? "Resetando..." : "Resetar Senha"}
            </Button>
          )}
        </div>

        <div className="flex gap-2 pt-1">
          <Button type="submit" disabled={(!email.trim() && !usuario.emailPendente) || update.isPending} className="flex-1">
            {update.isPending ? "Salvando..." : "Salvar Alterações"}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </DialogContent>
  );
}

function UsuarioRow({
  usuario, allRoles, allDisciplinas, onDelete, currentUserId,
}: { usuario: Usuario; allRoles: RoleSummary[]; allDisciplinas: EnrichedDisc[]; onDelete: (id: string) => void; currentUserId?: string }) {
  const [showEdit, setShowEdit] = useState(false);
  const [showDisc, setShowDisc] = useState(false);
  const [showRoles, setShowRoles] = useState(false);
  const [showFoto, setShowFoto] = useState(false);
  const [showCursos, setShowCursos] = useState(false);
  const isCoordenador = usuario.roles.some((r) => r.nome === "coordenador");
  const { toast } = useToast();

  const copyCode = async () => {
    const ok = await copiarTexto(usuario.codigoAcesso);
    toast(ok ? { title: "Código copiado!" } : { title: "Não foi possível copiar. Selecione o código e copie manualmente.", variant: "destructive" });
  };

  return (
    <div className="flex items-center gap-3 p-4 rounded-lg border bg-card hover:border-primary/30 transition-colors shadow-sm">
      <div className="relative shrink-0 group cursor-pointer" onClick={() => setShowFoto(true)}>
        <Avatar className="h-10 w-10">
          {usuario.fotoUrl && <AvatarImage src={usuario.fotoUrl} alt={usuario.nome ?? usuario.email} className="object-cover" />}
          <AvatarFallback className="text-sm bg-primary/10 text-primary font-semibold">{getInitials(usuario)}</AvatarFallback>
        </Avatar>
        <div className="absolute inset-0 bg-[rgb(0_0_0/0.4)] rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <Camera className="w-3.5 h-3.5 text-white" />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {usuario.nome && <span className="font-semibold text-sm">{usuario.nome}</span>}
          <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
          {usuario.emailPendente ? (
            <Badge variant="outline" className="text-xs whitespace-normal min-w-0">E-mail pendente</Badge>
          ) : (
            <span className={`text-sm truncate ${usuario.nome ? "text-muted-foreground" : "font-medium"}`}>{usuario.email}</span>
          )}
          <button onClick={copyCode} className="inline-flex items-center gap-1 font-mono text-xs bg-muted px-2 py-0.5 rounded hover:bg-muted/80 transition-colors">
            <Copy className="w-3 h-3" />{usuario.codigoAcesso}
          </button>
          {usuario.dataNascimento && (
            <span className="text-xs text-muted-foreground">
              {calcIdadeStr(usuario.dataNascimento)} anos
            </span>
          )}
          {usuario.primeiroAcesso && <span className="text-xs bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 px-1.5 py-0.5 rounded-full font-medium">1º acesso</span>}
        </div>
        <div className="flex flex-wrap gap-1 mt-1">
          {usuario.roles.map((r) => (
            <Badge key={r.id} variant="secondary" className="text-xs capitalize">{r.nome}</Badge>
          ))}
          {(usuario.disciplinas?.length ?? 0) > 0 && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <BookOpen className="w-3 h-3" />
              {[...new Set((usuario.disciplinas ?? []).map((d) => d.disciplinaNome))].join(", ")}
            </span>
          )}
          {(usuario.cursosCoordenados?.length ?? 0) > 0 && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <GraduationCap className="w-3 h-3" />
              {(usuario.cursosCoordenados ?? []).map((c) => c.nome).join(", ")}
            </span>
          )}
        </div>
      </div>

      <div className="flex gap-1 shrink-0">
        <Button variant="ghost" size="icon" className="h-8 w-8" title="Foto de perfil" onClick={() => setShowFoto(true)}>
          <Camera className="w-4 h-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" title="Perfis" onClick={() => setShowRoles(true)}>
          <ShieldCheck className="w-4 h-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" title="Disciplinas" onClick={() => setShowDisc(true)}>
          <BookOpen className="w-4 h-4 text-muted-foreground" />
        </Button>
        {isCoordenador && (
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Coordenações" onClick={() => setShowCursos(true)}>
            <GraduationCap className="w-4 h-4 text-muted-foreground" />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar" onClick={() => setShowEdit(true)}>
          <Edit2 className="w-4 h-4 text-muted-foreground" />
        </Button>
        {usuario.id !== currentUserId && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"><Trash2 className="w-4 h-4" /></Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir usuário?</AlertDialogTitle>
                <AlertDialogDescription>O usuário {usuario.nome ?? usuario.email} será permanentemente excluído.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => onDelete(usuario.id)} className="bg-destructive hover:bg-destructive/90">Excluir</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        {showEdit && <EditarUsuarioModal usuario={usuario} onClose={() => setShowEdit(false)} />}
      </Dialog>
      <Dialog open={showRoles} onOpenChange={setShowRoles}>
        {showRoles && <RolesModal usuario={usuario} allRoles={allRoles} onClose={() => setShowRoles(false)} />}
      </Dialog>
      <Dialog open={showDisc} onOpenChange={setShowDisc}>
        {showDisc && <DisciplinasModal usuario={usuario} allDisciplinas={allDisciplinas} onClose={() => setShowDisc(false)} />}
      </Dialog>
      <Dialog open={showFoto} onOpenChange={setShowFoto}>
        {showFoto && <FotoModal usuario={usuario} onClose={() => setShowFoto(false)} />}
      </Dialog>
      <Dialog open={showCursos} onOpenChange={setShowCursos}>
        {showCursos && <CursosModal usuario={usuario} onClose={() => setShowCursos(false)} />}
      </Dialog>
    </div>
  );
}

function NovoUsuarioModal({
  allRoles, allDisciplinas, onClose,
}: { allRoles: RoleSummary[]; allDisciplinas: EnrichedDisc[]; onClose: () => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [roleIds, setRoleIds] = useState<Set<string>>(new Set());
  const [disciplinaOfertaIds, setDisciplinaOfertaIds] = useState<Set<string>>(new Set());
  const [cursoIds, setCursoIds] = useState<Set<string>>(new Set());
  const [responsaveisSelecionados, setResponsaveisSelecionados] = useState<ResponsavelSummary[]>([]);
  const [allCursos, setAllCursos] = useState<CursoSummary[]>([]);
  const create = useCreateUsuario();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [createdCreds, setCreatedCreds] = useState<{ nome: string | null; email: string; codigo: string; senha: string } | null>(null);
  const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

  const roleCoordId = allRoles.find((r) => r.nome === "coordenador")?.id;
  const temCoordenador = roleCoordId ? roleIds.has(roleCoordId) : false;

  useEffect(() => {
    if (temCoordenador && allCursos.length === 0) {
      fetch(`${BASE}/api/cursos`, { credentials: "include" })
        .then((r) => r.json())
        .then((data) => setAllCursos(Array.isArray(data) ? data : []))
        .catch(() => {});
    }
  }, [temCoordenador, BASE, allCursos.length]);

  const roleEstudanteId = allRoles.find((r) => r.nome === "estudante")?.id;
  const temEstudante = roleEstudanteId ? roleIds.has(roleEstudanteId) : false;

  const calcIdade = (d: string) => {
    if (!d) return null;
    const hoje = new Date();
    const nasc = new Date(d);
    let idade = hoje.getFullYear() - nasc.getFullYear();
    const m = hoje.getMonth() - nasc.getMonth();
    if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
    return idade;
  };

  const idadeAtual = dataNascimento ? calcIdade(dataNascimento) : null;
  const ehMenorEstudante = temEstudante && idadeAtual !== null && idadeAtual < 18;

  const toggleRole = (id: string) => {
    const s = new Set(roleIds);
    if (s.has(id)) {
      s.delete(id);
    } else {
      // Se está selecionando estudante e usuário é menor, limpa outros roles
      if (id === roleEstudanteId && idadeAtual !== null && idadeAtual < 18) {
        s.clear();
      }
      // Se já tem estudante (menor) e tenta adicionar outro role, bloqueia
      if (ehMenorEstudante && id !== roleEstudanteId) return;
      s.add(id);
    }
    setRoleIds(s);
  };

  const toggleDisc = (id: string) => {
    const s = new Set(disciplinaOfertaIds);
    if (s.has(id)) s.delete(id); else s.add(id);
    setDisciplinaOfertaIds(s);
  };

  const toggleCurso = (id: string) => {
    const s = new Set(cursoIds);
    if (s.has(id)) s.delete(id); else s.add(id);
    setCursoIds(s);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    create.mutate(
      {
        data: {
          nome: nome.trim() || undefined,
          email: email.trim(),
          dataNascimento: dataNascimento || undefined,
          roleIds: [...roleIds],
          disciplinaOfertaIds: [...disciplinaOfertaIds],
          cursoIds: temCoordenador ? [...cursoIds] : [],
          responsavelIds: temEstudante ? responsaveisSelecionados.map((r) => r.id) : [],
        } as import("@workspace/api-client-react").UsuarioInput,
      },
      {
        onSuccess: (data) => {
          queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() });
          const d = data as unknown as { usuario: Usuario; senhaGerada: string };
          setCreatedCreds({ nome: d.usuario.nome, email: d.usuario.email, codigo: d.usuario.codigoAcesso, senha: d.senhaGerada });
        },
        onError: (err) => {
          const msg = (err as { data?: { error?: string } }).data?.error ?? "Erro ao criar usuário";
          toast({ title: msg, variant: "destructive" });
        },
      }
    );
  };

  if (createdCreds) {
    return (
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Usuário criado com sucesso</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Anote as credenciais abaixo — a senha não será exibida novamente.
            {createdCreds.nome && <> Um e-mail foi enviado para <strong>{createdCreds.email}</strong>.</>}
          </p>
          <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-700 rounded-lg p-4 space-y-3">
            {createdCreds.nome && (
              <div>
                <p className="text-xs text-amber-800 dark:text-amber-300 font-medium mb-0.5">Nome</p>
                <p className="font-semibold text-amber-900 dark:text-amber-100">{createdCreds.nome}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-amber-800 dark:text-amber-300 font-medium mb-0.5">E-mail</p>
              <p className="font-mono text-sm text-amber-900 dark:text-amber-100">{createdCreds.email}</p>
            </div>
            <div>
              <p className="text-xs text-amber-800 dark:text-amber-300 font-medium mb-0.5">Código de Acesso</p>
              <p className="font-mono text-xl font-bold text-amber-900 dark:text-amber-100 tracking-widest">{createdCreds.codigo}</p>
            </div>
            <div>
              <p className="text-xs text-amber-800 dark:text-amber-300 font-medium mb-0.5">Senha Provisória</p>
              <p className="font-mono text-xl font-bold text-amber-900 dark:text-amber-100">{createdCreds.senha}</p>
            </div>
          </div>
          <Button className="w-full" onClick={onClose}>Fechar</Button>
        </div>
      </DialogContent>
    );
  }

  return (
    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Novo Usuário</DialogTitle></DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-5 pt-1">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="novo-nome">Nome</Label>
            <Input
              id="novo-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo"
              className="bg-background"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="novo-email">E-mail <span className="text-destructive">*</span></Label>
            <Input
              id="novo-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@escola.edu.br"
              className="bg-background"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="novo-nasc">
            Data de nascimento
            {temEstudante && <span className="text-destructive ml-1">*</span>}
          </Label>
          <Input
            id="novo-nasc"
            type="date"
            value={dataNascimento}
            onChange={(e) => setDataNascimento(e.target.value)}
            className="bg-background"
            required={temEstudante}
          />
          {idadeAtual !== null && (
            <p className="text-xs text-muted-foreground">{idadeAtual} anos</p>
          )}
        </div>

        <div className="space-y-2">
          <Label>Perfil(s)</Label>
          {ehMenorEstudante && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-700 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-800 dark:text-amber-300" />
              Usuário menor de 18 anos com perfil <strong>estudante</strong> não pode ter outros perfis combinados.
            </div>
          )}
          {allRoles.length === 0
            ? <p className="text-sm text-muted-foreground">Nenhum perfil cadastrado.</p>
            : <div className="grid grid-cols-2 gap-2">
                {allRoles.map((r) => {
                  const bloqueado = ehMenorEstudante && r.id !== roleEstudanteId;
                  return (
                    <label
                      key={r.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border select-none transition-colors ${bloqueado ? "opacity-40 cursor-not-allowed" : "hover:bg-muted/50 cursor-pointer"}`}
                    >
                      <Checkbox
                        checked={roleIds.has(r.id)}
                        onCheckedChange={() => !bloqueado && toggleRole(r.id)}
                        disabled={bloqueado}
                      />
                      <span className="text-sm capitalize">{r.nome}</span>
                    </label>
                  );
                })}
              </div>
          }
        </div>

        {temEstudante && (
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-800 dark:text-indigo-300" />
              Pai / Responsável
              <span className="text-xs font-normal text-muted-foreground ml-1">(opcional)</span>
            </Label>
            <ResponsaveisSelector
              selected={responsaveisSelecionados}
              onChange={setResponsaveisSelecionados}
            />
          </div>
        )}

        {allDisciplinas.some((d) => d.ofertas.length > 0) && (
          <div className="space-y-2">
            <Label>Disciplina(s)</Label>
            <div className="space-y-3 max-h-48 overflow-y-auto pr-1 border rounded-lg p-3 bg-muted/10">
              {allDisciplinas.filter((d) => d.ofertas.length > 0).map((disc) => (
                <div key={disc.id}>
                  <p className="text-xs font-semibold text-foreground mb-1 flex items-center gap-1.5">
                    <BookOpen className="w-3 h-3 text-violet-800 dark:text-violet-300" />{disc.nome}
                  </p>
                  <div className="grid grid-cols-2 gap-1 pl-4">
                    {disc.ofertas.map((o) => (
                      <label key={o.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-muted/50 cursor-pointer select-none">
                        <Checkbox checked={disciplinaOfertaIds.has(o.id)} onCheckedChange={() => toggleDisc(o.id)} />
                        <span className="text-xs">{o.cursoNome} / {o.turnoNome}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {temCoordenador && (
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5"><GraduationCap className="w-3.5 h-3.5 text-violet-800 dark:text-violet-300" />Curso(s) que coordena</Label>
            {allCursos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Carregando cursos...</p>
            ) : (
              <div className="space-y-1 max-h-36 overflow-y-auto border rounded-lg p-3 bg-muted/10">
                {allCursos.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-muted/50 cursor-pointer select-none">
                    <Checkbox checked={cursoIds.has(c.id)} onCheckedChange={() => toggleCurso(c.id)} />
                    <span className="text-sm">{c.nome}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Lock className="w-3 h-3" />Uma senha aleatória será gerada e enviada por e-mail ao usuário.
        </p>

        <div className="flex gap-2 pt-1">
          <Button type="submit" disabled={!email.trim() || create.isPending} className="flex-1">
            {create.isPending ? "Criando..." : "Criar Usuário"}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </DialogContent>
  );
}

const POR_PAGINA = 20;
const DEBOUNCE_BUSCA_MS = 300;

export default function UsuariosPage() {
  const [showNovoModal, setShowNovoModal] = useState(false);
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [soPendentes, setSoPendentes] = useState(false);

  // Debounce da busca; um termo novo sempre recomeça da página 1.
  useEffect(() => {
    const termo = buscaDigitada.trim();
    if (termo === busca) return;
    const t = setTimeout(() => { setBusca(termo); setPagina(1); }, DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
  }, [buscaDigitada, busca]);

  const params = { busca: busca || undefined, ...(soPendentes ? { emailPendente: "true" as const } : {}), pagina, porPagina: POR_PAGINA };
  const { data: paginaUsuarios, isLoading, isError, isPlaceholderData } = useListUsuarios(params, {
    query: { queryKey: getListUsuariosQueryKey(params), placeholderData: keepPreviousData },
  });
  const usuarios = paginaUsuarios?.itens;
  const total = paginaUsuarios?.total ?? 0;

  // Página ficou vazia (ex.: excluído o último item da última página): vai para a última que existe.
  useEffect(() => {
    if (!paginaUsuarios || isPlaceholderData) return;
    if (paginaUsuarios.itens.length === 0 && pagina > 1) {
      setPagina(Math.max(1, Math.ceil(paginaUsuarios.total / POR_PAGINA)));
    }
  }, [paginaUsuarios, isPlaceholderData, pagina]);
  const { data: roles } = useListRolesDisponiveis();
  const { data: disciplinas } = useListDisciplinas();
  const { data: me } = useGetMe();
  const del = useDeleteUsuario();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleDelete = (id: string) => {
    del.mutate({ id }, {
      onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListUsuariosQueryKey() }); toast({ title: "Usuário excluído" }); },
      onError: () => toast({ title: "Erro ao excluir usuário", variant: "destructive" }),
    });
  };

  const ROLES_PRIVILEGIADOS = ["super_admin", "administrador_escola"];
  const allRoles: RoleSummary[] = (roles ?? [])
    .filter((r) => !ROLES_PRIVILEGIADOS.includes(r.nome))
    .map((r) => ({ id: r.id, nome: r.nome }));
  const allDisciplinas: EnrichedDisc[] = (disciplinas ?? []) as unknown as EnrichedDisc[];

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-primary">Usuários</h1>
          <p className="text-muted-foreground mt-2">Gerencie os usuários do sistema. E-mails criptografados com AES-256.</p>
        </div>
        <Button onClick={() => setShowNovoModal(true)} className="shrink-0">
          <Plus className="w-4 h-4 mr-2" />Novo Usuário
        </Button>
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="usuarios-busca" className="sr-only">Buscar por nome</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="usuarios-busca"
              type="search"
              placeholder="Buscar por nome"
              autoComplete="off"
              maxLength={100}
              value={buscaDigitada}
              onChange={(e) => setBuscaDigitada(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="usuarios-so-pendentes"
            className="vd-foco"
            checked={soPendentes}
            onCheckedChange={(v) => { setSoPendentes(v); setPagina(1); }}
          />
          <Label htmlFor="usuarios-so-pendentes" className="text-sm cursor-pointer">Só e-mail pendente</Label>
        </div>
        {isLoading ? (
          <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : isError ? (
          <div className="text-center py-12 border border-dashed rounded-lg bg-card">
            <AlertCircle className="w-12 h-12 text-destructive opacity-40 mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">Erro ao carregar usuários.</p>
            <p className="text-sm text-muted-foreground mt-1">Verifique a conexão com o servidor.</p>
          </div>
        ) : total === 0 && soPendentes ? (
          <div className="text-center py-12 border border-dashed rounded-lg bg-card">
            <Search className="w-12 h-12 text-muted-foreground opacity-30 mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">Nenhum usuário com e-mail pendente.</p>
          </div>
        ) : total === 0 && busca ? (
          <div className="text-center py-12 border border-dashed rounded-lg bg-card">
            <Search className="w-12 h-12 text-muted-foreground opacity-30 mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">Nenhum usuário encontrado para “{busca}”.</p>
          </div>
        ) : total === 0 ? (
          <div className="text-center py-12 border border-dashed rounded-lg bg-card">
            <UserCog className="w-12 h-12 text-muted-foreground opacity-30 mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">Nenhum usuário cadastrado.</p>
            <Button className="mt-4" onClick={() => setShowNovoModal(true)}>
              <Plus className="w-4 h-4 mr-2" />Criar primeiro usuário
            </Button>
          </div>
        ) : (
          <>
            <div data-testid="lista-usuarios" aria-busy={isPlaceholderData} className="space-y-3">
              {(usuarios as unknown as Usuario[] | undefined)?.map((u) => (
                <UsuarioRow key={u.id} usuario={u} allRoles={allRoles} allDisciplinas={allDisciplinas} onDelete={handleDelete} currentUserId={me?.id} />
              ))}
            </div>
            <Paginacao pagina={pagina} porPagina={POR_PAGINA} total={total} onMudar={setPagina} carregando={isPlaceholderData} />
          </>
        )}
      </div>

      <Dialog open={showNovoModal} onOpenChange={setShowNovoModal}>
        {showNovoModal && (
          <NovoUsuarioModal
            allRoles={allRoles}
            allDisciplinas={allDisciplinas}
            onClose={() => setShowNovoModal(false)}
          />
        )}
      </Dialog>
    </div>
  );
}
