/** Manifesto das telas migradas para o vidro: rota + arquivos (relativos a artifacts/seshat). */
export type Migracao = { rota: string; arquivos: string[] };

export const MIGRACAO: readonly Migracao[] = [
  {
    rota: "/portal-professor",
    arquivos: ["src/pages/portal-professor/index.tsx", "src/pages/portal-professor/painel-vidro.tsx"],
  },
  { rota: "/portal", arquivos: ["src/pages/portal/index.tsx", "src/pages/portal/portal-vidro.tsx"] },
  {
    rota: "/portal-responsavel",
    arquivos: ["src/pages/portal-responsavel/index.tsx", "src/pages/portal-responsavel/responsavel-vidro.tsx"],
  },
  { rota: "/", arquivos: ["src/pages/dashboard.tsx", "src/pages/dashboard-vidro.tsx"] },
  { rota: "/calendario", arquivos: ["src/pages/calendario/index.tsx"] },
  { rota: "/portal-secretaria", arquivos: ["src/pages/portal-secretaria/index.tsx"] },
  { rota: "/horarios", arquivos: ["src/pages/horarios/index.tsx"] },
  { rota: "/portal-gestora", arquivos: ["src/pages/portal-gestora/index.tsx"] },
  { rota: "/mailer-diagnostico", arquivos: ["src/pages/mailer-diagnostico/index.tsx"] },
  { rota: "/sala-recursos/gestao", arquivos: ["src/pages/sala-recursos/gestao.tsx"] },
  { rota: "/sala-recursos/professores", arquivos: ["src/pages/sala-recursos/professores.tsx"] },
  { rota: "/sala-recursos/analise", arquivos: ["src/pages/sala-recursos/analise.tsx"] },
  { rota: "/carometro", arquivos: ["src/pages/seshat.tsx"] },
  { rota: "/seshat-usuarios", arquivos: ["src/pages/seshat-usuarios.tsx"] },
  { rota: "/carometro/equipe-gestora", arquivos: ["src/pages/seshat-grupo.tsx"] },
  { rota: "/carometro/administracao", arquivos: ["src/pages/seshat-grupo.tsx"] },
  { rota: "/carometro/equipe-pedagogica", arquivos: ["src/pages/seshat-grupo.tsx"] },
  { rota: "/carometro/corpo-docente", arquivos: ["src/pages/seshat-grupo.tsx"] },
  { rota: "/carometro/apoio-operacional", arquivos: ["src/pages/seshat-grupo.tsx"] },
  { rota: "/carometro/usuarios", arquivos: ["src/pages/seshat-grupo.tsx"] },
  {
    rota: "/estudantes",
    arquivos: [
      "src/pages/estudantes/index.tsx",
      "src/pages/estudantes/new.tsx",
      "src/pages/estudantes/detail.tsx",
      "src/pages/estudantes/dados-banco-geral.tsx",
    ],
  },
  { rota: "/carteiras", arquivos: ["src/pages/carteiras/index.tsx"] },
  { rota: "/leitura-qr", arquivos: ["src/pages/leitura-qr/index.tsx"] },
  { rota: "/enturmacao", arquivos: ["src/pages/enturmacao/index.tsx"] },
  { rota: "/turmas", arquivos: ["src/pages/turmas/index.tsx"] },
  { rota: "/turnos", arquivos: ["src/pages/turnos/index.tsx"] },
  { rota: "/cursos", arquivos: ["src/pages/cursos/index.tsx"] },
  { rota: "/disciplinas", arquivos: ["src/pages/disciplinas/index.tsx"] },
  {
    rota: "/importar",
    arquivos: [
      "src/pages/importar/index.tsx",
      "src/pages/importar/base-alunos-card.tsx",
      "src/pages/importar/importacao-json.tsx",
      "src/pages/importar/professores-seshat-card.tsx",
    ],
  },
  { rota: "/usuarios", arquivos: ["src/pages/usuarios/index.tsx"] },
  { rota: "/roles", arquivos: ["src/pages/roles/index.tsx"] },
  { rota: "/permissoes", arquivos: ["src/pages/permissoes.tsx"] },
  { rota: "/auditoria", arquivos: ["src/pages/auditoria.tsx"] },
  { rota: "/admin/escolas", arquivos: ["src/pages/admin-escolas/index.tsx"] },
  { rota: "/lgpd", arquivos: ["src/pages/lgpd.tsx"] },
  { rota: "/iso27001", arquivos: ["src/pages/iso27001.tsx"] },
  { rota: "/tipos-ocorrencias", arquivos: ["src/pages/tipos-ocorrencias/index.tsx"] },
  { rota: "/textos-padrao-ocorrencias", arquivos: ["src/pages/textos-padrao/index.tsx"] },
  { rota: "/meu-perfil", arquivos: ["src/pages/meu-perfil/index.tsx"] },
  { rota: "/ocorrencias", arquivos: ["src/pages/ocorrencias/index.tsx"] },
  { rota: "/avisos", arquivos: ["src/pages/avisos/index.tsx"] },
  { rota: "/informes", arquivos: ["src/pages/informes/index.tsx"] },
  { rota: "/tipos-avisos", arquivos: ["src/pages/tipos-avisos/index.tsx"] },
  { rota: "/requerimentos", arquivos: ["src/pages/requerimentos/index.tsx"] },
  { rota: "/requerimentos/analise", arquivos: ["src/pages/requerimentos/analise.tsx"] },
  { rota: "/requerimentos/tipos", arquivos: ["src/pages/requerimentos/tipos.tsx"] },
  { rota: "/requerimentos/textos-padrao", arquivos: ["src/pages/requerimentos/textos-padrao.tsx"] },
  { rota: "/eeaa/gestao", arquivos: ["src/pages/eeaa/gestao.tsx"] },
  { rota: "/eeaa/analise", arquivos: ["src/pages/eeaa/analise.tsx"] },
  { rota: "/soe/gestao", arquivos: ["src/pages/soe/gestao.tsx"] },
  { rota: "/soe/analise", arquivos: ["src/pages/soe/analise.tsx"] },
  { rota: "/soe/encaminhar", arquivos: ["src/pages/soe/encaminhar.tsx"] },
  { rota: "/portal-coordenador", arquivos: ["src/pages/portal-coordenador/index.tsx"] },
  {
    rota: "/almoxarifado",
    arquivos: [
      "src/pages/almoxarifado/index.tsx",
      "src/pages/almoxarifado/emprestimos.tsx",
      "src/pages/almoxarifado/solicitacoes.tsx",
    ],
  },
  { rota: "/almoxarifado/catalogo", arquivos: ["src/pages/almoxarifado/catalogo.tsx"] },
  { rota: "/almoxarifado/movimentos", arquivos: ["src/pages/almoxarifado/movimentos.tsx"] },
  { rota: "/portal-almoxarifado", arquivos: ["src/pages/portal-almoxarifado/index.tsx"] },
];

/** Rotas públicas (fora do Layout) que também usam a área de vidro. */
export const ROTAS_PUBLICAS_VIDRO: readonly string[] = ["/login", "/verificar"];

function casa(location: string, rota: string): boolean {
  return location === rota || location.startsWith(rota + "/");
}

/** A rota está registrada em MIGRACAO (lista de arquivos verificados pelo cores-fixas); coberta pelo teste de rotas do App. */
export function rotaMigrada(location: string): boolean {
  return MIGRACAO.map((m) => m.rota).some((r) => casa(location, r));
}

/** Etapa 2 concluída: toda rota (inclusive a página não encontrada) usa a área de vidro. */
export function usaAreaVidro(_location: string): boolean {
  return true;
}

/** Componentes compartilhados que aparecem nas telas migradas e não podem ter cores neutras fixas. */
export const COMPONENTES_COMPARTILHADOS: readonly string[] = [
  "src/components/instalar-app.tsx",
  "src/components/acessibilidade-widget.tsx",
  "src/components/cardapio-widget.tsx",
  "src/components/status-rede.tsx",
  "src/components/lgpd-consent-modal.tsx",
  "src/components/acessibilidade.tsx",
  "src/pages/login/index.tsx",
  "src/pages/verificar/index.tsx",
  "src/components/change-password-dialog.tsx",
  "src/pages/not-found.tsx",
  "src/components/encaminhamentos-tab.tsx",
  "src/components/avisos-widget.tsx",
  "src/components/camera-capture.tsx",
  "src/components/anexo-uploader.tsx",
  "src/components/anexo-viewer.tsx",
  "src/components/publico-alvo-selector.tsx",
  "src/components/rich-text-editor.tsx",
];
