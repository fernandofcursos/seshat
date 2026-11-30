# Design: Novo visual do Seshat — Vidro + Dock + Noite bento

**Data:** 2026-11-26
**Status:** Aguardando aprovação do responsável
**Abordagem:** Componentes novos de vidro, migração tela a tela (Abordagem 2)
**Mockups:** `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-mockups.html` (aba **G** é a escolhida). Cópia publicada: https://claude.ai/artifact/SE3aSkcUvzy1Bxtw2yKJPn

---

## 1. Intenção

O Seshat hoje tem visual institucional (azul‑marinho sobre creme, sidebar em acordeão com 40+ telas). O objetivo é um visual **mais moderno e dinâmico, com foco em UI/UX**, inspirado no estilo de componentes vendidos pelo CodeXR (topmate.io/code_xr): vidro fosco, dock estilo Apple e micro‑animações.

A direção escolhida (aba G dos mockups) combina três estudos:

| Origem | O que entra |
|---|---|
| **Vidro** | Cores (fundo aurora escuro: azul, teal, âmbar, roxo) e disposição dos cards de informação |
| **Noite bento** | Gráfico de ocorrências da semana; números grandes em destaque; brilho que segue o cursor nos cards |
| **Dock** | Menu inferior colorido (ícones com cor por módulo) com ampliação ao passar o mouse |

## 2. Objetivos, não‑objetivos e anti‑objetivos

**Objetivos**
- Moldura nova do app: fundo aurora, dock inferior colorido de vidro, busca rápida (Ctrl K) e tela "Todos os módulos".
- Painel inicial redesenhado no novo estilo.
- Todas as 63 telas coerentes com o novo visual ao final da etapa 2, sem cores fixas destoando.
- Tema escuro (G) e tema claro equivalente (vidro claro, texto escuro, como a aba E dos mockups).

**Não‑objetivos**
- Redesenhar o fluxo ou o conteúdo de cada portal (professor, gestora, responsável…). As telas trocam de pele e de componentes, não de funcionalidade.
- Mudar back‑end, rotas, permissões ou dados.

**Anti‑objetivos (falha mesmo que "funcione")**
- Perder acessibilidade: texto ilegível sobre vidro, alto contraste quebrado, animação sem respeitar `prefers-reduced-motion`, VLibras ou menu de acessibilidade cobertos pelo dock.
- Alguém perder acesso a uma tela que hoje encontra no menu (todo item do menu atual precisa continuar alcançável).
- App lento em celulares simples por causa do `backdrop-filter`.

## 3. Situação atual (o que existe)

- App: `artifacts/seshat` — React 19, Vite, Tailwind v4, shadcn/Radix (`src/components/ui/*`), `wouter`, `framer-motion`, `cmdk` (`ui/command.tsx`), `lucide-react`.
- Tema: variáveis HSL em `src/index.css` (`--background`, `--card`, `--primary`…), modo `.dark`, fonte Plus Jakarta Sans.
- Acessibilidade: `html.a11y-high-contrast` sobrescreve as variáveis; filtros (`a11y-invert`, `a11y-grayscale`…) aplicados no `body`; componentes `acessibilidade*.tsx`.
- Navegação: `AppSidebar` em `src/components/layout.tsx` monta `groups: NavGroup[]` conforme `roles` e `permissions` do usuário (cada grupo tem `label`, `icon`, `color`, `bgColor`, `items`, `subGroups`). No celular, `src/components/bottom-nav.tsx` (5 itens coloridos, fixos).
- Cores fixas: ~320 ocorrências (`bg-white`, `text-gray-*`, `slate-*`, hex) em 21 dos 63 arquivos de `src/pages`.
- O protótipo em `/src` da raiz (react-router, dados fictícios) **não** faz parte do app e não será usado.

## 4. Abordagens consideradas

| # | Abordagem | Prós | Contras |
|---|---|---|---|
| 1 | Trocar as variáveis do tema e aplicar vidro nos componentes base (`ui/card`, `dialog`…) | Tudo muda de uma vez; alto contraste continua funcionando | Mudança global; exige conferir muitas telas a cada ajuste |
| **2** | **Componentes novos de vidro e migração tela a tela** | **Controle total por tela; o antigo não quebra durante a transição** | **Dois visuais convivem por um tempo; mais trabalho; alto contraste precisa ser tratado nos componentes novos** |
| 3 | Aproveitar o protótipo de `/src` da raiz | — | App separado, outro roteador, sem dados reais |

**Escolhida: 2**, por decisão do responsável pelo produto.

## 5. Design

### 5.1 Linguagem visual (tokens)

Novos tokens, com prefixo próprio para não colidir com os do shadcn durante a transição (ex.: `--vd-*`), definidos em `src/index.css` (ou `src/styles/vidro.css` importado por ele):

| Token | Escuro (G) | Claro |
|---|---|---|
| Fundo base | `#0d1b33` | `#eef0f6` |
| Aurora | radiais `#3a6df0`, `#14b8a6`, `#f59e0b`, `#a855f7`, blur 40px, opacidade .75 | radiais `#9db8ff`, `#8ee6d6`, `#ffd59a`, `#d7b8ff`, opacidade .9 |
| Superfície de vidro | `rgba(255,255,255,.12)` + borda `rgba(255,255,255,.28)` + `blur(18px) saturate(160%)` | `rgba(255,255,255,.55)` + borda `rgba(255,255,255,.85)` + `blur(20px) saturate(170%)` |
| Texto | `#f4f7ff` | `#16213a` |
| Destaque do gráfico | `#9ef0ff` | a definir pelo builder (versão mais escura do ciano, contraste ≥ 3:1 sobre o vidro claro) |
| Raio | cards 22px, chips/pílulas 999px, ícones do dock 14px | igual |
| Tipografia | Plus Jakarta Sans (mantida); números e horários em JetBrains Mono | igual |

Cores do dock: *decisão de design* — o dock tem paleta própria, definida na configuração de atalhos (§5.3), e **não** altera `NavGroup.color` (as cores dos grupos no restante do app continuam como estão). Paleta: Início `#2c3e5a`, Carômetro `#3b82f6`, Ocorrências `#ef4444`, Horários `#059669`, Avisos `#d97706`, Requerimentos `#a855f7`, Todos os módulos `#64748b`; atalhos de outros módulos usam a `color` do grupo de origem.

> **Substituído** por `2026-11-30-paleta-de-cores-design.md`: o tema padrão agora é sempre escuro (sem consultar `prefers-color-scheme`); só `a11y-light` leva ao claro. O parágrafo abaixo fica como histórico.

Tema padrão (**decidido pelo responsável**): **seguir a preferência do aparelho** (`prefers-color-scheme`) — escuro (G) para quem usa escuro, vidro claro para os demais. Se a pessoa escolheu "modo-escuro" ou "modo-claro" no menu de acessibilidade (`lib/acessibilidade.ts`, classes `dark` / `a11y-light`), essa escolha vale por cima da preferência do aparelho. A troca de preferência do aparelho com o app aberto deve ser refletida sem recarregar.

### 5.2 Componentes novos (`src/components/vidro/`)

| Componente | Papel |
|---|---|
| `AuroraBackground` | Fundo fixo atrás de todo o app; animação lenta (18–22s) desligada com `prefers-reduced-motion` e em alto contraste |
| `GlassCard` (+ `GlassCardHeader`, `GlassCardTitle`, `GlassCardContent`) | Equivalente de `ui/card` em vidro; prop opcional `spotlight` liga o brilho que segue o cursor (só com mouse) |
| `GlassPanel` | Superfície de vidro genérica (barra de saudação, filtros, toolbars) |
| `StatTile` | Número grande (mono) + rótulo, como "aulas hoje" / "sem ciência" |
| `WeekChart` | Gráfico de área da semana (Seg–Sex), com grade tracejada, pico destacado e rótulos dos dias; desenhado com uma escala só |
| `Dock` | Menu inferior de vidro com ícones coloridos, ampliação no mouse, tooltip com o nome, ponto indicando a tela ativa |
| `ModulosDialog` / página "Todos os módulos" | Lista todos os grupos e itens que o usuário pode acessar + busca |
| `CommandSearch` | Ctrl K / ⌘K, sobre `ui/command.tsx`; busca telas do menu (e, se já houver endpoint, estudantes/turmas — ver §7) |
| `GlassTable`, `GlassDialog`, `GlassInput`, `GlassTabs` etc. | Criados na etapa 2 conforme as telas migradas pedirem |

Regras gerais dos componentes:
- Com `html.a11y-high-contrast`: sem `backdrop-filter`, sem aurora, sem spotlight; superfícies sólidas usando as variáveis de alto contraste já existentes.
- Sem suporte a `backdrop-filter`: fundo sólido equivalente (`@supports not (backdrop-filter: blur(1px))`).
- Contraste de texto sobre vidro ≥ 4.5:1 (texto normal) medido sobre o ponto mais claro da aurora.
- Foco visível em todos os controles; `prefers-reduced-motion` desliga ampliação, aurora e spotlight.

### 5.3 Navegação

- **Dock por perfil.** O dock mostra até 6 atalhos + separador + "Todos os módulos". A montagem de `groups` sai de dentro de `AppSidebar` para um hook reutilizável (ex.: `useNavGroups()`), usado pelo dock, por "Todos os módulos" e pela busca.
  - *Decisão de design:* **cada atalho é uma tela (rota), não um grupo.** Uma constante de configuração lista, por perfil, as rotas candidatas com ícone, rótulo e cor (ex.: professor → Início/portal, Carômetro, Ocorrências, Quadro de horários, Avisos, Requerimentos). O dock mostra só as rotas que o usuário de fato acessa — um atalho aparece apenas se a rota existir em algum item de `useNavGroups()` daquele usuário, o que preserva as regras atuais de `roles`/`permissions`.
  - "Início" leva à página inicial do perfil (a mesma lógica de `portalHome` em `pages/dashboard.tsx`).
- **"Todos os módulos"** garante que nenhum item do menu atual fique inalcançável.
- **Celular:** `bottom-nav.tsx` é substituído pelo mesmo `Dock` (sem ampliação; ícones 36px; rolagem horizontal se não couber). Respeita `safe-area-inset-bottom`.
- **Sidebar atual:** sai da moldura nova. O dock não pode cobrir o botão do menu de acessibilidade nem o VLibras; se necessário, esses botões sobem acima do dock.
- **Topo:** a barra de saudação/busca do painel substitui o `header` atual em telas de painel; nas demais telas, uma barra de vidro fina com título da página, busca (Ctrl K) e menu do usuário (perfil, trocar papel, sair — hoje no rodapé da sidebar).

### 5.4 Painel inicial

Tela que recebe o layout G na etapa 1 (**decidido pelo responsável**): **a aba "dashboard" do Portal do Professor** (`pages/portal-professor/index.tsx`, dados de `/api/portal-professor/dashboard` e `/api/portal-professor/me`). As outras abas do portal (ocorrências, avisos, perfil) e o painel geral `pages/dashboard.tsx` (variantes super‑admin, admin, estudante, responsável) ficam para a etapa 2, dentro da folha de leitura (§5.5).

Layout da aba G, de cima para baixo:
1. Barra de vidro: data por extenso + "Bom dia/Boa tarde/Boa noite, {nome}" · `StatTile`s (aulas hoje, ocorrências sem ciência) · busca.
2. Grade: **Minha agenda** (7/12 colunas — abas Seg–Sex, aulas com horário, disciplina, turma e sala) · **Ocorrências · semana** (5/12 — `WeekChart` + lista).
   - *Decisão de design:* o botão "Dar ciência" do mockup só existe para quem já dá ciência hoje (estudante e responsável, `podeDarCiencia`). Para o professor, a lista é **somente leitura**: "ocorrências que registrei e que a família ainda não deu ciência". Se não houver dado para isso no endpoint atual, o bloco mostra só o gráfico e as últimas ocorrências registradas, sem criar ação nova.
3. **Carômetro** (12/12). *Decisão de design:* mostra a turma da aula em andamento ou da próxima aula do dia, com um seletor para trocar de turma; sem aula no dia, a primeira turma do professor. Usa as mesmas regras de exibição de foto (LGPD) do carômetro atual.
4. Widgets que já existem no painel (avisos, cardápio) entram como `GlassCard`s abaixo.
- Em telas estreitas tudo empilha em 1 coluna.
- Os dados vêm das mesmas consultas que `pages/dashboard.tsx` já usa; o gráfico semanal precisa de contagem de ocorrências por dia (ver §7).
- Perfis diferentes de professor mantêm os blocos que o painel atual mostra para eles, só que nos componentes novos.

### 5.5 Etapas

**Etapa 1 — moldura + painel**
- Tokens, `AuroraBackground`, `GlassCard`/`GlassPanel`/`StatTile`/`WeekChart`, `Dock`, `CommandSearch`, "Todos os módulos", `useNavGroups()`.
- Nova moldura em `layout.tsx` (dock no lugar da sidebar e do bottom‑nav).
- Aba "dashboard" do Portal do Professor migrada para o layout G.
- Detecção de `prefers-color-scheme` com prioridade para a escolha do menu de acessibilidade.
- Telas não migradas continuam usando `ui/*` dentro da moldura nova. *Decisão de design:* o conteúdo delas fica numa "folha de leitura" **clara e sólida** (as variáveis atuais do tema claro) sobre a aurora, mesmo no tema escuro. Assim as 21 telas com cores fixas continuam legíveis e a etapa 1 pode ser entregue sem migrá‑las; a diferença entre moldura e conteúdo é aceita até a etapa 2.

**Etapa 2 — migração tela a tela**
- As 63 telas passam a usar os componentes de vidro, e as ~320 cores fixas são trocadas por tokens.
- Ordem sugerida: primeiro as 21 telas com cores fixas, depois por uso (portais do professor e da gestora, carômetro, ocorrências, horários…).
- Cada tela migrada é conferida nos temas escuro, claro e alto contraste, no computador e no celular.

## 6. Restrições

- Seguir SDD do projeto: specs em `.specs/features/` afetadas (ex.: `acessibilidade.md`, `pwa.md`) devem ser atualizadas junto.
- LGPD: nada muda no tratamento de dados; o carômetro continua respeitando as regras de exibição de foto já existentes.
- Sem novas dependências obrigatórias (framer-motion, cmdk e lucide já estão no projeto).

## 7. Deixado para o builder

- Nome final dos tokens e onde ficam os arquivos CSS.
- Endpoint (novo ou existente) para "ocorrências por dia da semana" do gráfico; se não houver, criar um GET agregado respeitando RLS/multi‑tenant.
- Se a busca Ctrl K procura só telas ou também estudantes/turmas (depende de endpoint de busca existente).
- Ajuste fino de contraste do tema claro e da cor de destaque do gráfico no claro.
- Estratégia de testes visuais (ex.: screenshots Playwright por tema).
