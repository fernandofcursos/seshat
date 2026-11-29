import {
  Grid, Users, Building, Clock, BookOpen, Upload,
  AlertTriangle, Tag, UserCog, ShieldCheck,
  GraduationCap, FileText,
  Wrench, Layers, School, Lock, Shield, ClipboardList, KeyRound,
  Crown, Building2, Mail, CreditCard, CalendarDays, CalendarRange, Bell, HeartHandshake,
  BarChart2, QrCode, Package, ArrowLeftRight, ShoppingCart, User,
} from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/auth";

export type NavItem = { name: string; href: string; icon: React.ElementType };
export type NavGroup = {
  label: string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
  items: NavItem[];
  subGroups?: { label: string; icon: React.ElementType; items: NavItem[] }[];
};

const nav = (name: string, href: string, Icon: React.ElementType): NavItem => ({ name, href, icon: Icon });

export function useNavGroups() {
  const [location] = useLocation();
  const { user } = useAuth();
  const perms = new Set(user?.permissions ?? []);
  const hasAny = (...ps: string[]) => ps.some((p) => perms.has(p));

  const isEstudante = (user?.roles ?? []).includes("estudante");
  const isPaiResponsavel = (user?.roles ?? []).includes("pai_responsavel");
  const isProfessor = (user?.roles ?? []).includes("professor");
  // Admin vê todos os portais para teste e ajuste
  const isAdmin = hasAny("usuarios:manage", "roles:manage");
  const isSuperAdmin = hasAny("admin-escolas:manage");

  const canManageCursos = hasAny("cursos:manage");
  const canManageTurnos = hasAny("turnos:manage");
  const canManageTurmas = hasAny("turmas:manage");
  const canManageDisciplinas = hasAny("disciplinas:manage");
  const canManageHorarios = hasAny("horarios:manage");
  const canManageCalendario = hasAny("calendario:manage");
  const canManageGeral = canManageCursos || canManageTurnos || canManageTurmas;
  const canImport = hasAny("import:execute");
  const canEnviarCredenciais = hasAny("credenciais:enviar");
  const canManageUsuarios = hasAny("usuarios:manage");
  const canManageRoles = hasAny("roles:manage");
  // Estudante e pai/responsável nunca veem o carômetro administrativo
  const canViewCarometro = hasAny("carometro:view") && !isEstudante && !isPaiResponsavel;
  const canViewEstudantes = hasAny("estudantes:view", "estudantes:manage");
  const canManageEstudantes = hasAny("estudantes:manage");
  const canManageCarteiras  = hasAny("estudantes:manage");
  const canLeituraQr        = hasAny("carteiras:verificar");
  const canViewOcorrencias = hasAny("ocorrencias:view", "ocorrencias:create");
  const canManageTiposOcorrencias = hasAny("tipos-ocorrencias:manage");
  const canManageAvisos = hasAny("avisos:manage");
  const canCreateRequerimentos = hasAny("requerimentos:create") || isPaiResponsavel || isEstudante;
  const canManageRequerimentos = hasAny("requerimentos:manage") || (user?.roles ?? []).some(r => ["secretaria", "supervisao_pedagogica"].includes(r));
  const canManageTiposRequerimentos = hasAny("roles:manage");

  const isActive = (href: string) =>
    href === "/" ? location === "/" : location.startsWith(href);

  // Verifica se o usuário é exclusivamente de portal (não admin)
  const hasPortalRole = isEstudante || isPaiResponsavel || isProfessor ||
    (user?.roles ?? []).some(r => ["coordenador", "equipe_gestora", "secretaria"].includes(r));
  const isPortalOnlyUser = hasPortalRole && !isAdmin && !isSuperAdmin;

  // URL de home para cada perfil de portal (o "Início" fixo aponta aqui)
  const portalHomeUrl = isEstudante ? "/portal"
    : isPaiResponsavel ? "/portal-responsavel"
    : isProfessor ? "/portal-professor"
    : (user?.roles ?? []).includes("coordenador") ? "/portal-coordenador"
    : (user?.roles ?? []).includes("equipe_gestora") ? "/portal-gestora"
    : (user?.roles ?? []).includes("secretaria") ? "/portal-secretaria"
    : "/";

  // Itens de serviço compartilhados para portais
  const portalServiceItems = (opts: {
    carometro?: boolean;
    ocorrencias?: boolean;
    almoxarifado?: boolean;
    requerimentos?: boolean;
  }) => [
    ...(opts.carometro && canViewCarometro ? [nav("Carômetro", "/carometro", Grid)] : []),
    ...(opts.ocorrencias && canViewOcorrencias ? [nav("Ocorrências", "/ocorrencias", AlertTriangle)] : []),
    ...(opts.almoxarifado && hasAny("almoxarifado:solicitar") && !hasAny("almoxarifado:manage") ? [nav("Almoxarifado", "/portal-almoxarifado", ShoppingCart)] : []),
    ...(opts.requerimentos && canCreateRequerimentos ? [nav("Requerimentos", "/requerimentos", FileText)] : []),
    nav("Privacidade & Segurança", "/lgpd", Shield),
    nav("Meu Perfil", "/meu-perfil", User),
  ];

  const groups: NavGroup[] = [
    // Portal do Estudante
    ...(isEstudante || isAdmin ? [{
      label: "Meu Portal",
      icon: CreditCard,
      color: "#0ea5e9",
      bgColor: "#f0f9ff",
      items: portalServiceItems({ requerimentos: true }),
    }] : []),
    // Portal do Professor
    ...(isProfessor || isAdmin ? [{
      label: "Portal do Professor",
      icon: BookOpen,
      color: "#16a34a",
      bgColor: "#f0fdf4",
      items: portalServiceItems({ carometro: true, ocorrencias: true, almoxarifado: true }),
    }] : []),
    // Portal da Equipe Gestora
    ...((user?.roles ?? []).includes("equipe_gestora") || isAdmin ? [{
      label: "Equipe Gestora",
      icon: Crown,
      color: "#7c3aed",
      bgColor: "#f5f3ff",
      items: portalServiceItems({ carometro: true, ocorrencias: true, almoxarifado: true }),
    }] : []),
    // Portal da Secretaria
    ...((user?.roles ?? []).includes("secretaria") || isAdmin ? [{
      label: "Portal da Secretaria",
      icon: ClipboardList,
      color: "#0891b2",
      bgColor: "#ecfeff",
      items: portalServiceItems({ carometro: true, ocorrencias: true, almoxarifado: true }),
    }] : []),
    // Portal do Coordenador
    ...((user?.roles ?? []).includes("coordenador") || isAdmin ? [{
      label: "Portal do Coordenador",
      icon: ClipboardList,
      color: "#2563eb",
      bgColor: "#eff6ff",
      items: [
        ...portalServiceItems({ carometro: true, ocorrencias: true, almoxarifado: true }),
        nav("Análise de Requerimentos", "/requerimentos/analise", FileText),
      ],
    }] : []),
    // Portal do Responsável
    ...(isPaiResponsavel || isAdmin ? [{
      label: "Portal do Responsável",
      icon: Users,
      color: "#f59e0b",
      bgColor: "#fffbeb",
      items: [
        nav("Meus Filhos", "/portal-responsavel", GraduationCap),
        ...portalServiceItems({ requerimentos: true }),
      ],
    }] : []),

    // ── Grupos administrativos — visíveis apenas para admin/super-admin ────────
    ...(!isPortalOnlyUser && (canViewCarometro || isAdmin) ? [{
      label: "Carômetro",
      icon: Grid,
      color: "#6366f1",
      bgColor: "#eef2ff",
      items: [
        nav("Estudantes", "/carometro", Users),
        // Lista de estudantes (antes no menu inferior para todos); fica com o carômetro.
        ...(canViewEstudantes ? [nav("Lista de estudantes", "/estudantes", GraduationCap)] : []),
        nav("Equipe Gestora", "/carometro/equipe-gestora", Crown),
        nav("Administração", "/carometro/administracao", Building2),
        nav("Equipe Pedagógica", "/carometro/equipe-pedagogica", GraduationCap),
        nav("Corpo Docente", "/carometro/corpo-docente", BookOpen),
        nav("Apoio / Operacional", "/carometro/apoio-operacional", Wrench),
      ],
    }] : []),
    // Grupo "Requerimentos" standalone — não exibido para coordenadores (já têm no Portal do Coordenador)
    ...((canManageRequerimentos || canManageTiposRequerimentos) && !(user?.roles ?? []).includes("coordenador") ? [{
      label: "Requerimentos",
      icon: FileText,
      color: "#0891b2",
      bgColor: "#ecfeff",
      items: [
        nav("Dashboard", "/requerimentos", BarChart2),
        ...(canManageTiposRequerimentos ? [nav("Tipos de Solicitação", "/requerimentos/tipos", Tag)] : []),
        ...(canManageTiposRequerimentos ? [nav("Texto padrão", "/requerimentos/textos-padrao", FileText)] : []),
        ...(canManageRequerimentos ? [nav("Análise de Requerimentos", "/requerimentos/analise", FileText)] : []),
      ],
    }] : []),
    ...((hasAny("eeaa:manage") || hasAny("eeaa:view") || isAdmin) ? [{
      label: "EEAA",
      icon: ShieldCheck,
      color: "#2563eb",
      bgColor: "#eff6ff",
      items: [
        ...(hasAny("eeaa:manage") || isAdmin ? [nav("Atendimento", "/eeaa/gestao", ShieldCheck)] : []),
        ...(!hasAny("eeaa:manage") && !isAdmin && hasAny("eeaa:view") ? [nav("Acompanhamento", "/eeaa/analise", FileText)] : []),
      ],
    }] : []),
    ...((hasAny("soe:manage") || hasAny("soe:view") || hasAny("soe:encaminhar") || isAdmin) ? [{
      label: "SOE",
      icon: HeartHandshake,
      color: "#16a34a",
      bgColor: "#f0fdf4",
      items: [
        ...(hasAny("soe:manage") || isAdmin ? [nav("Atendimentos", "/soe/gestao", HeartHandshake)] : []),
        ...(!hasAny("soe:manage") && !isAdmin && hasAny("soe:view") ? [nav("Acompanhamento", "/soe/analise", FileText)] : []),
        ...(!hasAny("soe:view") && !isAdmin && hasAny("soe:encaminhar") ? [nav("Encaminhamentos", "/soe/encaminhar", ClipboardList)] : []),
      ],
    }] : []),
    ...((hasAny("sala_recursos:manage") || hasAny("sala_recursos:view") || isAdmin) ? [{
      label: "Sala de Recursos",
      icon: GraduationCap,
      color: "#0369a1",
      bgColor: "#f0f9ff",
      items: [
        ...(hasAny("sala_recursos:manage") || hasAny("sala_recursos:view") || isAdmin ? [nav("Gestão", "/sala-recursos/gestao", GraduationCap)] : []),
        ...(hasAny("sala_recursos:view") || isAdmin ? [nav("Análise", "/sala-recursos/analise", BarChart2)] : []),
      ],
    }] : []),
    ...(hasAny("sala_recursos:professor") || isAdmin ? [{
      label: "Adequações SR",
      icon: GraduationCap,
      color: "#0369a1",
      bgColor: "#f0f9ff",
      items: [nav("Adequações", "/sala-recursos/professores", GraduationCap)],
    }] : []),
    ...(canManageAvisos ? [{
      label: "Avisos e Informes",
      icon: Bell,
      color: "#f59e0b",
      bgColor: "#fffbeb",
      items: [
        nav("Avisos", "/avisos", Bell),
        nav("Informes", "/informes", FileText),
        nav("Tipos de Aviso/Informe", "/tipos-avisos", Tag),
      ],
    }] : []),
    ...((canManageUsuarios || canManageRoles) ? [{
      label: "Administração",
      icon: ShieldCheck,
      color: "#8b5cf6",
      bgColor: "#f5f3ff",
      items: [
        ...(canManageRoles ? [nav("Roles & Permissões", "/roles", ShieldCheck)] : []),
        ...(canManageTiposRequerimentos ? [nav("Tipos de Solicitação", "/requerimentos/tipos", Tag)] : []),
        ...(canManageUsuarios ? [nav("Usuários", "/usuarios", UserCog)] : []),
        ...(canManageUsuarios ? [nav("Diagnóstico de E-mail", "/mailer-diagnostico", Mail)] : []),
      ],
    }] : []),
    ...(!isPortalOnlyUser && canManageGeral ? [{
      label: "Modulação",
      icon: Layers,
      color: "#0ea5e9",
      bgColor: "#f0f9ff",
      items: [
        ...(canManageCursos ? [nav("Cursos", "/cursos", BookOpen)] : []),
        ...(canManageTurnos ? [nav("Turnos", "/turnos", Clock)] : []),
        ...(canManageTurmas ? [nav("Turmas", "/turmas", Building)] : []),
        ...(canManageDisciplinas ? [nav("Unid. Curriculares", "/disciplinas", GraduationCap)] : []),
        ...(canManageHorarios ? [nav("Quadro de Horários", "/horarios", CalendarDays)] : []),
        ...(canManageCalendario ? [nav("Calendário Escolar", "/calendario", CalendarRange)] : []),
      ],
    }] : []),
    ...(!isPortalOnlyUser && canManageEstudantes ? [{
      label: "Enturmação",
      icon: School,
      color: "#10b981",
      bgColor: "#ecfdf5",
      items: [
        nav("Estudantes", "/enturmacao", Users),
        nav("Carteiras e Cartões", "/carteiras", CreditCard),
        ...(canLeituraQr ? [nav("Leitura de QR Code", "/leitura-qr", QrCode)] : []),
      ],
    }] : []),
    ...(!isPortalOnlyUser && (canViewOcorrencias || canManageTiposOcorrencias) ? [{
      label: "Ocorrências",
      icon: AlertTriangle,
      color: "#f59e0b",
      bgColor: "#fffbeb",
      items: [
        ...(canManageTiposOcorrencias ? [nav("Tipos de Ocorrência", "/tipos-ocorrencias", Tag)] : []),
        ...(canManageTiposOcorrencias ? [nav("Textos Padrão", "/textos-padrao-ocorrencias", FileText)] : []),
        ...(canViewOcorrencias ? [nav("Relatório de Ocorrências", "/ocorrencias", ClipboardList)] : []),
      ],
    }] : []),
    ...(canImport || canEnviarCredenciais ? [{
      label: "Manutenção",
      icon: Wrench,
      color: "#64748b",
      bgColor: "#f8fafc",
      items: [],
      subGroups: [{
        label: "Carga de Dados",
        icon: Upload,
        items: [
          ...(canImport ? [nav("Importar dados", "/importar", Upload)] : []),
          ...(canEnviarCredenciais ? [nav("Enviar e-mails iniciais", "/carga-dados/enviar-emails", Mail)] : []),
        ],
      }],
    }] : []),
    ...(isSuperAdmin ? [{
      label: "Plataforma",
      icon: Building2,
      color: "#6b7280",
      bgColor: "#f9fafb",
      items: [
        nav("Escolas", "/admin/escolas", Building2),
      ],
    }] : []),
    // Almoxarifado — gerentes (admin)
    ...(hasAny("almoxarifado:manage") ? [{
      label: "Almoxarifado",
      icon: Package,
      color: "#0891b2",
      bgColor: "#ecfeff",
      items: [
        nav("Dashboard", "/almoxarifado", Package),
        nav("Catálogo", "/almoxarifado/catalogo", BookOpen),
        nav("Movimentos", "/almoxarifado/movimentos", ArrowLeftRight),
      ],
    }] : []),
    // Portal Almoxarifado standalone — apenas para usuários sem papel de portal
    ...(!isPortalOnlyUser && hasAny("almoxarifado:solicitar") && !hasAny("almoxarifado:manage") ? [{
      label: "Portal Almoxarifado",
      icon: ShoppingCart,
      color: "#0891b2",
      bgColor: "#ecfeff",
      items: [
        nav("Almoxarifado", "/portal-almoxarifado", ShoppingCart),
      ],
    }] : []),
    // Privacidade & Segurança — apenas para admin/super-admin (portal users têm dentro do seu portal)
    ...(!isPortalOnlyUser ? [{
      label: "Privacidade & Segurança",
      icon: Shield,
      color: "#ef4444",
      bgColor: "#fef2f2",
      items: [
        nav("LGPD · Consentimentos", "/lgpd", Lock),
        nav("Acessos & Permissões", "/permissoes", ShieldCheck),
        nav("Log de Auditoria", "/auditoria", ClipboardList),
        nav("ISO 27001 · Controles", "/iso27001", KeyRound),
      ],
    }] : []),
  ];

  return { groups, portalHomeUrl, isActive, isPortalOnlyUser };
}

/** Chave única de um item no menu: o mesmo href pode aparecer em vários grupos (ex.: /importar). */
export function chaveItem(grupo: string, subGrupo: string | undefined, item: NavItem): string {
  return `${grupo}|${subGrupo ?? ""}|${item.name}|${item.href}`;
}

/** Todas as rotas navegáveis (itens e subgrupos), sem repetir href. */
export function todasAsRotas(groups: NavGroup[]): NavItem[] {
  const vistos = new Set<string>();
  const out: NavItem[] = [];
  for (const g of groups) {
    for (const item of [...g.items, ...(g.subGroups?.flatMap((s) => s.items) ?? [])]) {
      if (vistos.has(item.href)) continue;
      vistos.add(item.href);
      out.push(item);
    }
  }
  return out;
}
