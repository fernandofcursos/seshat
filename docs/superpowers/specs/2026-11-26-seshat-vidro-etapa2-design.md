# Design: Novo visual do Seshat — Etapa 2 (migração das telas)

**Data:** 2026-11-26
**Status:** Aguardando aprovação do responsável
**Base:** complementa `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-design.md` (a etapa 1 está no PR fernandofcursos/seshat#94). Este documento **substitui o §5.5 "Etapa 2"** daquele spec; o resto (tokens, componentes, navegação, anti‑objetivos, restrições) continua valendo.
**Abordagem:** B — "área de vidro" que adapta os componentes atuais (decisão do responsável).

---

## 1. Intenção

Terminar a migração visual: todas as telas do app passam a viver sobre a aurora com aparência de vidro, sem a "folha de leitura" provisória da etapa 1, e sem cores fixas destoando — com o menor risco possível de quebrar comportamento em ~24 mil linhas de páginas.

## 2. Objetivos, não‑objetivos e anti‑objetivos

**Objetivos**
- As 65 telas de `artifacts/seshat/src/pages` renderizam na "área de vidro" (sem folha de leitura) nos temas claro e escuro.
- Nenhuma cor fixa (`bg-white`, `text-gray-*`, `bg-gray-*`, `slate-*`, hex) sobra nas páginas e nos componentes compartilhados que elas usam; tudo vira token.
- As 4 telas com mais cores fixas ganham o tratamento completo do layout G (como o painel do professor): `pages/portal/index.tsx` (Portal do Estudante), `pages/portal-responsavel/index.tsx`, `pages/dashboard.tsx` (variantes super‑admin, admin, estudante, responsável) e `pages/calendario/index.tsx`.
- `/login` e `/verificar` (**decidido pelo responsável**) também ganham o visual: aurora + cartão de vidro, mesmos tokens e regras de acessibilidade. Elas ficam fora do `<Layout>` (sem dock nem barra superior), e `ChangePasswordDialog` (também fora do layout) segue a área de vidro.
- Pendências visuais da etapa 1: título da página na barra superior, marca do Seshat na moldura, barra flutuante do calendário e banner de instalação sem cobrir o dock, menos desfoque em celulares.

**Não‑objetivos**
- Mudar fluxos, regras, textos de conteúdo, rotas, permissões, API ou dados.
- Reescrever telas comuns com componentes novos (abordagem A, descartada).

**Anti‑objetivos (iguais aos da etapa 1)**
- Perder acessibilidade (contraste < 4.5:1, alto contraste quebrado, animação sem respeitar redução de movimento, foco invisível).
- Alguém perder acesso a uma tela.
- Celulares simples ficarem lentos.

## 3. Situação atual (fim da etapa 1)

- Moldura de vidro, dock, "Todos os módulos", Ctrl K e o painel do professor prontos (`src/components/vidro/*`, `src/components/layout.tsx`, `src/pages/portal-professor/painel-vidro.tsx`).
- `src/components/vidro/folha-leitura.tsx`: `ROTAS_MIGRADAS = ["/portal-professor"]`; as demais rotas aparecem numa folha sólida com as variáveis shadcn atuais.
- Páginas usam os componentes base do shadcn (`ui/card` em 53, `ui/button` 48, `ui/input` 46, `ui/badge` 43, `ui/dialog` 26, `ui/select` 26, `ui/tabs` 18, `ui/table` 2; `<table>` cru em 7).
- Cores fixas concentradas: `portal/index.tsx` (38), `portal-responsavel/index.tsx` (36), `dashboard.tsx` (30), `calendario/index.tsx` (17), depois `portal-secretaria` (8), `horarios` (7), `portal-gestora` (5), `mailer-diagnostico` (5) e poucas em outras. Fora das páginas: `acessibilidade-widget` (5), `cardapio-widget` (3), `instalar-app` (2), `acessibilidade` (2), `status-rede` (1), `lgpd-consent-modal` (1).
- `pages/calendario/index.tsx:688` tem uma barra `fixed bottom-4 z-50` que cobre o dock; `components/instalar-app.tsx` idem.

## 4. Abordagens consideradas

| # | Abordagem | Prós | Contras |
|---|---|---|---|
| A | Reescrever cada tela com componentes de vidro novos (tabela, campo, seletor, diálogo, abas) | Controle total por tela | ~24 mil linhas mexidas; maior risco de regressão; muito trabalho |
| **B** | **"Área de vidro": nas rotas migradas, as variáveis de cor do shadcn passam a valer o vidro; migrar = tirar a folha + limpar cores fixas; 4 telas ganham layout G completo** | **Continua tela a tela; coerente rápido; alto contraste segue funcionando** | **Telas comuns ficam no estilo vidro, sem desenho próprio** |
| C | Só limpar cores fixas e manter a folha | Rápido | Quase não muda o visual |

**Escolhida: B**, por decisão do responsável.

## 5. Design

### 5.1 A "área de vidro"

- Quando a rota atual é migrada, `data-vd-area="vidro"` é gravado em `<html>` por um hook usado no nível de `App` (assim vale também para `/login` e `/verificar`, que não passam pela moldura) (e remove ao sair para rota não migrada). Fica no `<html>` — não num `div` — para que diálogos, seletores, popovers e toasts (renderizados em portal fora da página) também recebam o visual.
- Com esse atributo e **sem** `a11y-high-contrast`, as variáveis shadcn são redefinidas para o vidro do tema ativo (`data-vd-tema`). Esboço (valores finais com o builder, respeitando contraste):

| Variável shadcn | Escuro (vidro) | Claro (vidro) |
|---|---|---|
| `--background` | **sólido**, igual ao `--popover` (diálogos, sheets, toasts e a aba ativa usam `bg-background` e precisam ser opacos) | idem |
| `--foreground`, `--card-foreground`, `--popover-foreground` | = `--vd-texto` | = `--vd-texto` |
| `--muted-foreground` | = `--vd-texto-suave` | = `--vd-texto-suave` |
| `--card` | vidro translúcido (mesmo do `.vd-glass`, ex.: `0 0% 100% / .12` + véu) | `0 0% 100% / .55` |
| `--card-border`, `--border`, `--input` | borda do vidro | borda do vidro |
| `--popover` | **sólido** (ex.: `#16243f` escuro / `#ffffff` claro) — menus e diálogos precisam de fundo opaco para leitura | idem |
| `--muted`, `--secondary`, `--accent` | branco com baixa opacidade | azul‑marinho com baixa opacidade |
| `--primary` / `--primary-foreground` | destaque legível sobre vidro (ex.: `#9ef0ff` / `#0d1b33`) | `#2c3e5a` / branco |
| `--destructive`, `--ring` | mantidos, conferindo contraste; `--ring` = `--vd-texto` | idem |

  As cores usam a sintaxe `hsl(H S% L% / alpha)` já suportada por `hsl(var(--x))`.
- A aurora aparece porque, na área de vidro, `body` e o contêiner da página ficam transparentes (regra CSS da área de vidro), não porque `--background` muda. *Decisão de design:* páginas que pintam um invólucro de página inteira com `bg-background` são corrigidas na limpeza da própria tela; capas pequenas (cabeçalhos fixos etc.) podem continuar sólidas.
- `ui/card` ganha `data-slot="card"` (só um atributo); na área de vidro, `[data-slot="card"]` recebe `backdrop-filter` e o véu do `.vd-glass`. Nenhuma outra mudança de comportamento nos componentes base.
- **Alto contraste vence sempre:** os seletores da área de vidro usam `html[data-vd-area]:not(.a11y-high-contrast)`; com alto contraste valem as variáveis de alto contraste que já existem.
- **"modo-escuro"/"modo-claro" do menu:** continuam resolvendo `data-vd-tema` (etapa 1); a área de vidro segue `data-vd-tema`, então a classe `.dark` deixa de ser necessária nas telas migradas.
- *Decisão de design:* a variante `dark:` do Tailwind (`index.css:7`, hoje `.dark *`) passa a valer também dentro da área de vidro com tema escuro: `@custom-variant dark (&:is(.dark *, html[data-vd-area][data-vd-tema="escuro"] *))`. Assim as classes `dark:` existentes (18 arquivos) funcionam para quem recebe o escuro pelo aparelho; telas não migradas não são afetadas.
- `prefers-reduced-motion` / `a11y-pause-animations`: nada novo anima; o que já existe segue as regras da etapa 1.
- Sem suporte a `backdrop-filter`: cards com fundo sólido equivalente (mesma regra `@supports` da etapa 1).
- **Celulares:** abaixo de 640px o desfoque cai (ex.: `blur(10px)` em vez de 18–20px) e os cards dentro da página usam o véu mais opaco, para reduzir custo de GPU.

### 5.2 Migrar uma tela

Para cada tela:
1. Rota entra em `ROTAS_MIGRADAS` (a lista passa a ser a fonte de quais rotas usam a área de vidro; ao fim da etapa 2 cobre todas e a `FolhaLeitura` é removida).
2. Cores fixas viram tokens (shadcn semânticos ou `--vd-*`). Cores **com significado** (status de ocorrência, situação de requerimento, gráficos, cor de grupo do menu) continuam coloridas, mas com versão que passe 4.5:1 (texto) / 3:1 (elementos) sobre o vidro nos dois temas.
3. Superfícies brancas desenhadas à mão (`div` com `bg-white` + borda) passam a `GlassCard`/`ui/card`.
4. `<table>` cru: cabeçalho e linhas com tokens; tabela dentro de card; rolagem horizontal no próprio container.
5. Conferência: claro, escuro e alto contraste; 360px e 1280px.

### 5.3 As 4 telas com layout G completo

Mesmo padrão do painel do professor (barra de saudação com `StatTile`s, cards de vidro em grade de 12 colunas, empilhando no celular), reorganizando o que cada tela **já mostra** — sem conteúdo novo nem endpoint novo:
- `pages/portal/index.tsx` — Portal do Estudante.
- `pages/portal-responsavel/index.tsx` — Portal do Responsável (por filho).
- `pages/dashboard.tsx` — painel geral (variantes super‑admin, admin, estudante, responsável).
- `pages/calendario/index.tsx` — calendário; a barra flutuante (`:688`) passa a ficar acima do dock (`bottom` = altura do dock + folga) e com tokens.

"Dar ciência" continua só para estudante e responsável (como hoje).

### 5.4 Moldura (pendências da etapa 1)

- *Decisão de design:* **sem título na barra superior.** Cada tela já tem seu próprio `<h1>`; repetir o título duplicaria o cabeçalho (ruim para leitor de tela) ou obrigaria a remover ~60 títulos de páginas, o que contraria "sem mudar textos". A barra fica com marca, busca e controles.
- **Marca:** logo do Seshat (o SVG que estava no cabeçalho da antiga sidebar) à esquerda da barra superior, levando ao Início.
- **Banner de instalação** (`instalar-app.tsx`): posicionado acima do dock.
- `acessibilidade-widget`, `cardapio-widget`, `status-rede`, `lgpd-consent-modal`: cores fixas viram tokens.

### 5.5 Telas públicas

- `/login` (`pages/login`) e `/verificar` (`pages/verificar`): `AuroraBackground` atrás + o formulário/resultado dentro de um `GlassCard` centralizado; marca do Seshat no topo do cartão. Sem mudar campos, mensagens, fluxo ou chamadas de API.
- `/verificar` é usada por pessoas de fora da escola para conferir a carteira: o resultado (válida/inválida) precisa continuar inequívoco — cor + ícone + texto, contraste ≥ 4.5:1 — e a página precisa funcionar sem login, em celular, com os testes e2e existentes passando.

### 5.6 Ordem

1. Área de vidro + `data-slot="card"` + moldura (marca, banner) + componentes compartilhados.
1b. `/login`, `/verificar` e `ChangePasswordDialog`.
2. As 4 telas com layout G.
3. As demais telas com cores fixas (`portal-secretaria`, `horarios`, `portal-gestora`, `mailer-diagnostico`, `sala-recursos/*`, `not-found`).
4. Todas as outras telas (só entram em `ROTAS_MIGRADAS` e são conferidas), em lotes por módulo.
5. Remover `FolhaLeitura` e `ROTAS_MIGRADAS` quando a lista cobrir tudo; atualizar specs SDD e skills afetadas.

## 6. Entrega

*Decisão de design:* a etapa 2 é feita numa branch nova `design/vidro-etapa2`, criada a partir de `design/vidro-dock`. Enquanto o PR #94 não for mergeado, o PR da etapa 2 aponta para `design/vidro-dock`; depois do merge, para `main`. Um PR único ao final, com um commit por lote.

## 7. Restrições

- Mesmas da etapa 1 (sem dependências de runtime novas, sem back‑end, typecheck sem erros novos, SDD atualizado).
- Cada lote termina com testes passando e build ok; o app fica utilizável entre lotes (telas não migradas continuam na folha).

## 8. Deixado para o builder

- Valores finais das variáveis da área de vidro, medidos para contraste.
- Estratégia de conferência visual por lote (screenshots Playwright com API simulada, como na etapa 1).
- Agrupamento exato dos lotes da ordem 4.
