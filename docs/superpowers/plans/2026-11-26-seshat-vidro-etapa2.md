# Seshat Vidro — Etapa 2 (área de vidro + migração das telas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Todas as telas do Seshat (inclusive `/login` e `/verificar`) passam a viver sobre a aurora com aparência de vidro, sem folha de leitura e sem cores neutras fixas; 4 telas ganham o layout G completo.

**Architecture:** Um manifesto (`migracao.ts`) diz quais rotas e arquivos já foram migrados. Um hook no nível de `App` grava `data-vd-area="vidro"` em `<html>` nessas rotas; uma folha de CSS redefine, sob esse atributo e fora do alto contraste, as variáveis do shadcn para o vidro do tema ativo — assim os componentes atuais (`ui/*`), inclusive os renderizados em portal, ficam de vidro sem reescrita. Migrar uma tela = registrar no manifesto (um teste então exige que o arquivo não tenha cores neutras fixas) e corrigir o que o teste e a conferência visual apontarem.

**Tech Stack:** React 19, Vite, Tailwind v4 (`@custom-variant`), shadcn/Radix, wouter, react-query, Vitest + Testing Library, Playwright (só para conferência visual, fora do repo).

**Spec:** `docs/superpowers/specs/2026-11-26-seshat-vidro-etapa2-design.md` (complementa `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-design.md`; etapa 1 no PR fernandofcursos/seshat#94).

## Global Constraints

- App em `artifacts/seshat` (`@workspace/seshat`); caminhos relativos a ele salvo indicação. Branch `design/vidro-etapa2`.
- Sem dependências de runtime novas; sem mudanças de back‑end, rotas, permissões, API, campos, fluxos ou textos de conteúdo.
- Typecheck: nenhum erro novo em relação ao baseline (95 erros pré‑existentes + os TS6305 da lib `api-client-react` não buildada).
- Alto contraste (`html.a11y-high-contrast`) sempre vence a área de vidro.
- Contraste ≥ 4.5:1 para texto e ≥ 3:1 para elementos não textuais sobre o vidro, nos temas claro e escuro.
- `prefers-reduced-motion` e `html.a11y-pause-animations`: nada novo anima.
- Foco visível em todo controle (`.vd-foco` ou equivalente sobre vidro).
- Cores **com significado** (status, situação, gráficos, cor de grupo) continuam coloridas, ajustadas para o contraste acima; cores **neutras** fixas (`bg-white`, `bg-black`, `text-black`, `(bg|text|border|divide|ring)-(gray|slate|zinc|neutral|stone)-N`) saem.
- "Dar ciência" continua só para estudante e responsável.
- Conferência visual de cada lote: Vite dev server + script Playwright **fora do repo** (no scratchpad da sessão) interceptando `**/api/**` com fixtures; screenshots 360px e 1280px, temas claro e escuro, e uma amostra em alto contraste; parar o dev server e reverter `dev-dist` ao final.

## Review Focus

1. **Diálogo/seletor/toast aberto numa tela migrada** → fundo opaco e legível nos dois temas (eles usam `bg-background`/`bg-popover` e vivem em portal). Conferência visual obrigatória na Task 1 (abrir um diálogo e um select).
2. **Navegar de uma tela migrada para uma não migrada (e voltar)** → `data-vd-area` sai e volta na hora; a folha de leitura reaparece na não migrada. Teste na Task 1.
3. **Alto contraste ligado numa tela migrada** → variáveis de alto contraste valem, sem vidro. Conferência visual na Task 1.
4. **"modo-escuro" do menu com o aparelho claro** → `data-vd-tema="escuro"` e as classes `dark:` das telas migradas passam a valer. Teste do seletor na Task 1 + conferência visual.
5. **`/verificar` aberto por alguém de fora, no celular, com documento inválido/expirado** → resultado inequívoco (cor + ícone + texto) e legível sobre o vidro. Teste na Task 3.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/components/vidro/migracao.ts` | Manifesto: rotas e arquivos migrados, rotas públicas de vidro, `rotaMigrada`, `usaAreaVidro` |
| `src/lib/area-vidro.ts` | Hook `useAreaVidro(location)` que grava/remove `data-vd-area` |
| `src/styles/area-vidro.css` | Variáveis shadcn da área de vidro, fundo transparente, cards com desfoque, desfoque reduzido no celular |
| `src/test/cores-fixas.test.ts` | Garante que arquivos migrados não têm cores neutras fixas |
| `src/components/vidro/marca.tsx` | Marca do Seshat (SVG da antiga sidebar) |
| `src/components/vidro/folha-leitura.tsx` | Folha de leitura (removida na Task 12) |

---

### Task 1: Área de vidro

**Files:**
- Create: `src/components/vidro/migracao.ts`, `src/lib/area-vidro.ts`, `src/styles/area-vidro.css`, `src/test/cores-fixas.test.ts`
- Modify: `src/components/vidro/folha-leitura.tsx` (passa a importar `rotaMigrada` de `migracao.ts`; remove sua cópia de `ROTAS_MIGRADAS`/`rotaMigrada` e atualiza imports em `layout.tsx` e testes), `src/App.tsx` (chama `useAreaVidro(location)` no componente que já tem `location`, antes dos `return` de `/verificar` e `/login`), `src/components/ui/card.tsx` (adiciona `data-slot="card"` no `Card` — nenhuma outra mudança), `src/index.css` (importa `area-vidro.css`; troca a linha 7 por `@custom-variant dark (&:is(.dark *, html[data-vd-area][data-vd-tema="escuro"] *));`)
- Test: `src/components/vidro/migracao.test.ts`, `src/lib/area-vidro.test.ts`, `src/test/cores-fixas.test.ts`

**Interfaces:**
- Produces:
  - `export type Migracao = { rota: string; arquivos: string[] }`
  - `export const MIGRACAO: readonly Migracao[]` — começa com `{ rota: "/portal-professor", arquivos: ["src/pages/portal-professor/index.tsx", "src/pages/portal-professor/painel-vidro.tsx"] }`. Caminhos relativos a `artifacts/seshat`.
  - `export const ROTAS_PUBLICAS_VIDRO: readonly string[] = []` (Task 3 adiciona `/login` e `/verificar`).
  - `export function rotaMigrada(location: string): boolean` — igual à atual (igual ou prefixo `rota + "/"`), sobre `MIGRACAO.map(m => m.rota)`.
  - `export function usaAreaVidro(location: string): boolean` — `rotaMigrada(location) || ROTAS_PUBLICAS_VIDRO.some(r => location === r || location.startsWith(r + "/"))`.
  - `export function useAreaVidro(location: string): void` — em `useLayoutEffect`: `usaAreaVidro(location)` → `document.documentElement.dataset.vdArea = "vidro"`, senão `delete ...dataset.vdArea`; limpa no unmount.
  - `export const PADRAO_CORES_FIXAS: RegExp` (em `cores-fixas.test.ts` ou num helper `src/test/cores-fixas.ts`) = `/\b(?:bg-white|bg-black|text-black|(?:bg|text|border|divide|ring|from|to|via)-(?:gray|slate|zinc|neutral|stone)-\d{2,3})\b/`.
- CSS (`area-vidro.css`), todos os seletores com `html[data-vd-area="vidro"]:not(.a11y-high-contrast)` + `[data-vd-tema="escuro"|"claro"]`:
  - `html` recebe `background: var(--vd-fundo)`; `body` e `#root` ficam `background: transparent`.
  - Variáveis (ponto de partida; o implementador ajusta medindo contraste e registra os valores finais no relatório):

| Variável | Escuro | Claro |
|---|---|---|
| `--background` | `218 50% 15%` | `225 33% 98%` |
| `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--accent-foreground` | `220 100% 98%` | `222 45% 16%` |
| `--card` | `0 0% 100% / 0.12` | `0 0% 100% / 0.55` |
| `--card-border` | `0 0% 100% / 0.28` | `0 0% 100% / 0.85` |
| `--border`, `--input` | `0 0% 100% / 0.22` | `222 45% 16% / 0.14` |
| `--popover` | `218 50% 17%` | `0 0% 100%` |
| `--popover-border` | `0 0% 100% / 0.2` | `222 45% 16% / 0.12` |
| `--muted`, `--secondary`, `--accent` | `0 0% 100% / 0.12` | `222 45% 16% / 0.07` |
| `--muted-foreground` | `220 60% 90%` | `222 25% 32%` |
| `--primary` / `--primary-foreground` | `189 100% 81%` / `218 60% 13%` | `215 35% 26%` / `0 0% 100%` |
| `--ring` | `220 100% 98%` | `222 45% 16%` |

  - `[data-slot="card"]`: `backdrop-filter: blur(18px) saturate(160%)` (claro: `blur(20px) saturate(170%)`) + o véu `--vd-vidro-veu` da etapa 1; `@supports not (backdrop-filter: blur(1px))` → fundo sólido (`--vd-vidro-solido`).
  - `@media (max-width: 639px)`: desfoque `blur(10px)` em `[data-slot="card"]` e `.vd-glass`, e véu mais opaco.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// migracao.test.ts
it("rotaMigrada", () => {
  expect(rotaMigrada("/portal-professor")).toBe(true);
  expect(rotaMigrada("/portal-professor/x")).toBe(true);
  expect(rotaMigrada("/portal-professores")).toBe(false);
});
it("usaAreaVidro inclui rotas públicas de vidro", () => { /* com ROTAS_PUBLICAS_VIDRO vazio: "/login" → false */ });
it("todo arquivo do manifesto existe", () => { /* fs.existsSync para cada caminho em MIGRACAO (relativo a artifacts/seshat) */ });

// area-vidro.test.ts
it("grava e remove data-vd-area ao navegar", () => {
  const { rerender, unmount } = renderHook(({ l }) => useAreaVidro(l), { initialProps: { l: "/portal-professor" } });
  expect(document.documentElement.dataset.vdArea).toBe("vidro");
  rerender({ l: "/carometro" });
  expect(document.documentElement.dataset.vdArea).toBeUndefined();
  rerender({ l: "/portal-professor" });
  expect(document.documentElement.dataset.vdArea).toBe("vidro");
  unmount();
  expect(document.documentElement.dataset.vdArea).toBeUndefined();
});

// cores-fixas.test.ts
it.each(MIGRACAO.flatMap(m => m.arquivos))("%s não tem cores neutras fixas", (arq) => {
  const linhas = fs.readFileSync(path.resolve(__dirname, "../..", arq), "utf8").split("\n");
  const achados = linhas.flatMap((l, i) => PADRAO_CORES_FIXAS.test(l) ? [`${i + 1}: ${l.trim()}`] : []);
  expect(achados).toEqual([]);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `pnpm --filter @workspace/seshat test src/components/vidro/migracao.test.ts src/lib/area-vidro.test.ts src/test/cores-fixas.test.ts` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar** manifesto, hook, CSS, `data-slot`, variante `dark` e ajustes de imports. Se `cores-fixas` acusar algo nos dois arquivos do professor, corrija-os.
- [ ] **Step 4: Rodar tudo** — `pnpm --filter @workspace/seshat test && pnpm --filter @workspace/seshat typecheck` (gate) `&& pnpm --filter @workspace/seshat build` → PASS.
- [ ] **Step 5: Conferência visual** em `/portal-professor`: claro, escuro, alto contraste, 360px e 1280px; **abrir um diálogo, um select e um toast** (Review Focus 1) e conferir fundo opaco legível; ligar "modo-escuro" com aparelho claro e conferir uma classe `dark:` aplicada (Review Focus 4); navegar para `/carometro` e conferir a folha de leitura de volta. Medir contraste de texto normal e `muted-foreground` sobre card no ponto mais claro da aurora; ajustar variáveis se < 4.5:1.
- [ ] **Step 6: Commit** — `git commit -m "feat(vidro): área de vidro com variáveis shadcn e manifesto de migração"`

---

### Task 2: Moldura e componentes compartilhados

**Files:**
- Create: `src/components/vidro/marca.tsx`
- Modify: `src/components/layout.tsx` (marca à esquerda da barra superior), `src/components/instalar-app.tsx` (acima do dock), `src/components/acessibilidade-widget.tsx`, `src/components/cardapio-widget.tsx`, `src/components/status-rede.tsx`, `src/components/lgpd-consent-modal.tsx`, `src/components/acessibilidade.tsx` (cores neutras fixas → tokens)
- Test: `src/components/vidro/marca.test.tsx`, `src/components/layout.test.tsx`, e esses 6 componentes entram numa lista `COMPONENTES_COMPARTILHADOS` verificada pelo `cores-fixas.test.ts`

**Interfaces:**
- Consumes: `useNavGroups()` (`isPortalOnlyUser`, `portalHomeUrl`), `PADRAO_CORES_FIXAS` (Task 1).
- Produces:
  - `Marca(props: { href: string })` — `Link` com o SVG do logo da antiga sidebar (`git show 8c14f73:artifacts/seshat/src/components/layout.tsx`, linhas ~406–413, cores via `currentColor`/tokens em vez de `fill-primary`/`stroke-primary`) + texto "Seshat" visível a partir de `sm`; `aria-label="Seshat — início"`.
  - Na barra superior: `<Marca href={isPortalOnlyUser ? portalHomeUrl : "/"} />` antes da busca.
  - `instalar-app.tsx`: banner com `bottom: calc(var(--vd-dock-altura) + 8px + env(safe-area-inset-bottom))` em vez de `bottom: 0`.
  - `export const COMPONENTES_COMPARTILHADOS: readonly string[]` em `migracao.ts` com os 6 caminhos acima; `cores-fixas.test.ts` passa a iterar `MIGRACAO.flatMap(m => m.arquivos)` + `COMPONENTES_COMPARTILHADOS`.

- [ ] **Step 1: Testes que falham** — `marca.test.tsx`: link com nome acessível "Seshat — início" e `href` dado; `layout.test.tsx`: professor só de portal → marca aponta para `/portal-professor`, admin → `/`; `cores-fixas` com os 6 componentes (falha nos que têm cores fixas).
- [ ] **Step 2: Rodar e ver falhar** — `pnpm --filter @workspace/seshat test src/components/vidro/marca.test.tsx src/components/layout.test.tsx src/test/cores-fixas.test.ts` → FAIL.
- [ ] **Step 3: Implementar** marca, posição do banner e limpeza de cores dos 6 componentes.
- [ ] **Step 4: Rodar tudo** (test, typecheck gate, build) → PASS.
- [ ] **Step 5: Conferência visual** — barra superior com marca em 360px e 1280px; banner de instalação (forçar exibição no script) acima do dock; widget de acessibilidade e cardápio legíveis em claro, escuro e alto contraste.
- [ ] **Step 6: Commit** — `git commit -m "feat(vidro): marca na moldura, banner acima do dock e componentes compartilhados com tokens"`

---

### Task 3: Telas públicas — login, verificar e troca de senha

**Files:**
- Modify: `src/components/vidro/migracao.ts` (`ROTAS_PUBLICAS_VIDRO = ["/login", "/verificar"]`; `COMPONENTES_COMPARTILHADOS` += `src/pages/login/index.tsx`, `src/pages/verificar/index.tsx`, `src/components/change-password-dialog.tsx`), `src/pages/login/index.tsx`, `src/pages/verificar/index.tsx`, `src/components/change-password-dialog.tsx`
- Test: `src/pages/verificar/verificar.test.tsx`, `src/pages/login/login.test.tsx`

**Interfaces:**
- Consumes: `AuroraBackground`, `GlassCard*` (etapa 1), `Marca` (Task 2), `useAreaVidro` já chamado em `App` (Task 1).
- Layout das duas telas: `AuroraBackground` + conteúdo atual dentro de um `GlassCard` centralizado (`max-w-md`, padding 24–32px), `Marca` no topo do cartão (em `/verificar` a marca não é link: `href` opcional em `Marca`, sem `href` renderiza `<div>`). **Sem mudar** campos, placeholders, mensagens, chamadas de API ou fluxo. O heading do login continua casando com `/carômetro/i` (usado por `tests/e2e/login.spec.ts`).
- `/verificar`: cada estado (`carregando`, `valido`, `invalido` com os motivos atuais — assinatura inválida, cancelado, revogado, expirado, não encontrado) mostra cor + ícone + texto; cores semânticas com contraste ≥ 4.5:1 sobre o vidro nos dois temas.

- [ ] **Step 1: Testes que falham**

```tsx
// verificar.test.tsx — mock de fetch
it.each([
  ["ativa", /válid/i],
  ["revogada", /Documento revogado\./],
  ["cancelada", /Documento cancelado pela instituição\./],
])("status %s mostra mensagem e ícone", async (status, texto) => {
  // fetch /api/verificar/v2/status/... → { status, ... } ; render <VerificarPage /> com location /verificar?t=...
  expect(await screen.findByText(texto)).toBeInTheDocument();
  expect(screen.getByRole("img", { hidden: true }) /* ícone do estado */).toBeTruthy();
});
it("renderiza dentro de um cartão de vidro com a marca", () => { /* closest('[data-slot="card"], .vd-glass') não nulo; texto "Seshat" presente */ });
// login.test.tsx
it("mantém heading e campos", () => {
  // render <LoginPage /> com providers mínimos
  expect(screen.getByRole("heading", { name: /carômetro/i })).toBeInTheDocument();
  expect(screen.getByPlaceholderText("email@escola.edu.br ou AB3K9M2P")).toBeInTheDocument();
  expect(screen.getByPlaceholderText("Sua senha")).toBeInTheDocument();
});
```
(Ajuste a forma de passar o token/rota conforme `verificar/index.tsx` já lê — sem mudar essa leitura.)

- [ ] **Step 2: Rodar e ver falhar** — `pnpm --filter @workspace/seshat test src/pages/verificar src/pages/login src/test/cores-fixas.test.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar tudo** (test, typecheck gate, build) → PASS.
- [ ] **Step 5: Conferência visual** — `/login` e `/verificar` (válido, inválido, expirado) em 360px e 1280px, claro/escuro/alto contraste; `ChangePasswordDialog` aberto (forçar `primeiroAcesso` no fixture de `/api/auth/me`).
- [ ] **Step 6: Commit** — `git commit -m "feat(vidro): login, verificar e troca de senha no visual de vidro"`

---

### Tasks 4–7: Telas com layout G completo

Cada uma segue o mesmo molde, com o arquivo e as particularidades abaixo. **Molde:**

**Files:** Modify o arquivo da tela; Create `<pasta da tela>/<nome>-vidro.tsx` com os blocos de layout se o arquivo passar de ~1000 linhas; Modify `src/components/vidro/migracao.ts` (entrada `{ rota, arquivos }`). Test: `<pasta>/<nome>.test.tsx`.

**Interfaces:** Consumes `GlassPanel`, `GlassCard*`, `StatTile`, `WeekChart`/`contarPorDiaDaSemana` quando houver série semanal, `saudacao` (`pages/portal-professor/painel-helpers.ts`), `FolhaLeitura` não é usada. Layout: barra de saudação (`GlassPanel`, h2 com "{saudação}, {nome}" quando a tela já mostra o nome) + `StatTile`s com números que a tela **já calcula** + grade de 12 colunas de `GlassCard`s, empilhando < 860px. **Nenhum dado, texto de conteúdo ou endpoint novo.**

- [ ] **Step 1:** adicionar a entrada no `MIGRACAO` e um teste de render da tela com API simulada (fixtures mínimas) que afirma: os blocos que a tela já mostra continuam presentes (títulos/textos atuais), estão dentro de cards de vidro (`closest('[data-slot="card"], .vd-glass')`) e os estados vazios atuais aparecem com dados vazios.
- [ ] **Step 2:** rodar `pnpm --filter @workspace/seshat test <pasta> src/test/cores-fixas.test.ts` → FAIL (cores fixas + layout).
- [ ] **Step 3:** reorganizar no layout G e trocar cores neutras fixas por tokens; cores semânticas ajustadas ao contraste.
- [ ] **Step 4:** test, typecheck gate, build → PASS.
- [ ] **Step 5:** conferência visual (360/1280, claro/escuro, alto contraste).
- [ ] **Step 6:** commit `feat(vidro): <tela> no layout G`.

| Task | Rota | Arquivo | Particularidades |
|---|---|---|---|
| 4 | `/portal` | `src/pages/portal/index.tsx` (38 cores fixas) | Portal do Estudante; "Dar ciência" continua para o estudante. |
| 5 | `/portal-responsavel` | `src/pages/portal-responsavel/index.tsx` (36) | Um bloco por filho; "Dar ciência" continua para o responsável. |
| 6 | `/` | `src/pages/dashboard.tsx` (30) | Variantes super‑admin, admin, estudante e responsável — um teste por variante (mock de `useAuth`). Os redirecionamentos de perfil (`~linha 1083`) não mudam. |
| 7 | `/calendario` | `src/pages/calendario/index.tsx` (17) | A barra flutuante (`~linha 688`, `fixed bottom-4 z-50 bg-gray-900`) passa a `bottom: calc(var(--vd-dock-altura) + 8px + env(safe-area-inset-bottom))`, `.vd-glass`, e não cobre o dock (teste: o estilo `bottom` usa `--vd-dock-altura`). |

---

### Task 8: Demais telas com cores fixas

**Files:** Modify `migracao.ts` + os arquivos: `src/pages/portal-secretaria/index.tsx` (`/portal-secretaria`), `src/pages/horarios/index.tsx` (`/horarios`), `src/pages/portal-gestora/index.tsx` (`/portal-gestora`), `src/pages/mailer-diagnostico/index.tsx` (`/mailer-diagnostico`), `src/pages/sala-recursos/gestao.tsx`, `professores.tsx`, `analise.tsx` (`/sala-recursos/gestao|professores|analise`), `src/pages/not-found.tsx` (rota coringa: não vai em `MIGRACAO`; entra em `COMPONENTES_COMPARTILHADOS` e herda a área de vidro só depois da Task 12).

- [ ] **Step 1:** adicionar as entradas (inclua no `arquivos` de cada rota os componentes locais da pasta que a tela importa).
- [ ] **Step 2:** `pnpm --filter @workspace/seshat test src/test/cores-fixas.test.ts` → FAIL listando as linhas.
- [ ] **Step 3:** trocar cores neutras fixas por tokens; invólucros de página inteira com `bg-background` → sem fundo (a aurora aparece); superfícies desenhadas à mão → `ui/card`/`GlassCard`; `<table>` cru dentro de card com rolagem horizontal própria.
- [ ] **Step 4:** test, typecheck gate, build → PASS.
- [ ] **Step 5:** conferência visual de cada rota (1280 escuro + 360 claro; alto contraste em uma).
- [ ] **Step 6:** commit `feat(vidro): migra telas com cores fixas restantes`.

---

### Tasks 9–11: Lotes por módulo

Mesmos passos da Task 8 (entrada no manifesto → `cores-fixas` → correções → test/typecheck/build → conferência visual → commit `feat(vidro): migra lote <módulo>`). Em cada rota, além das cores: invólucros de página com `bg-background` saem; classes `dark:` existentes conferidas no escuro.

| Task | Rotas (arquivos em `src/pages/...`) |
|---|---|
| 9 — Carômetro e estudantes | `/carometro` (`seshat.tsx`), `/seshat-usuarios` (`seshat-usuarios.tsx`), `/carometro/equipe-gestora`, `/carometro/administracao`, `/carometro/equipe-pedagogica`, `/carometro/corpo-docente`, `/carometro/apoio-operacional`, `/carometro/usuarios` (`seshat-grupo.tsx` e o que cada rota importar), `/estudantes`, `/estudantes/novo`, `/estudantes/:id` (`estudantes/*`), `/carteiras`, `/leitura-qr`, `/enturmacao` |
| 10 — Cadastros e administração | `/turmas`, `/turnos`, `/cursos`, `/disciplinas`, `/importar` (`importar/*`), `/usuarios`, `/roles`, `/permissoes`, `/auditoria`, `/admin/escolas`, `/lgpd`, `/iso27001` se roteado, `/tipos-ocorrencias`, `/textos-padrao-ocorrencias`, `/meu-perfil` |
| 11 — Pedagógico, comunicação e almoxarifado | `/ocorrencias`, `/avisos`, `/informes`, `/tipos-avisos`, `/requerimentos`, `/requerimentos/analise`, `/requerimentos/tipos`, `/requerimentos/textos-padrao`, `/eeaa/analise`, `/soe/gestao`, `/soe/analise`, `/soe/encaminhar`, `/portal-coordenador`, `/almoxarifado`, `/almoxarifado/catalogo`, `/almoxarifado/movimentos`, `/portal-almoxarifado` |

Mapear rota → arquivo pelos imports de `src/App.tsx`. Rota que não exista em `App.tsx` é ignorada (registrar no relatório).

---

### Task 12: Fim da folha de leitura

**Files:**
- Modify: `src/components/vidro/migracao.ts` (`rotaMigrada` passa a `() => true` documentado, ou o hook deixa de depender dele — escolha registrada no relatório; `MIGRACAO` permanece como lista de arquivos verificados pelo `cores-fixas`), `src/components/layout.tsx` (sem `FolhaLeitura`), `src/lib/area-vidro.ts` (área de vidro em toda rota)
- Delete: `src/components/vidro/folha-leitura.tsx`
- Modify docs: `.specs/features/acessibilidade.md`, `.specs/features/pwa.md`, `.claude/skills/seshat-menu/SKILL.md`, `.claude/skills/seshat-acessibilidade/SKILL.md` (área de vidro, alto contraste vence, `dark:` no vidro), e o spec da etapa 2 com **Status: Implementado**.
- Test: `src/components/layout.test.tsx`, `src/lib/area-vidro.test.ts`

- [ ] **Step 1: Testes que falham** — `layout.test.tsx`: qualquer rota (ex.: `/rota-inexistente`) renderiza sem `[data-folha-leitura]`; `area-vidro.test.ts`: `useAreaVidro("/qualquer")` grava `data-vd-area="vidro"`; um teste que lista as rotas de `src/App.tsx` (regex `path="..."`) e afirma que cada uma está em `MIGRACAO` (garante que nenhuma tela ficou de fora).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** e atualizar docs. `grep -rn "FolhaLeitura\|data-folha-leitura" src` vazio.
- [ ] **Step 4:** test, typecheck gate, build → PASS.
- [ ] **Step 5: Conferência visual final** — uma tela por lote em 360/1280, claro/escuro/alto contraste; `not-found` incluída.
- [ ] **Step 6: Commit** — `git commit -m "feat(vidro): todas as telas na área de vidro; remove folha de leitura"`
