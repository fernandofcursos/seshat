import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useLocation } from "wouter";
import { setAuthErrorCallback } from "@workspace/api-client-react";
import { ehPaletaId, type PaletaId } from "@/lib/paleta-ids";
import { aplicarPaleta, gravarEspelho, limparEspelho } from "@/lib/paleta-vidro";

export type UsuarioDisciplina = {
  ofertaId: string;
  disciplinaId: string;
  disciplinaNome: string;
  cursoId: string;
  cursoNome: string;
  turnoId: string;
  turnoNome: string;
};
export type Role = { id: string; nome: string };

export type AuthUser = {
  id: string;
  nome: string | null;
  email: string;
  codigoAcesso: string;
  primeiroAcesso: boolean;
  roles: string[];
  allRoles: Role[];
  activeRoleId: string | null;
  permissions: string[];
  disciplinas: UsuarioDisciplina[];
  paleta: PaletaId | null;
};

type AuthCtx = {
  user: AuthUser | null;
  loading: boolean;
  refetch: () => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (roleId: string) => Promise<void>;
  escolherPaleta: (id: PaletaId | null) => Promise<boolean>;
};

const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: true,
  refetch: async () => {},
  logout: async () => {},
  switchRole: async () => {},
  escolherPaleta: async () => false,
});

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function limparPaleta() {
  aplicarPaleta(null);
  limparEspelho();
}

// Normaliza o que veio do servidor: id desconhecido/ausente vira null.
function normalizarUsuario(u: AuthUser): AuthUser {
  return { ...u, paleta: ehPaletaId(u.paleta) ? u.paleta : null };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [, setLocation] = useLocation();
  // Contador de escolhas: só a escolha mais recente pode fazer rollback.
  const escolhaSeq = useRef(0);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;

  const refetch = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${BASE}/api/auth/me`, {
        credentials: "include",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        setUser(normalizarUsuario(await res.json()));
      } else {
        limparPaleta();
        setUser(null);
      }
    } catch {
      limparPaleta();
      setUser(null);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch(`${BASE}/api/auth/logout`, { method: "POST", credentials: "include" });
    limparPaleta();
    setUser(null);
    setLocation("/login");
  }, [setLocation]);

  const switchRole = useCallback(async (roleId: string) => {
    const res = await fetch(`${BASE}/api/auth/switch-role`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roleId }),
    });
    if (res.ok) {
      const dados: AuthUser = await res.json();
      // a resposta de switch-role não traz a paleta: mantém a atual
      setUser((prev) => normalizarUsuario({ ...dados, paleta: prev?.paleta ?? null }));
    }
  }, []);

  const escolherPaleta = useCallback(
    async (id: PaletaId | null): Promise<boolean> => {
      const atual = userRef.current;
      if (!atual) return false;
      const usuarioId = atual.id;
      const anterior = atual.paleta;
      const seq = ++escolhaSeq.current;
      const definir = (paleta: PaletaId | null) =>
        setUser((u) => (u && u.id === usuarioId ? { ...u, paleta } : u));
      definir(id);
      let ok = false;
      try {
        const res = await fetch(`${BASE}/api/auth/me/paleta`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paleta: id }),
        });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (!ok && seq === escolhaSeq.current) definir(anterior);
      return ok;
    },
    [],
  );

  // Aplica a paleta (e o espelho) sempre que o usuário logado/paleta muda.
  const usuarioId = user?.id;
  const paletaUsuario = user?.paleta ?? null;
  useEffect(() => {
    if (!usuarioId) return;
    aplicarPaleta(paletaUsuario);
    gravarEspelho(usuarioId, paletaUsuario);
  }, [usuarioId, paletaUsuario]);

  useEffect(() => {
    refetch().finally(() => setLoading(false));
  }, [refetch]);

  useEffect(() => {
    setAuthErrorCallback(() => {
      limparPaleta();
      setUser(null);
      setLocation("/login");
    });
    return () => setAuthErrorCallback(null);
  }, [setLocation]);

  return (
    <AuthContext.Provider value={{ user, loading, refetch, logout, switchRole, escolherPaleta }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useHasPermission(...permissions: string[]): boolean {
  const { user } = useAuth();
  if (!user) return false;
  return permissions.every((p) => user.permissions.includes(p));
}

export function useHasRole(...roles: string[]): boolean {
  const { user } = useAuth();
  if (!user) return false;
  return roles.some((r) => user.roles.includes(r));
}
