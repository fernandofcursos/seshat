import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CameraCapture } from "@/components/camera-capture";
import { useUploadFotoUsuario } from "@workspace/api-client-react";
import { User, Save, Mail, Calendar, Camera } from "lucide-react";
import { useAuth } from "@/contexts/auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const api = (path: string, opts?: RequestInit) =>
  fetch(`${BASE}${path}`, { credentials: "include", ...opts });
const apiJson = (path: string, opts?: RequestInit) =>
  api(path, { headers: { "Content-Type": "application/json" }, ...opts });

type UsuarioPerfil = {
  id: string;
  nome: string | null;
  email: string;
  emailPendente?: boolean;
  dataNascimento: string | null;
  fotoUrl: string | null;
  /** false para estudante menor de 18 anos (não troca a própria foto). */
  podeAlterarFoto?: boolean;
};

const MSG_FOTO_MENOR = "Estudantes menores de 18 anos não podem alterar a foto.";

export default function MeuPerfilPage() {
  const { user, refetch: refetchAuth } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: perfil } = useQuery<UsuarioPerfil>({
    queryKey: ["meu-perfil", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const r = await api(`/api/usuarios/${user!.id}`);
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
  });

  const [email, setEmail] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");

  useEffect(() => {
    if (perfil) {
      setEmail(perfil.email ?? "");
      setDataNascimento(perfil.dataNascimento ?? "");
    }
  }, [perfil]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {};
      if (email.trim() && email.trim() !== perfil?.email) body.email = email.trim();
      if (dataNascimento && dataNascimento !== perfil?.dataNascimento) body.dataNascimento = dataNascimento || null;

      if (Object.keys(body).length === 0) return;

      const r = await apiJson(`/api/usuarios/${user!.id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d?.error ?? "Erro ao salvar perfil.");
      }
      return r.json();
    },
    onSuccess: () => {
      toast({ title: "Perfil atualizado com sucesso." });
      qc.invalidateQueries({ queryKey: ["meu-perfil"] });
      refetchAuth();
    },
    onError: (err: unknown) => {
      toast({
        title: "Erro ao salvar",
        description: err instanceof Error ? err.message : "Tente novamente.",
        variant: "destructive",
      });
    },
  });

  const [fotoAberta, setFotoAberta] = useState(false);
  const uploadFoto = useUploadFotoUsuario();
  // Evita envio duplo: o ref barra uma segunda captura antes de o isPending chegar no render
  const enviandoFoto = useRef(false);

  const enviarFoto = (fotoBase64: string) => {
    if (!user?.id || uploadFoto.isPending || enviandoFoto.current) return;
    enviandoFoto.current = true;
    uploadFoto.mutate(
      { id: user.id, data: { fotoBase64 } },
      {
        onSuccess: () => {
          toast({ title: "Foto atualizada" });
          qc.invalidateQueries({ queryKey: ["meu-perfil"] });
          setFotoAberta(false);
        },
        onError: (err: unknown) => {
          const msg = (err as { data?: { error?: string } } | null)?.data?.error;
          toast({
            title: "Erro ao salvar foto",
            description: msg ?? "Tente novamente.",
            variant: "destructive",
          });
        },
        onSettled: () => {
          enviandoFoto.current = false;
        },
      },
    );
  };

  const podeAlterarFoto = perfil?.podeAlterarFoto !== false;

  const initials = (perfil?.nome ?? user?.nome ?? "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "U";

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Meu Perfil</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Gerencie suas informações pessoais
        </p>
      </div>

      {/* Foto — o próprio usuário troca, exceto estudante menor de 18 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <User className="w-4 h-4" />
            Foto de Perfil
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar className="h-20 w-20 shrink-0">
              {perfil?.fotoUrl && <AvatarImage src={perfil.fotoUrl} alt={perfil.nome ?? ""} />}
              <AvatarFallback className="text-2xl font-bold bg-primary/10 text-primary">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-2">
              <p className="font-medium break-words">{perfil?.nome ?? user?.nome ?? "—"}</p>
              {perfil && (podeAlterarFoto ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setFotoAberta(true)}>
                  <Camera className="w-4 h-4 mr-2" aria-hidden="true" />
                  Alterar foto
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">{MSG_FOTO_MENOR}</p>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={fotoAberta && podeAlterarFoto} onOpenChange={setFotoAberta}>
        {fotoAberta && podeAlterarFoto && (
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Alterar foto de perfil</DialogTitle>
              <DialogDescription>Tire uma foto ou escolha uma imagem do dispositivo.</DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <CameraCapture
                onCapture={enviarFoto}
                onCancel={() => setFotoAberta(false)}
                initialImage={perfil?.fotoUrl}
                aspectRatio="1/1"
              />
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* Dados editáveis */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Informações de Contato</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              E-mail
            </Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              aria-describedby={perfil?.emailPendente ? "email-ajuda" : undefined}
            />
            {perfil?.emailPendente && (
              <p id="email-ajuda" className="text-xs text-muted-foreground">
                Seu e-mail ainda não foi cadastrado. Informe-o para receber avisos e recuperar a senha.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dataNascimento" className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Data de Nascimento
            </Label>
            <Input
              id="dataNascimento"
              type="date"
              value={dataNascimento}
              onChange={(e) => setDataNascimento(e.target.value)}
            />
          </div>

          <Button
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="w-full"
          >
            <Save className="w-4 h-4 mr-2" />
            {saveMut.isPending ? "Salvando…" : "Salvar Alterações"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
