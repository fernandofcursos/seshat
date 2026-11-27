import { useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AuthProvider, useAuth } from "@/contexts/auth";
import { ChangePasswordDialog } from "@/components/change-password-dialog";
import { AudioDescricao } from "@/components/audio-descricao";
import { ControleFonte } from "@/components/controle-fonte";
import { StatusRede } from "@/components/status-rede";
import { InstalarApp } from "@/components/instalar-app";
import { LgpdConsentModal } from "@/components/lgpd-consent-modal";

import Layout from "@/components/layout";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login/index";
import VerificarPage from "@/pages/verificar/index";
import LeituraQrPage from "@/pages/leitura-qr/index";
import Dashboard from "@/pages/dashboard";
import Carometro from "@/pages/seshat";
import CarometroUsuarios from "@/pages/seshat-usuarios";
import {
  CarometroEquipeGestora,
  CarometroAdministracao,
  CarometroEquipePedagogica,
  CarometroCorpoDocente,
  CarometroApoioOperacional,
  CarometroUsuariosVinculados,
} from "@/pages/seshat-grupo";
import EstudantesList from "@/pages/estudantes/index";
import EstudantesNew from "@/pages/estudantes/new";
import EstudantesDetail from "@/pages/estudantes/detail";
import TurmasList from "@/pages/turmas/index";
import TurnosList from "@/pages/turnos/index";
import CursosList from "@/pages/cursos/index";
import ImportarPage from "@/pages/importar/index";
import OcorrenciasPage from "@/pages/ocorrencias/index";
import TiposOcorrenciasPage from "@/pages/tipos-ocorrencias/index";
import UsuariosPage from "@/pages/usuarios/index";
import RolesPage from "@/pages/roles/index";
import DisciplinasPage from "@/pages/disciplinas/index";
import EnturmacaoPage from "@/pages/enturmacao/index";
import TextosPadraoPage from "@/pages/textos-padrao/index";
import MailerDiagnosticoPage from "@/pages/mailer-diagnostico/index";
import LgpdPage from "@/pages/lgpd";
import PermissoesPage from "@/pages/permissoes";
import AuditoriaPage from "@/pages/auditoria";
import Iso27001Page from "@/pages/iso27001";
import PortalEstudantePage from "@/pages/portal/index";
import CarteirasPage from "@/pages/carteiras/index";
import PortalResponsavelPage from "@/pages/portal-responsavel/index";
import HorariosPage from "@/pages/horarios/index";
import CalendarioPage from "@/pages/calendario/index";
import PortalProfessorPage from "@/pages/portal-professor/index";
import PortalCoordenadorPage from "@/pages/portal-coordenador/index";
import PortalSecretariaPage from "@/pages/portal-secretaria/index";
import PortalGestoraPage from "@/pages/portal-gestora/index";
import AvisosPage from "@/pages/avisos/index";
import InformesPage from "@/pages/informes/index";
import TiposAvisosPage from "@/pages/tipos-avisos/index";
import RequerimentosPage from "@/pages/requerimentos/index";
import RequerimentoAnalisePage from "@/pages/requerimentos/analise";
import TiposRequerimentosPage from "@/pages/requerimentos/tipos";
import TextosPadraoRequerimentosPage from "@/pages/requerimentos/textos-padrao";
import EeaaGestaoPage  from "./pages/eeaa/gestao";
import EeaaAnalisePage from "./pages/eeaa/analise";
import SoeGestaoPage from "./pages/soe/gestao";
import SoeAnalisePage from "./pages/soe/analise";
import SoeEncaminharPage from "./pages/soe/encaminhar";
import SalaRecursosGestao from "./pages/sala-recursos/gestao";
import SalaRecursosProfessores from "./pages/sala-recursos/professores";
import SalaRecursosAnalise from "./pages/sala-recursos/analise";
import AdminEscolasPage from "@/pages/admin-escolas/index";
import AlmoxarifadoPage from "@/pages/almoxarifado/index";
import CatalogoPage from "@/pages/almoxarifado/catalogo";
import MovimentosPage from "@/pages/almoxarifado/movimentos";
import PortalAlmoxarifadoPage from "@/pages/portal-almoxarifado/index";
import MeuPerfilPage from "@/pages/meu-perfil/index";

const queryClient = new QueryClient();

function AppRoutes() {
  const { user, loading } = useAuth();
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && !user && location !== "/login" && !location.startsWith("/verificar")) {
      setLocation("/login");
    }
  }, [loading, user, location, setLocation]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Rota pública (fora do auth). Precisa estar dentro de <Route path="/verificar/:token">
  // para que useParams() na página receba o token gerado nos QR codes
  // (`${BASE}/verificar/${token}`); "/verificar" sem token cai no fallback.
  if (location.startsWith("/verificar")) {
    return (
      <Switch>
        <Route path="/verificar/:token" component={VerificarPage} />
        <Route component={VerificarPage} />
      </Switch>
    );
  }

  if (!user || location === "/login") {
    return location === "/login" ? <LoginPage /> : null;
  }

  return (
    <>
      <ChangePasswordDialog />
      <Layout>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/carometro" component={Carometro} />
          <Route path="/seshat-usuarios" component={CarometroUsuarios} />
          <Route path="/carometro/equipe-gestora" component={CarometroEquipeGestora} />
          <Route path="/carometro/administracao" component={CarometroAdministracao} />
          <Route path="/carometro/equipe-pedagogica" component={CarometroEquipePedagogica} />
          <Route path="/carometro/corpo-docente" component={CarometroCorpoDocente} />
          <Route path="/carometro/apoio-operacional" component={CarometroApoioOperacional} />
          <Route path="/carometro/usuarios" component={CarometroUsuariosVinculados} />
          <Route path="/estudantes" component={EstudantesList} />
          <Route path="/estudantes/novo" component={EstudantesNew} />
          <Route path="/estudantes/:id" component={EstudantesDetail} />
          <Route path="/turmas" component={TurmasList} />
          <Route path="/turnos" component={TurnosList} />
          <Route path="/cursos" component={CursosList} />
          <Route path="/importar" component={ImportarPage} />
          <Route path="/ocorrencias" component={OcorrenciasPage} />
          <Route path="/tipos-ocorrencias" component={TiposOcorrenciasPage} />
          <Route path="/usuarios" component={UsuariosPage} />
          <Route path="/roles" component={RolesPage} />
          <Route path="/disciplinas" component={DisciplinasPage} />
          <Route path="/enturmacao" component={EnturmacaoPage} />
          <Route path="/leitura-qr" component={LeituraQrPage} />
          <Route path="/portal" component={PortalEstudantePage} />
          <Route path="/portal-responsavel" component={PortalResponsavelPage} />
          <Route path="/carteiras" component={CarteirasPage} />
          <Route path="/textos-padrao-ocorrencias" component={TextosPadraoPage} />
          <Route path="/mailer-diagnostico" component={MailerDiagnosticoPage} />
          <Route path="/lgpd" component={LgpdPage} />
          <Route path="/permissoes" component={PermissoesPage} />
          <Route path="/auditoria" component={AuditoriaPage} />
          <Route path="/admin/escolas" component={AdminEscolasPage} />
          <Route path="/horarios" component={HorariosPage} />
          <Route path="/calendario" component={CalendarioPage} />
          <Route path="/portal-professor" component={PortalProfessorPage} />
          <Route path="/portal-coordenador" component={PortalCoordenadorPage} />
          <Route path="/portal-secretaria" component={PortalSecretariaPage} />
          <Route path="/portal-gestora" component={PortalGestoraPage} />
          <Route path="/avisos" component={AvisosPage} />
          <Route path="/informes" component={InformesPage} />
          <Route path="/tipos-avisos" component={TiposAvisosPage} />
          <Route path="/requerimentos" component={RequerimentosPage} />
          <Route path="/requerimentos/analise" component={RequerimentoAnalisePage} />
          <Route path="/requerimentos/tipos" component={TiposRequerimentosPage} />
          <Route path="/requerimentos/textos-padrao" component={TextosPadraoRequerimentosPage} />
          <Route path="/iso27001" component={Iso27001Page} />
          <Route path="/eeaa/gestao"  component={EeaaGestaoPage} />
          <Route path="/eeaa/analise" component={EeaaAnalisePage} />
          <Route path="/soe/gestao" component={SoeGestaoPage} />
          <Route path="/soe/analise" component={SoeAnalisePage} />
          <Route path="/soe/encaminhar" component={SoeEncaminharPage} />
          <Route path="/sala-recursos/gestao" component={SalaRecursosGestao} />
          <Route path="/sala-recursos/professores" component={SalaRecursosProfessores} />
          <Route path="/sala-recursos/analise" component={SalaRecursosAnalise} />
          <Route path="/almoxarifado" component={AlmoxarifadoPage} />
          <Route path="/almoxarifado/catalogo" component={CatalogoPage} />
          <Route path="/almoxarifado/movimentos" component={MovimentosPage} />
          <Route path="/portal-almoxarifado" component={PortalAlmoxarifadoPage} />
          <Route path="/meu-perfil" component={MeuPerfilPage} />
          <Route component={NotFound} />
        </Switch>
      </Layout>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <SidebarProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </WouterRouter>
        </SidebarProvider>
        <InstalarApp />
        <StatusRede />
        <ControleFonte />
        <AudioDescricao />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
