# Seshat Vidro + Dock — Etapa 1 (moldura + painel do professor) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a moldura do app Seshat (sidebar + header + bottom‑nav) por fundo aurora + barra de vidro + dock inferior colorido, e redesenhar a aba "dashboard" do Portal do Professor no layout G.

**Architecture:** Componentes novos em `src/components/vidro/`, com tokens próprios `--vd-*` em `src/styles/vidro.css` (sem tocar nas variáveis do shadcn). A montagem do menu sai de `AppSidebar` para o hook `useNavGroups()`, reutilizado pelo dock, por "Todos os módulos" e pela busca Ctrl K. Telas não migradas ficam numa "folha de leitura" sólida com as variáveis atuais; só `/portal-professor` sai dela. Lógica que decide algo (tema, atalhos, escala do gráfico, agenda, turma padrão) fica em funções puras testadas.

**Tech Stack:** React 19, Vite, Tailwind v4, shadcn/Radix, wouter, @tanstack/react-query, framer-motion (já instalado), cmdk (`ui/command.tsx`), lucide-react. Testes: Vitest + Testing Library + jsdom (novos, só devDependencies).

**Spec:** `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-design.md` (mockup de referência: aba **G** de `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-mockups.html`). A etapa 2 (migração das 63 telas) terá plano próprio.

## Global Constraints

- App: `artifacts/seshat` (pacote `@workspace/seshat`). Todos os caminhos abaixo são relativos a `artifacts/seshat/` salvo indicação.
- Sem novas dependências de runtime. Só devDependencies de teste: `vitest@^3.2.7` (mesma versão da api-server), `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`.
- Sem mudanças no back‑end, rotas da API, permissões ou dados.
- Tokens escuros: fundo `#0d1b33`; aurora `#3a6df0`, `#14b8a6`, `#f59e0b`, `#a855f7`, blur 40px, opacidade .75; vidro `rgba(255,255,255,.12)`, borda `rgba(255,255,255,.28)`, `blur(18px) saturate(160%)`; texto `#f4f7ff`; destaque do gráfico `#9ef0ff`.
- Tokens claros: fundo `#eef0f6`; aurora `#9db8ff`, `#8ee6d6`, `#ffd59a`, `#d7b8ff`, opacidade .9; vidro `rgba(255,255,255,.55)`, borda `rgba(255,255,255,.85)`, `blur(20px) saturate(170%)`; texto `#16213a`; destaque do gráfico = escolha do builder com contraste ≥ 3:1 sobre o vidro claro.
- Raios: cards 22px, pílulas 999px, ícones do dock 14px. Fonte Plus Jakarta Sans (mantida); números e horários em JetBrains Mono (adicionar à importação do Google Fonts em `src/index.css`).
- Paleta do dock: Início `#2c3e5a`, `/carometro` `#3b82f6`, `/ocorrencias` `#ef4444`, `/horarios` `#10b981`, `/avisos` `#f59e0b`, `/requerimentos` `#a855f7`, "Todos os módulos" `#64748b`; outros atalhos usam a `color` do grupo de origem. `NavGroup.color` não muda.
- Dock: até 6 atalhos + separador + "Todos os módulos"; cada atalho é uma rota; ícone 44px (36px em telas < 560px); `z-index` 40.
- Tema: segue `prefers-color-scheme`; a classe `dark` (menu "modo-escuro") força escuro e `a11y-light` ("modo-claro") força claro, por cima do aparelho. Mudança no aparelho ou no menu reflete sem recarregar. O tema de vidro é aplicado pelo atributo `data-vd-tema` em `<html>`; **não** adicionar/remover a classe `dark`.
- Com `html.a11y-high-contrast`: sem `backdrop-filter`, sem aurora, sem brilho do cursor; superfícies sólidas com as variáveis de alto contraste existentes.
- Sem animação (aurora, ampliação do dock, brilho, "some" da lista) quando `prefers-reduced-motion: reduce` **ou** `html.a11y-pause-animations`.
- Sem suporte a `backdrop-filter`: fundo sólido equivalente via `@supports not (backdrop-filter: blur(1px))`.
- Contraste de texto sobre vidro ≥ 4.5:1 (texto normal), medido sobre o ponto mais claro da aurora.
- Foco visível em todo controle. Textos de interface em português.
- Todo item do menu atual continua alcançável (por atalho, "Todos os módulos" ou busca).

## Review Focus

1. **Professor sem dados** (`me.nome` nulo, `horariosDisponiveis: false`, nenhuma turma, nenhuma ocorrência) → painel renderiza saudação sem nome, estados vazios com texto, carômetro com mensagem; nada quebra. Testado na Task 8.
2. **Semana do gráfico em fim de semana e fuso** (hoje sábado/domingo; `dataOcorrencia` "YYYY-MM-DD") → conta a semana Seg–Sex que acabou de passar e não desloca o dia por fuso. Testado na Task 3.
3. **Perfis com poucos ou muitos atalhos** (estudante com 2 rotas; admin com todas) → dock mostra só o que existe, nunca mais que 6, sem buracos, sempre com "Todos os módulos". Testado na Task 5.
4. **Acessibilidade ligada com o app aberto** (alto contraste / pausar animações / modo claro‑escuro alternados no menu) → vidro, aurora e animações mudam na hora, sem recarregar. Testado nas Tasks 1 e 2.
5. **Celular estreito (360px)** → dock cabe ou rola na horizontal, respeita `safe-area-inset-bottom`, não cobre o VLibras (lado direito, meio da tela) e o conteúdo tem espaço inferior para não ficar atrás do dock. Testado na Task 7.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `vitest.config.ts`, `src/test/setup.ts` | Infra de testes do front |
| `src/styles/vidro.css` | Tokens `--vd-*`, aurora, classes `.vd-glass`, fallbacks de acessibilidade |
| `src/lib/tema-vidro.ts` | Funções puras de tema e movimento + hook `useTemaVidro()` / `useMovimentoPermitido()` |
| `src/components/vidro/aurora-background.tsx` | Fundo fixo |
| `src/components/vidro/glass.tsx` | `GlassCard` (+ Header/Title/Content), `GlassPanel`, `StatTile` |
| `src/components/vidro/week-chart.tsx` + `src/lib/semana.ts` | Gráfico da semana e contagem por dia |
| `src/components/navegacao/use-nav-groups.tsx` | Tipos `NavItem`/`NavGroup` e montagem do menu (extraído de `layout.tsx`) |
| `src/components/vidro/dock-config.ts` + `dock.tsx` | Atalhos por perfil e dock |
| `src/components/vidro/modulos-dialog.tsx`, `command-search.tsx` | "Todos os módulos" e Ctrl K |
| `src/components/vidro/menu-usuario.tsx` | Perfil ativo, trocar papel, sair (vindo do rodapé da sidebar) |
| `src/components/vidro/folha-leitura.tsx` | Folha sólida para telas não migradas |
| `src/components/layout.tsx` | Nova moldura |
| `src/pages/portal-professor/painel-vidro.tsx` + `painel-helpers.ts` | Aba dashboard no layout G |

---

### Task 1: Infra de testes, tokens e resolução de tema

**Files:**
- Modify: `package.json` (devDependencies + script `"test": "vitest run"`)
- Create: `vitest.config.ts` (environment `jsdom`, alias `@` → `src`, `setupFiles: ["src/test/setup.ts"]`), `src/test/setup.ts` (importa `@testing-library/jest-dom/vitest`; mock de `window.matchMedia`)
- Create: `src/styles/vidro.css`; Modify: `src/index.css` (importar `vidro.css`; adicionar JetBrains Mono 500/700 ao import do Google Fonts)
- Create: `src/lib/tema-vidro.ts`
- Modify: `src/App.tsx` (chamar `useTemaVidro()` uma vez no componente raiz)
- Modify: `.specs/features/acessibilidade.md` (seção "Tema de vidro": regras de alto contraste, pausar animações, modo claro/escuro sobre a preferência do aparelho)
- Test: `src/lib/tema-vidro.test.ts`

**Interfaces:**
- Produces:
  - `type TemaVidro = "escuro" | "claro"`
  - `resolverTema(input: { aparelhoEscuro: boolean; classesHtml: string[] }): TemaVidro`
  - `movimentoPermitido(input: { reduzMovimento: boolean; classesHtml: string[] }): boolean`
  - `useTemaVidro(): TemaVidro` — grava `document.documentElement.dataset.vdTema`; reage a `matchMedia("(prefers-color-scheme: dark)")` e a um `MutationObserver` no atributo `class` de `<html>`.
  - `useMovimentoPermitido(): boolean` — mesma técnica, com `(prefers-reduced-motion: reduce)`.
  - CSS: variáveis `--vd-fundo`, `--vd-texto`, `--vd-texto-suave`, `--vd-vidro`, `--vd-vidro-borda`, `--vd-vidro-blur`, `--vd-destaque`, `--vd-aurora-1..4`, `--vd-aurora-opacidade`, `--vd-raio-card: 22px`, `--vd-dock-altura`; classes `.vd-glass`, `.vd-aurora`, `.vd-mono`. Valores por `html[data-vd-tema="escuro"]` / `html[data-vd-tema="claro"]`.

- [ ] **Step 1: Instalar devDependencies e criar config/setup do Vitest**

Run: `pnpm --filter @workspace/seshat add -D vitest@^3.2.7 @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom`
Expected: instala sem erro; `pnpm --filter @workspace/seshat test` roda e diz "No test files found".

- [ ] **Step 2: Escrever os testes que falham**

```ts
// src/lib/tema-vidro.test.ts
describe("resolverTema", () => {
  it("segue o aparelho escuro", () => expect(resolverTema({ aparelhoEscuro: true, classesHtml: [] })).toBe("escuro"));
  it("segue o aparelho claro", () => expect(resolverTema({ aparelhoEscuro: false, classesHtml: [] })).toBe("claro"));
  it("modo-claro vence aparelho escuro", () => expect(resolverTema({ aparelhoEscuro: true, classesHtml: ["a11y-light"] })).toBe("claro"));
  it("modo-escuro vence aparelho claro", () => expect(resolverTema({ aparelhoEscuro: false, classesHtml: ["dark"] })).toBe("escuro"));
});
describe("movimentoPermitido", () => {
  it("permite por padrão", () => expect(movimentoPermitido({ reduzMovimento: false, classesHtml: [] })).toBe(true));
  it("bloqueia com prefers-reduced-motion", () => expect(movimentoPermitido({ reduzMovimento: true, classesHtml: [] })).toBe(false));
  it("bloqueia com pausar animações", () => expect(movimentoPermitido({ reduzMovimento: false, classesHtml: ["a11y-pause-animations"] })).toBe(false));
});
describe("useTemaVidro", () => {
  it("atualiza data-vd-tema quando a classe do html muda, sem recarregar", async () => {
    // matchMedia mockado como claro; renderHook(useTemaVidro) → "claro"
    // document.documentElement.classList.add("dark") → await waitFor: dataset.vdTema === "escuro"
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `pnpm --filter @workspace/seshat test src/lib/tema-vidro.test.ts`
Expected: FAIL (módulo `tema-vidro` não existe).

- [ ] **Step 4: Implementar `src/lib/tema-vidro.ts` e `src/styles/vidro.css`**

No CSS: tokens dos dois temas (valores das Global Constraints); `.vd-glass` com `background: var(--vd-vidro)`, borda, `backdrop-filter`; `@supports not (backdrop-filter: blur(1px))` → fundo sólido (`#1b2a47` escuro, `#ffffff` claro); `html.a11y-high-contrast .vd-glass` → `backdrop-filter: none; background: hsl(var(--card)); border-color: hsl(var(--card-border)); color: hsl(var(--card-foreground))`; `html.a11y-high-contrast .vd-aurora { display: none }`; animação `vd-aurora` (22s, alternate) desligada em `@media (prefers-reduced-motion: reduce)` e `html.a11y-pause-animations`.

- [ ] **Step 5: Rodar e ver passar**

Run: `pnpm --filter @workspace/seshat test src/lib/tema-vidro.test.ts`
Expected: PASS (8 testes).

- [ ] **Step 6: Commit**

```bash
git add artifacts/seshat/package.json pnpm-lock.yaml artifacts/seshat/vitest.config.ts artifacts/seshat/src/test artifacts/seshat/src/styles/vidro.css artifacts/seshat/src/index.css artifacts/seshat/src/lib/tema-vidro.ts artifacts/seshat/src/lib/tema-vidro.test.ts artifacts/seshat/src/App.tsx .specs/features/acessibilidade.md
git commit -m "feat(vidro): tokens, tema por preferência do aparelho e infra de testes"
```

---

### Task 2: Primitivos de vidro

**Files:**
- Create: `src/components/vidro/aurora-background.tsx`, `src/components/vidro/glass.tsx`
- Test: `src/components/vidro/glass.test.tsx`

**Interfaces:**
- Consumes: `useMovimentoPermitido()` (Task 1); classes `.vd-glass`, `.vd-aurora`, `.vd-mono`.
- Produces:
  - `AuroraBackground(): JSX.Element` — `div.vd-aurora` `fixed inset-0 -z-10`, `aria-hidden="true"`.
  - `GlassCard(props: React.HTMLAttributes<HTMLDivElement> & { spotlight?: boolean })`, `GlassCardHeader`, `GlassCardTitle` (renderiza `<h3>`, caixa‑alta, letter‑spacing .08em, 13px), `GlassCardContent` — mesma API de `ui/card` (forwardRef, `className` mesclado com `cn`).
  - `GlassPanel(props: React.HTMLAttributes<HTMLDivElement>)`.
  - `StatTile(props: { valor: React.ReactNode; rotulo: string })` — valor em `.vd-mono` 26px bold.
  - Brilho: com `spotlight` e movimento permitido, `pointermove` de `pointerType === "mouse"` grava `--vd-x` / `--vd-y` (px relativos ao card) no estilo do card; o CSS desenha `radial-gradient(280px circle at var(--vd-x) var(--vd-y), rgba(255,255,255,.20), transparent 60%)` em `::after`.

- [ ] **Step 1: Escrever os testes que falham**

```tsx
it("GlassCard aplica vd-glass e mescla className", () => {
  render(<GlassCard className="p-4" data-testid="c" />);
  expect(screen.getByTestId("c")).toHaveClass("vd-glass", "p-4");
});
it("spotlight grava --vd-x/--vd-y com mouse", () => {
  // useMovimentoPermitido mockado → true
  render(<GlassCard spotlight data-testid="c" />);
  fireEvent.pointerMove(screen.getByTestId("c"), { clientX: 30, clientY: 40, pointerType: "mouse" });
  expect(screen.getByTestId("c").style.getPropertyValue("--vd-x")).toBe("30px");
});
it("spotlight não reage a toque", () => { /* pointerType "touch" → --vd-x vazio */ });
it("spotlight desligado sem movimento permitido", () => { /* mock → false; mouse → --vd-x vazio */ });
it("StatTile mostra valor e rótulo", () => {
  render(<StatTile valor={5} rotulo="aulas hoje" />);
  expect(screen.getByText("5")).toHaveClass("vd-mono");
  expect(screen.getByText("aulas hoje")).toBeInTheDocument();
});
it("AuroraBackground é decorativo", () => {
  const { container } = render(<AuroraBackground />);
  expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/components/vidro/glass.test.tsx` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar os componentes** conforme Interfaces.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS (6 testes).
- [ ] **Step 5: Commit** — `git commit -m "feat(vidro): GlassCard, GlassPanel, StatTile e AuroraBackground"`

---

### Task 3: Gráfico da semana

**Files:**
- Create: `src/lib/semana.ts`, `src/components/vidro/week-chart.tsx`
- Test: `src/lib/semana.test.ts`, `src/components/vidro/week-chart.test.tsx`

**Interfaces:**
- Produces:
  - `contarPorDiaDaSemana(datas: string[], hoje: string): [number, number, number, number, number]` — `datas` e `hoje` no formato `"YYYY-MM-DD"`; conta Seg..Sex da semana de `hoje`; se `hoje` é sábado ou domingo, usa a semana Seg–Sex imediatamente anterior. Parse sempre com `T12:00:00` (evita deslocamento de fuso).
  - `escalaSemana(valores: number[], area: { x0: number; x1: number; topo: number; base: number }): { x: number; y: number }[]` — máximo = `max(valores, 1)`; `x` distribuído igualmente de `x0` a `x1`; `y = base - (v / max) * (base - topo)`.
  - `WeekChart(props: { valores: number[]; rotulos?: string[] })` — SVG `viewBox="0 0 220 96"`, área `{ x0: 14, x1: 206, topo: 16, base: 74 }`, grade tracejada em 0, metade e máximo, área com gradiente de `--vd-destaque`, linha 2.2px, pico destacado (círculo r 4.5 + valor acima), rótulos padrão `["Seg","Ter","Qua","Qui","Sex"]` em y 90; `role="img"` com `aria-label` listando os valores por dia (ex.: "Ocorrências por dia: Seg 2, Ter 4, Qua 3, Qui 6, Sex 3"). Com todos os valores 0, desenha linha na base e não destaca pico.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it("conta a semana de uma quinta-feira", () =>
  expect(contarPorDiaDaSemana(["2026-11-23","2026-11-24","2026-11-24","2026-11-26","2026-11-30"], "2026-11-26")).toEqual([1,2,0,1,0]));
it("no sábado conta a semana que acabou", () =>
  expect(contarPorDiaDaSemana(["2026-11-27","2026-11-23"], "2026-11-28")).toEqual([1,0,0,0,1]));
it("no domingo conta a semana que acabou", () =>
  expect(contarPorDiaDaSemana(["2026-11-27"], "2026-11-29")).toEqual([0,0,0,0,1]));
it("ignora fim de semana e outras semanas", () =>
  expect(contarPorDiaDaSemana(["2026-11-22","2026-11-28","2026-11-16"], "2026-11-26")).toEqual([0,0,0,0,0]));
it("escala os pontos", () =>
  expect(escalaSemana([2,4,3,6,3], { x0: 14, x1: 206, topo: 16, base: 74 })).toEqual([
    { x: 14, y: 74 - (2/6)*58 }, { x: 62, y: 74 - (4/6)*58 }, { x: 110, y: 74 - (3/6)*58 }, { x: 158, y: 16 }, { x: 206, y: 74 - (3/6)*58 },
  ]));
it("valores zerados ficam na base", () =>
  expect(escalaSemana([0,0,0,0,0], { x0: 14, x1: 206, topo: 16, base: 74 }).every(p => p.y === 74)).toBe(true));
```
```tsx
it("WeekChart descreve os valores", () => {
  render(<WeekChart valores={[2,4,3,6,3]} />);
  expect(screen.getByRole("img")).toHaveAccessibleName("Ocorrências por dia: Seg 2, Ter 4, Qua 3, Qui 6, Sex 3");
  expect(screen.getByText("6")).toBeInTheDocument();
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/lib/semana.test.ts src/components/vidro/week-chart.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** `semana.ts` e `week-chart.tsx` conforme Interfaces.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS (7 testes).
- [ ] **Step 5: Commit** — `git commit -m "feat(vidro): gráfico de ocorrências da semana"`

---

### Task 4: Extrair `useNavGroups()` (sem mudar comportamento)

**Files:**
- Create: `src/components/navegacao/use-nav-groups.tsx`
- Modify: `src/components/layout.tsx` (remover `NavItem`, `NavGroup`, `nav`, flags de permissão, `portalHomeUrl`, `portalServiceItems` e a lista `groups` de dentro de `AppSidebar`; `AppSidebar` passa a chamar o hook)
- Test: `src/components/navegacao/use-nav-groups.test.tsx`

**Interfaces:**
- Produces:
  - `export type NavItem = { name: string; href: string; icon: React.ElementType }`
  - `export type NavGroup = { label: string; icon: React.ElementType; color: string; bgColor: string; items: NavItem[]; subGroups?: { label: string; icon: React.ElementType; items: NavItem[] }[] }`
  - `export function useNavGroups(): { groups: NavGroup[]; portalHomeUrl: string; isActive: (href: string) => boolean }` — corpo movido literalmente de `AppSidebar` (`layout.tsx` linhas ~48–360), mesmas regras de `roles`/`permissions`.
  - `export function todasAsRotas(groups: NavGroup[]): NavItem[]` — itens de `items` e de `subGroups[].items`, sem duplicar `href`.

- [ ] **Step 1: Escrever os testes que falham** (mock de `@/contexts/auth` e `wouter`)

```tsx
it("professor recebe o Portal do Professor com Carômetro e Ocorrências", () => {
  // useAuth → { user: { roles: ["professor"], permissions: ["carometro:view","ocorrencias:create"] } }
  const { result } = renderHook(() => useNavGroups());
  const g = result.current.groups.find(g => g.label === "Portal do Professor")!;
  expect(g.items.map(i => i.href)).toEqual(expect.arrayContaining(["/carometro", "/ocorrencias", "/lgpd", "/meu-perfil"]));
  expect(result.current.portalHomeUrl).toBe("/portal-professor");
});
it("estudante não recebe grupos administrativos", () => {
  // roles ["estudante"], permissions []
  expect(result.current.groups.map(g => g.label)).toEqual(["Meu Portal"]);
});
it("todasAsRotas inclui subgrupos e não repete href", () => { /* groups montados à mão com href repetido em items e subGroups */ });
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/components/navegacao` → FAIL.
- [ ] **Step 3: Mover o código** para o hook e ajustar `AppSidebar`.
- [ ] **Step 4: Rodar testes e typecheck**
Run: `pnpm --filter @workspace/seshat test src/components/navegacao && pnpm --filter @workspace/seshat typecheck`
Expected: PASS; typecheck sem erros. (Ajuste a expectativa do teste do estudante se o grupo "Avisos e Informes" também aparecer para ele hoje: o teste deve refletir o comportamento atual, não mudá‑lo.)
- [ ] **Step 5: Commit** — `git commit -m "refactor(nav): extrai useNavGroups do AppSidebar"`

---

### Task 5: Configuração de atalhos e Dock

**Files:**
- Create: `src/components/vidro/dock-config.ts`, `src/components/vidro/dock.tsx`
- Test: `src/components/vidro/dock-config.test.ts`, `src/components/vidro/dock.test.tsx`

**Interfaces:**
- Consumes: `NavGroup`, `todasAsRotas()` (Task 4); `useMovimentoPermitido()` (Task 1).
- Produces:
  - `export type Atalho = { rotulo: string; href: string; icon: React.ElementType; cor: string }`
  - `export const ORDEM_ATALHOS: Record<string, string[]>` — chave = role ou `"padrao"`; `padrao` e `professor` = `["/carometro", "/ocorrencias", "/horarios", "/avisos", "/requerimentos", "/portal-almoxarifado", "/meu-perfil"]`.
  - `export const CORES_DOCK: Record<string, string>` — paleta das Global Constraints (chave = href; `"inicio"` e `"todos"` para Início e Todos os módulos).
  - `export function montarAtalhos(input: { groups: NavGroup[]; portalHomeUrl: string; roles: string[] }): Atalho[]` — primeiro "Início" (`href = portalHomeUrl`, ícone `Home`, cor `CORES_DOCK.inicio`); depois as rotas de `ORDEM_ATALHOS[roles[0]] ?? ORDEM_ATALHOS.padrao` que existem em `todasAsRotas(groups)` (rótulo e ícone vêm do `NavItem`, cor de `CORES_DOCK[href]` ou da `color` do grupo de origem); total máximo 6.
  - `export function tamanhoAmpliado(distancia: number, base: number): number` — `base + max(0, 1 - distancia / 130) * 24`.
  - `Dock(props: { atalhos: Atalho[]; isActive: (href: string) => boolean; onTodosModulos: () => void })` — `<nav aria-label="Navegação principal">`, fixo embaixo e centralizado, `.vd-glass`, `z-40`, `padding-bottom` com `env(safe-area-inset-bottom)`, `overflow-x: auto`; cada atalho é `Link` (wouter) com `aria-label` = rótulo, `aria-current="page"` quando ativo (mais ponto branco abaixo), dica visível no hover/foco; separador; botão "Todos os módulos" (ícone `Menu`). Ampliação via `tamanhoAmpliado` só com movimento permitido e `pointerType === "mouse"`; base 44px, 36px se `innerWidth < 560`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
const grupoProf: NavGroup = { label: "Portal do Professor", icon: X, color: "#16a34a", bgColor: "", items: [
  { name: "Carômetro", href: "/carometro", icon: X }, { name: "Ocorrências", href: "/ocorrencias", icon: X },
  { name: "Almoxarifado", href: "/portal-almoxarifado", icon: X }, { name: "Privacidade & Segurança", href: "/lgpd", icon: X },
  { name: "Meu Perfil", href: "/meu-perfil", icon: X } ] };
it("professor: Início + rotas que ele acessa, na ordem", () =>
  expect(montarAtalhos({ groups: [grupoProf], portalHomeUrl: "/portal-professor", roles: ["professor"] }).map(a => a.href))
    .toEqual(["/portal-professor", "/carometro", "/ocorrencias", "/portal-almoxarifado", "/meu-perfil"]));
it("cores da paleta e da origem", () => {
  const a = montarAtalhos({ groups: [grupoProf], portalHomeUrl: "/portal-professor", roles: ["professor"] });
  expect(a.find(x => x.href === "/carometro")!.cor).toBe("#3b82f6");
  expect(a.find(x => x.href === "/portal-almoxarifado")!.cor).toBe("#16a34a");
});
it("estudante com poucas rotas: sem buracos", () => { /* grupo só com /requerimentos e /meu-perfil → ["/portal", "/requerimentos", "/meu-perfil"] */ });
it("nunca passa de 6", () => { /* grupo com todas as rotas de ORDEM_ATALHOS.padrao → length 6 */ });
it("tamanhoAmpliado", () => {
  expect(tamanhoAmpliado(0, 44)).toBe(68);
  expect(tamanhoAmpliado(65, 44)).toBe(56);
  expect(tamanhoAmpliado(200, 44)).toBe(44);
});
```
```tsx
it("Dock marca a rota ativa e abre Todos os módulos", async () => {
  const onTodos = vi.fn();
  render(<Dock atalhos={atalhos} isActive={h => h === "/carometro"} onTodosModulos={onTodos} />);
  expect(screen.getByRole("link", { name: "Carômetro" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(screen.getByRole("button", { name: "Todos os módulos" }));
  expect(onTodos).toHaveBeenCalled();
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/components/vidro/dock` → FAIL.
- [ ] **Step 3: Implementar** `dock-config.ts` e `dock.tsx`.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS (6 testes).
- [ ] **Step 5: Commit** — `git commit -m "feat(vidro): dock com atalhos por perfil"`

---

### Task 6: "Todos os módulos" e busca Ctrl K

**Files:**
- Create: `src/components/vidro/modulos-dialog.tsx`, `src/components/vidro/command-search.tsx`, `src/lib/filtrar-rotas.ts`
- Test: `src/lib/filtrar-rotas.test.ts`, `src/components/vidro/command-search.test.tsx`

**Interfaces:**
- Consumes: `NavGroup`, `NavItem` (Task 4); `ui/dialog`, `ui/command`.
- Produces:
  - `filtrarGrupos(groups: NavGroup[], termo: string): NavGroup[]` — compara sem acento e sem caixa (`normalize("NFD")` sem marcas) contra `item.name` e `group.label`; grupo cujo rótulo bate mantém todos os itens; mantém subgrupos filtrados; descarta grupos vazios.
  - `ModulosDialog(props: { open: boolean; onOpenChange: (v: boolean) => void; groups: NavGroup[] })` — título "Todos os módulos", campo "Buscar módulo", grupos com ícone e cor, cada item é `Link` que fecha o diálogo; vazio → "Nenhum módulo encontrado para “{termo}”."
  - `CommandSearch(props: { groups: NavGroup[] })` — renderiza o gatilho (`GlassPanel` com texto "Buscar tela…" e `kbd` "Ctrl K") e o `CommandDialog`; atalho global `Ctrl+K`/`⌘K` (ignora quando o foco está em `input`, `textarea` ou `contenteditable`); selecionar item navega com `useLocation()[1]` e fecha.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it("acha sem acento e sem caixa", () =>
  expect(filtrarGrupos(groups, "ocorrencia").flatMap(g => g.items.map(i => i.name))).toContain("Ocorrências"));
it("rótulo do grupo traz todos os itens", () => { /* termo "portal do professor" → 5 itens */ });
it("termo sem resultado devolve []", () => expect(filtrarGrupos(groups, "xyz")).toEqual([]));
```
```tsx
it("Ctrl+K abre e selecionar navega", async () => {
  // Router com memoryLocation; render(<CommandSearch groups={groups} />)
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.type(screen.getByRole("combobox"), "carom");
  await userEvent.click(screen.getByRole("option", { name: /Carômetro/ }));
  expect(location.current).toBe("/carometro");
});
it("Ctrl+K dentro de um input não abre", async () => { /* foco num <input> → dialog ausente */ });
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/lib/filtrar-rotas.test.ts src/components/vidro/command-search.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** os três arquivos.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS (5 testes).
- [ ] **Step 5: Commit** — `git commit -m "feat(vidro): Todos os módulos e busca Ctrl K"`

---

### Task 7: Nova moldura do app

**Files:**
- Create: `src/components/vidro/menu-usuario.tsx` (conteúdo do rodapé da sidebar, `layout.tsx` ~linhas 509–556: perfil ativo, alternar perfil com `switchRole`, nome/e‑mail, sair com `logout`, em `DropdownMenu` disparado por `Avatar`)
- Create: `src/components/vidro/folha-leitura.tsx`
- Modify: `src/components/layout.tsx` (substituir `Layout`), `src/App.tsx` (remover o `<SidebarProvider>` das linhas ~184–190 depois que nenhum componente usar `useSidebar`)
- Delete: `src/components/bottom-nav.tsx` (substituído pelo Dock); `AppSidebar` e `SidebarToggle` saem de `layout.tsx`
- Modify: `.specs/features/pwa.md` (navegação no celular = dock)
- Test: `src/components/layout.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces:
  - `ROTAS_MIGRADAS: readonly string[] = ["/portal-professor"]` (exportada de `folha-leitura.tsx`)
  - `rotaMigrada(location: string): boolean` — `true` se `location` é igual a uma entrada ou começa com `entrada + "/"`.
  - `FolhaLeitura({ children })` — `div` sólido `bg-background text-foreground rounded-[22px] shadow` com padding 16/32px; sem vidro.
  - `Layout({ children })` mantém a assinatura. Estrutura: `AuroraBackground`; barra superior `GlassPanel` sticky (`top: env(safe-area-inset-top)`) com `CommandSearch`, pílula LGPD pendente (comportamento atual), `StatusPill`, `Acessibilidade`, `MenuUsuario`; `<main id="conteudo-principal">` com `max-w-7xl mx-auto`, `padding-bottom: calc(var(--vd-dock-altura) + 24px + env(safe-area-inset-bottom))`, envolvendo `children` em `FolhaLeitura` quando `!rotaMigrada(location)`; `Dock` com `montarAtalhos(...)`; `ModulosDialog`; `LgpdConsentModal`; `SecurityBar` passa para dentro de `MenuUsuario`.
  - Desvio consciente do spec §5.3: a barra superior **não** mostra título da página na etapa 1 (o app não tem fonte de títulos por rota hoje); cada tela mantém o próprio título no conteúdo. Fica para a etapa 2.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it("rotaMigrada", () => {
  expect(rotaMigrada("/portal-professor")).toBe(true);
  expect(rotaMigrada("/portal-professor/x")).toBe(true);
  expect(rotaMigrada("/portal-professores")).toBe(false);
  expect(rotaMigrada("/carometro")).toBe(false);
});
```
```tsx
it("tela não migrada fica na folha de leitura; dock presente; sidebar ausente", () => {
  // auth professor, memoryLocation "/carometro"
  render(<Layout><p>conteudo</p></Layout>);
  expect(screen.getByText("conteudo").closest("[data-folha-leitura]")).not.toBeNull();
  expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
  expect(document.querySelector("[data-sidebar]")).toBeNull();
});
it("rota migrada sem folha de leitura", () => { /* "/portal-professor" → closest("[data-folha-leitura]") === null */ });
it("menu do usuário permite sair", async () => { /* abrir avatar → item "Sair" chama logout */ });
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/components/layout.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** `menu-usuario.tsx`, `folha-leitura.tsx` e o novo `Layout`; remover `bottom-nav.tsx` e o código da sidebar sem uso (`grep -rn "BottomNav\|AppSidebar\|useSidebar" src` deve ficar vazio fora de `ui/sidebar.tsx`).
- [ ] **Step 4: Rodar testes, typecheck e build**
Run: `pnpm --filter @workspace/seshat test && pnpm --filter @workspace/seshat typecheck && pnpm --filter @workspace/seshat build`
Expected: tudo PASS; build gera `dist/public`.
- [ ] **Step 5: Conferência visual (Playwright, 360px e 1280px, temas claro/escuro, alto contraste)**
Run: `pnpm --filter @workspace/seshat dev` + script Playwright local que faz login de teste (ou usa `tests/e2e` existente) e tira screenshots de `/carometro`.
Expected: dock cabe ou rola em 360px; nada fica atrás do dock; VLibras (lateral direita) visível; alto contraste sem vidro/aurora; ligar "Pausar animações" com a página aberta para a aurora na hora.
- [ ] **Step 6: Commit** — `git commit -m "feat(vidro): nova moldura com aurora, barra superior e dock"`

---

### Task 8: Painel do professor no layout G

**Files:**
- Create: `src/pages/portal-professor/painel-helpers.ts`, `src/pages/portal-professor/painel-vidro.tsx`
- Modify: `src/pages/portal-professor/index.tsx` (cabeçalho verde → barra de saudação `GlassPanel`; `TabsList` com pílulas de vidro; aba `dashboard` renderiza `<PainelVidro />`; abas `ocorrencias`, `avisos` e `perfil` envoltas em `FolhaLeitura`; `DashboardTab` antigo removido)
- Test: `src/pages/portal-professor/painel-helpers.test.ts`, `src/pages/portal-professor/painel-vidro.test.tsx`

**Interfaces:**
- Consumes: `GlassCard*`, `GlassPanel`, `StatTile` (Task 2); `WeekChart`, `contarPorDiaDaSemana` (Task 3); `FolhaLeitura` (Task 7); tipos locais `ProfMe`, `Dashboard`, `HorarioCurso`, `AulaSlot`, `Ocorrencia` de `index.tsx` (mover para `painel-helpers.ts` e exportar); `useListEstudantes` de `@workspace/api-client-react`; `useHasPermission` de `@/contexts/auth`; `AvisosWidget`, `CardapioWidget`.
- Produces:
  - `saudacao(hora: number): "Bom dia" | "Boa tarde" | "Boa noite"` — `< 12`, `< 18`, resto.
  - `aulasDoDia(horarios: HorarioCurso[], dia: number): AulaSlot[]` — junta todos os cursos, ordena por `horaInicio`.
  - `turmaPadrao(input: { aulasHoje: AulaSlot[]; agora: string /* "HH:MM" */; disciplinas: ProfMe["disciplinas"] }): string | null` — `turmaId` da aula em andamento (`horaInicio ≤ agora < horaFim`), senão da próxima aula do dia, senão a primeira `turmaId` não nula de `disciplinas`; casa `AulaSlot.turmaSigla` com `disciplinas[].turmaSigla` para obter o id; `null` se não houver turma.
  - `turmasDoProfessor(disciplinas: ProfMe["disciplinas"]): { id: string; sigla: string }[]` — únicas, ordenadas por sigla.
  - `pendentesDeCiencia(ocorrencias: Ocorrencia[]): Ocorrencia[]` — `cienteEm === null`, mais recentes primeiro (`dataOcorrencia` desc), no máximo 5.
  - `PainelVidro(props: { dash: Dashboard; me: ProfMe | undefined })`.

Layout de `PainelVidro` (aba G):
1. Barra `GlassPanel`: data por extenso (`pt-BR`, `weekday long, day 2-digit, month long`) + "{saudacao}, {me.nome}" (sem nome → só a saudação) · `StatTile` "aulas hoje" (`aulasDoDia(dash.horariosPorCurso, dash.diaSemana).length`) e "aguardando ciência" (`pendentesDeCiencia(...).length`).
2. Grade 12 colunas (empilha em 1 coluna < 860px):
   - `GlassCard` 7/12 "Minha agenda": pílulas Seg–Sex (inicial = `dash.diaSemana` se 1–5, senão 1); lista horário (mono) · disciplina · "{turmaSigla} · {sala}". Vazio: "Horários ainda não disponíveis." (`!horariosDisponiveis`) ou "Nenhuma aula neste dia.".
   - `GlassCard spotlight` 5/12 "Ocorrências · semana": `WeekChart` com `contarPorDiaDaSemana(ocorrencias.map(o => o.dataOcorrencia), dash.hoje)`; abaixo, título "Aguardando ciência da família" e a lista **somente leitura** de `pendentesDeCiencia` (estudante, tipo, data). Vazio: "Nenhuma ocorrência aguardando ciência." Ocorrências vêm de `useQuery(["prof-ocorrencias"], GET /api/portal-professor/ocorrencias)` — reutilizar a mesma `queryKey` que `OcorrenciasTab` já usa.
   - `GlassCard` 12/12 "Carômetro · {sigla}" — só se `useHasPermission("carometro:view", "estudantes:view")`; seletor de turma (`turmasDoProfessor`), inicial = `turmaPadrao(...)`; grade de fotos via `useListEstudantes({ turmaId })` (foto com `fotoUrl`, senão iniciais; clique leva a `/estudantes/{id}`). Sem turma: "Nenhuma turma vinculada às suas disciplinas."
3. `AvisosWidget perfil="professores" limite={5}` e `CardapioWidget` dentro de `GlassCard`s (como hoje).

- [ ] **Step 1: Escrever os testes que falham**

```ts
it("saudacao", () => { expect(saudacao(9)).toBe("Bom dia"); expect(saudacao(12)).toBe("Boa tarde"); expect(saudacao(18)).toBe("Boa noite"); });
it("aulasDoDia junta cursos e ordena", () => { /* dois cursos, dia 3 → horários "07:30","08:20","13:30" na ordem */ });
it("turmaPadrao: aula em andamento", () => expect(turmaPadrao({ aulasHoje, agora: "09:40", disciplinas })).toBe("t-2A"));
it("turmaPadrao: próxima aula", () => expect(turmaPadrao({ aulasHoje, agora: "11:00", disciplinas })).toBe("t-1B"));
it("turmaPadrao: sem aula hoje usa a primeira turma", () => expect(turmaPadrao({ aulasHoje: [], agora: "10:00", disciplinas })).toBe("t-1B"));
it("turmaPadrao: sem turma", () => expect(turmaPadrao({ aulasHoje: [], agora: "10:00", disciplinas: [] })).toBeNull());
it("pendentesDeCiencia filtra, ordena e corta em 5", () => { /* 7 sem ciência + 1 ciente → 5, mais recente primeiro */ });
```
```tsx
it("professor sem dados não quebra", () => {
  // dash { horariosDisponiveis: false, horariosPorCurso: [], diaSemana: 6, hoje: "2026-11-28", ... }, me { nome: null, disciplinas: [] }, ocorrências []
  render(<PainelVidro dash={dash} me={me} />);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite)$/);
  expect(screen.getByText("Horários ainda não disponíveis.")).toBeInTheDocument();
  expect(screen.getByText("Nenhuma ocorrência aguardando ciência.")).toBeInTheDocument();
  expect(screen.getByText("Nenhuma turma vinculada às suas disciplinas.")).toBeInTheDocument();
});
it("lista de ocorrências do professor não tem botão Dar ciência", () => {
  expect(screen.queryByRole("button", { name: /Dar ciência/ })).toBeNull();
});
it("trocar o dia da agenda mostra as aulas daquele dia", async () => { /* clica "Qua" → aparece "Lógica de Programação" */ });
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `pnpm --filter @workspace/seshat test src/pages/portal-professor` → FAIL.
- [ ] **Step 3: Implementar** `painel-helpers.ts`, `painel-vidro.tsx` e ajustar `index.tsx`.
- [ ] **Step 4: Rodar tudo**
Run: `pnpm --filter @workspace/seshat test && pnpm --filter @workspace/seshat typecheck && pnpm --filter @workspace/seshat build`
Expected: PASS, sem erros de tipo, build ok.
- [ ] **Step 5: Conferência visual** com conta de professor de teste em `/portal-professor`, 360px e 1280px, temas claro/escuro e alto contraste; comparar com a aba G do mockup.
Expected: mesma disposição da aba G; contraste do texto ≥ 4.5:1 sobre o vidro (checar com o DevTools no ponto mais claro da aurora).
- [ ] **Step 6: Commit** — `git commit -m "feat(portal-professor): painel no layout Vidro + Dock + Noite bento"`
