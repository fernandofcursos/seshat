import { useState } from "react";
import { Link } from "wouter";
import { Check, LogOut, Palette, User } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SecurityBar } from "@/components/security-bar";
import { SeletorPaleta } from "./seletor-paleta";

/** Menu do usuário na barra superior: perfil ativo, meu perfil, alternar perfil, sair. */
export function MenuUsuario() {
  const { user, logout, switchRole } = useAuth();
  const [paletaAberta, setPaletaAberta] = useState(false);
  if (!user) return null;

  const activeRole = user.allRoles?.find((r) => r.id === user.activeRoleId);
  const hasMultipleRoles = (user.allRoles?.length ?? 0) > 1;
  const displayName = user.nome || user.email || "";
  const avatarFallback = displayName.substring(0, 2).toUpperCase();

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Menu do usuário"
          className="vd-foco shrink-0 rounded-full"
        >
          <Avatar className="h-9 w-9">
            <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
              {avatarFallback}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          {user.nome && <p className="truncate text-sm font-medium">{user.nome}</p>}
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          {activeRole && (
            <p className="mt-1 text-xs text-muted-foreground">
              Perfil ativo: <span className="capitalize">{activeRole.nome}</span>
            </p>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href="/meu-perfil">
            <User className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Meu perfil
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setPaletaAberta(true)} className="cursor-pointer">
          <Palette className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          Paleta de cores
        </DropdownMenuItem>
        {hasMultipleRoles && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Alternar perfil
            </DropdownMenuLabel>
            {user.allRoles.map((role) => (
              <DropdownMenuItem
                key={role.id}
                onClick={() => switchRole(role.id)}
                className="flex cursor-pointer items-center justify-between capitalize"
              >
                <span>{role.nome}</span>
                {role.id === user.activeRoleId && <Check className="h-3.5 w-3.5 text-primary" />}
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <SecurityBar />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={logout}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          <LogOut className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <SeletorPaleta open={paletaAberta} onOpenChange={setPaletaAberta} />
    </>
  );
}
