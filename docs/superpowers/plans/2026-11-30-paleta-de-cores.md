# Paleta de cores por pessoa + abertura em modo escuro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Seshat abre em modo escuro e cada pessoa escolhe uma paleta de cores de destaque, gravada na conta e reaplicada em qualquer login.

**Architecture:** Coluna `usuarios.paleta` + `PUT /api/auth/me/paleta`; `GET /api/auth/me` devolve `paleta`. No front, `data-vd-paleta` no `<html>` ativa blocos de variáveis em `styles/paletas.css` (mesmo padrão de `data-vd-tema`). Um espelho em `localStorage` (`seshat:paleta`) mais um script em `index.html` evitam o "piscar"; o servidor sempre vence e o logout apaga o espelho.

**Tech Stack:** React 19 + Vite + Tailwind v4 + shadcn/Radix (`artifacts/seshat`), Express + Drizzle (`artifacts/api-server`, `lib/db`), OpenAPI/orval (`lib/api-spec`), Vitest (+ jsdom, supertest).

**Spec:** `docs/superpowers/specs/2026-11-30-paleta-de-cores-design.md`

## Global Constraints

- A paleta muda **só** `--vd-aurora-1..4`, `--vd-destaque` e `--primary` (formato HSL sem `hsl()`, ex.: `189 100% 81%`). Nunca fundo, texto, `--primary-foreground` nem escuro/claro.
- Seletores de paleta sempre com `:not(.a11y-high-contrast)`; alto contraste vence.
- Contraste: texto/realce ≥ 4.5:1, elementos ≥ 3:1, em escuro **e** claro, para toda paleta.
- Tema padrão escuro sem consultar `prefers-color-scheme`; só `a11y-light` leva ao claro.
- A paleta é da **conta** (`req.usuarioId`), não do papel ativo.
- Ids permitidos: `floresta`, `por-do-sol`, `violeta`, `rosa`, `grafite`. `null` = padrão (Oceano, as cores de hoje).
- Chave do espelho: `seshat:paleta`, valor `{"usuarioId": string, "paleta": string | null}`.
- Sem novas dependências. Schema aplicado por `drizzle-kit push` automático (sem arquivo de migração).
- TDD em todo código novo; um commit por task. Comandos: front `pnpm --filter @workspace/seshat exec vitest run <arquivo>`; API `pnpm --filter @workspace/api-server exec vitest run <arquivo>`.

## Review Focus

1. `PUT` com id desconhecido, tipo errado (número, objeto), string vazia ou corpo ausente → 400 e nada gravado.
2. Banco com um id que não está mais na lista (ex.: paleta removida num deploy futuro) → `/me` devolve `null` e o front usa o padrão, sem quebrar.
3. `localStorage` que lança exceção (modo privado/bloqueado) → app funciona, paleta do servidor ainda aplica.
4. Espelho de **outra** pessoa no navegador → após `/me`, vale a paleta do servidor e o espelho é reescrito com o id atual.
5. `PUT` falha (rede, 401, 500) → paleta volta à anterior, toast de erro, espelho intacto.

---

### Task 1: API — coluna, `GET /me` e `PUT /me/paleta`

**Files:**
- Create: `artifacts/api-server/src/lib/paletas.ts`
- Modify: `lib/db/src/schema/usuarios.ts` (coluna), `artifacts/api-server/src/routes/auth.ts` (`GET /me` ~linha 272; nova rota logo após), `lib/api-spec/openapi.yaml` (`/auth/me` e schema `AuthMe` ~linha 1507; novo path `/auth/me/paleta`)
- Test: `artifacts/api-server/src/tests/auth-paleta.test.ts`

**Interfaces:**
- Produces: `PALETA_IDS: readonly ["floresta","por-do-sol","violeta","rosa","grafite"]`, `type PaletaId`, `paletaValida(v: unknown): v is PaletaId` em `api-server/src/lib/paletas.ts`; coluna `usuariosTable.paleta` (`varchar(20)`, nula); `GET /api/auth/me` → campo `paleta: PaletaId | null`; `PUT /api/auth/me/paleta` body `{ paleta: PaletaId | null }` → `204`.

- [ ] **Step 1: Write the failing tests** em `auth-paleta.test.ts`, reaproveitando o cabeçalho de mocks e `buildApp` de `auth.test.ts` (acrescente `paleta: "paleta"` ao mock de `usuariosTable`):
  - `GET /me devolve paleta salva` (fixture com `paleta: "violeta"` → `res.body.paleta === "violeta"`).
  - `GET /me devolve null quando não há paleta`.
  - `GET /me devolve null quando o banco guarda id fora da lista` (fixture `paleta: "removida"` → `null`) *(Review Focus 2)*.
  - `PUT /me/paleta` com `{paleta:"floresta"}` → 204 e `mockDb.update` chamado uma vez; com `{paleta:null}` → 204.
  - `PUT` rejeita com 400 e **sem** chamar `mockDb.update`: `{paleta:"neon"}`, `{paleta:""}`, `{paleta:7}`, `{paleta:{}}`, corpo vazio `{}` *(Review Focus 1)*.
  - `PUT` sem cookie → 401.
  - `paletaValida` unitário: aceita os 5 ids; rejeita `null`, `undefined`, `"Floresta"`, `"oceano"`.

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/api-server exec vitest run src/tests/auth-paleta.test.ts`
  Expected: FAIL (módulo `paletas` não existe / rota 404).

- [ ] **Step 3: Implement** — `PALETA_IDS`/`paletaValida` em `lib/paletas.ts`; coluna `paleta: varchar("paleta", { length: 20 })` em `usuarios.ts`; incluir `paleta` no `select` do `GET /me` e responder `paleta: paletaValida(usuario.paleta) ? usuario.paleta : null`; `PUT /me/paleta` com `requireAuth`, valida com zod (`z.union([z.enum(PALETA_IDS), z.null()])`, campo obrigatório), faz `update ... set { paleta, atualizadoEm: new Date() } where id = req.usuarioId`, grava `registrarAuditoria` como `change-password` faz, responde 204; erro inesperado → 500 `{ error: "Erro ao salvar paleta" }`. Atualizar `openapi.yaml` (campo `paleta` nullable em `AuthMe`, operação `updateMePaleta`) e rodar `pnpm --filter @workspace/api-spec run codegen`.

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/api-server exec vitest run src/tests/auth-paleta.test.ts src/tests/auth.test.ts`
  Expected: PASS (inclui os testes antigos de `auth`). Depois `pnpm -w run typecheck` sem erros.

- [ ] **Step 5: Commit**
```bash
git add lib/db lib/api-spec lib/api-zod lib/api-client-react artifacts/api-server
git commit -m "feat(api): paleta de cores por usuário (GET /me e PUT /me/paleta)"
```

---

### Task 2: Padrão escuro (`resolverTema`)

**Files:**
- Modify: `artifacts/seshat/src/lib/tema-vidro.ts` (`resolverTema`, `temaAtual`, `useTemaVidro`), `artifacts/seshat/src/lib/tema-vidro.test.ts`, `artifacts/seshat/src/components/vidro/glass.test.tsx` e `dock.test.tsx` **somente se** quebrarem por depender de `matchMedia` claro

**Interfaces:**
- Produces: `resolverTema(input: { classesHtml: string[] }): TemaVidro` — `"claro"` só com `a11y-light`; senão `"escuro"`. O campo `aparelhoEscuro` sai da assinatura e da consulta `QUERY_ESCURO`; `observar` passa a observar só as classes de `<html>` para o tema (a query de movimento continua em `useMovimentoPermitido`).

- [ ] **Step 1: Write the failing tests** em `tema-vidro.test.ts` (substituindo os 4 de `resolverTema`):
  - `sem classes → escuro, mesmo com aparelho claro` (mock de `matchMedia` com `matches:false`; `resolverTema({classesHtml: []})` → `"escuro"`).
  - `a11y-light → claro`; `dark → escuro`; `a11y-light e dark juntos → claro`.
  - `useTemaVidro`: com `matchMedia` sempre `matches:false`, `result.current === "escuro"` e `dataset.vdTema === "escuro"`; ao adicionar `a11y-light` em `<html>` passa a `"claro"` sem recarregar.

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/lib/tema-vidro.test.ts`
  Expected: FAIL (tipo/valor antigo).

- [ ] **Step 3: Implement** a nova assinatura e remover a dependência de `prefers-color-scheme` no tema. Ajustar chamadas existentes (`grep resolverTema`).

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/seshat exec vitest run` e `pnpm --filter @workspace/seshat run typecheck`
  Expected: PASS na suíte inteira do front.

- [ ] **Step 5: Commit**
```bash
git add artifacts/seshat/src
git commit -m "feat(tema): abre sempre em modo escuro; só a11y-light leva ao claro"
```

---

### Task 3: Paletas — ids, CSS, `aplicarPaleta` e espelho

**Files:**
- Create: `artifacts/seshat/src/lib/paleta-ids.ts`, `artifacts/seshat/src/lib/paleta-vidro.ts`, `artifacts/seshat/src/styles/paletas.css`
- Modify: `artifacts/seshat/src/index.css` (importar `./styles/paletas.css` depois de `area-vidro.css`)
- Test: `artifacts/seshat/src/lib/paleta-vidro.test.ts`, `artifacts/seshat/src/styles/paletas.test.ts`, `artifacts/api-server/src/tests/paletas-paridade.test.ts`

**Interfaces:**
- Produces (`paleta-ids.ts`, sem imports): `PALETA_IDS` (mesma lista de Task 1), `type PaletaId`, `ehPaletaId(v: unknown): v is PaletaId`.
- Produces (`paleta-vidro.ts`):
  - `PALETAS: readonly { id: PaletaId | null; nome: string; amostra: [string, string, string, string] }[]` — primeira entrada `{ id: null, nome: "Oceano (padrão)" }`, depois Floresta, Pôr do sol, Violeta, Rosa, Grafite.
  - `aplicarPaleta(id: PaletaId | null): void` — grava/remove `document.documentElement.dataset.vdPaleta`.
  - `lerEspelho(): { usuarioId: string; paleta: PaletaId | null } | null`, `gravarEspelho(usuarioId: string, paleta: PaletaId | null): void`, `limparEspelho(): void` — todos com `try/catch`; nunca lançam.

- [ ] **Step 1: Write the failing tests**
  - `paleta-vidro.test.ts`: `aplicarPaleta("violeta")` → `dataset.vdPaleta === "violeta"`; `aplicarPaleta(null)` remove o atributo; `ehPaletaId` aceita os 5 e rejeita `"oceano"`, `null`, `7`; `gravarEspelho`/`lerEspelho` fazem ida e volta; `lerEspelho` devolve `null` para JSON inválido, id desconhecido ou formato errado; com `Storage.prototype.getItem`/`setItem` mockados para lançar, nenhuma função lança e `lerEspelho()` → `null` *(Review Focus 3)*; `PALETAS` tem 6 entradas, ids únicos, todo `id` não nulo passa `ehPaletaId`.
  - `paletas.test.ts` (parseia `paletas.css` como `cores-fixas.test.ts` faz com arquivos): existe bloco para cada id × `escuro` e `claro`; cada seletor contém `:not(.a11y-high-contrast)`; cada bloco define exatamente `--vd-aurora-1..4`, `--vd-destaque`, `--primary` e **nenhuma outra** variável; contraste (função `razaoContraste` local ao teste) de `--vd-destaque` sobre `--vd-fundo` (`#0d1b33` escuro / `#eef0f6` claro) ≥ 4.5; de `--primary` sobre o fundo ≥ 3; de `--primary-foreground` do tema (escuro `218 60% 13%`, claro `0 0% 100%`, lidos de `area-vidro.css`) sobre `--primary` ≥ 4.5.
  - `paletas-paridade.test.ts` (API): `PALETA_IDS` de `api-server/src/lib/paletas.ts` é igual a `PALETA_IDS` de `../../../seshat/src/lib/paleta-ids` (importação relativa; se o tsconfig impedir, ler o arquivo com `fs` e extrair a lista).

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/lib/paleta-vidro.test.ts src/styles/paletas.test.ts`
  Expected: FAIL (arquivos não existem).

- [ ] **Step 3: Implement** os três arquivos. CSS: seletor `html[data-vd-area="vidro"]:not(.a11y-high-contrast)[data-vd-paleta="<id>"][data-vd-tema="escuro"|"claro"]` (especificidade acima de `area-vidro.css`). Cores: parta de Floresta (verdes/teal), Pôr do sol (laranja/âmbar/rosa), Violeta, Rosa, Grafite (cinza-azulado de baixa saturação); ajuste cada valor até o teste de contraste passar. Escuro: `--primary` claro (como o ciano `189 100% 81%` atual); claro: `--primary` escuro (como `215 35% 26%`).

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/lib src/styles` e `pnpm --filter @workspace/api-server exec vitest run src/tests/paletas-paridade.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add artifacts/seshat/src artifacts/api-server/src/tests
git commit -m "feat(tema): paletas de destaque, aplicarPaleta e espelho em localStorage"
```

---

### Task 4: Sessão — aplicar no `/me`, trocar paleta, limpar no logout

**Files:**
- Modify: `artifacts/seshat/src/contexts/auth.tsx` (`AuthUser`, `AuthCtx`, `AuthProvider`)
- Test: `artifacts/seshat/src/contexts/auth-paleta.test.tsx`

**Interfaces:**
- Consumes: `aplicarPaleta`, `lerEspelho`, `gravarEspelho`, `limparEspelho`, `ehPaletaId` (Task 3); `PUT /api/auth/me/paleta` (Task 1).
- Produces: `AuthUser.paleta: PaletaId | null`; `AuthCtx.escolherPaleta(id: PaletaId | null): Promise<boolean>` — aplica na hora, grava via PUT, devolve `true`/`false`; em falha volta à paleta anterior e devolve `false`.

- [ ] **Step 1: Write the failing tests** (mock de `fetch`, render de `AuthProvider` com um consumidor de teste):
  - `/me` com `paleta:"rosa"` → `dataset.vdPaleta === "rosa"` e espelho `{usuarioId, paleta:"rosa"}` gravado.
  - `/me` com `paleta:null` → atributo ausente e espelho com `paleta:null`.
  - `/me` com id desconhecido (`"removida"`) → atributo ausente, sem lançar *(Review Focus 2)*.
  - Espelho de outra pessoa (`usuarioId` diferente, `paleta:"violeta"`) + `/me` com `paleta:"floresta"` → atributo `floresta` e espelho reescrito com o id atual *(Review Focus 4)*.
  - `escolherPaleta("violeta")` com PUT `204` → atributo `violeta` imediatamente (antes do PUT resolver), espelho atualizado, resolve `true`; corpo enviado `{"paleta":"violeta"}` com `credentials:"include"`.
  - `escolherPaleta("violeta")` com PUT `500` e depois com `fetch` rejeitando → atributo volta ao valor anterior, espelho inalterado, resolve `false` *(Review Focus 5)*.
  - `logout` e `/me` 401 (callback de erro de auth) → atributo removido e espelho apagado.
  - `localStorage` lançando exceção → `/me` com `paleta:"rosa"` ainda aplica o atributo *(Review Focus 3)*.

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/contexts/auth-paleta.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement** — efeito em `AuthProvider` que, quando `user` muda, valida `user.paleta` com `ehPaletaId` (inválido → `null`), chama `aplicarPaleta` + `gravarEspelho(user.id, …)`; `escolherPaleta` com atualização otimista via `setUser` + rollback; em `logout` e no `setAuthErrorCallback` chamar `aplicarPaleta(null)` + `limparEspelho()`. Incluir `escolherPaleta` no `value` do contexto e no default.

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/contexts` e `pnpm --filter @workspace/seshat run typecheck`
  Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add artifacts/seshat/src/contexts
git commit -m "feat(auth): aplica, troca e limpa a paleta junto com a sessão"
```

---

### Task 5: Sem piscar — script de abertura em `index.html`

**Files:**
- Modify: `artifacts/seshat/index.html` (script inline no `<head>`, antes de qualquer CSS, com `id="paleta-boot"`)
- Test: `artifacts/seshat/src/lib/paleta-boot.test.ts`

**Interfaces:**
- Consumes: formato do espelho da Task 3 (`seshat:paleta`).
- Produces: script que lê o espelho e, se `paleta` for string `/^[a-z-]{1,20}$/`, define `data-vd-paleta` em `<html>`; qualquer erro é engolido.

- [ ] **Step 1: Write the failing test** — lê `index.html`, extrai o conteúdo de `<script id="paleta-boot">`, executa com `new Function(código)()` em jsdom:
  - com `localStorage["seshat:paleta"] = {"usuarioId":"u1","paleta":"violeta"}` → `dataset.vdPaleta === "violeta"`.
  - com `paleta:null`, chave ausente, JSON inválido ou `paleta:"<script>"` → atributo ausente.
  - com `getItem` lançando exceção → não lança e atributo ausente.
  - o script aparece no HTML **antes** de `<link rel="stylesheet"` e de `/src/main.tsx`.

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/lib/paleta-boot.test.ts`
  Expected: FAIL (script não existe).

- [ ] **Step 3: Implement** o script inline (IIFE com `try/catch`, ~6 linhas). Se a CSP do projeto (`nginx/`) bloquear script inline, usar o mesmo mecanismo que o bloco inline do VLibras no fim do `index.html` já usa e registrar o hash/nonce necessário.

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/lib/paleta-boot.test.ts`
  Expected: PASS. Conferir `grep -n "script-src" -r nginx` e ajustar CSP se necessário.

- [ ] **Step 5: Commit**
```bash
git add artifacts/seshat/index.html artifacts/seshat/src/lib/paleta-boot.test.ts nginx
git commit -m "feat(tema): aplica a paleta salva antes da primeira pintura"
```

---

### Task 6: Seletor "Paleta de cores" no menu do usuário

**Files:**
- Create: `artifacts/seshat/src/components/vidro/seletor-paleta.tsx`
- Modify: `artifacts/seshat/src/components/vidro/menu-usuario.tsx` (item novo entre "Meu perfil" e o bloco de perfis)
- Test: `artifacts/seshat/src/components/vidro/seletor-paleta.test.tsx`

**Interfaces:**
- Consumes: `PALETAS` (Task 3), `useAuth().user.paleta` e `escolherPaleta` (Task 4), `useToast` de `@/hooks/use-toast`.
- Produces: `SeletorPaleta(): JSX.Element` — `Dialog` (shadcn) aberto por um `DropdownMenuItem` "Paleta de cores"; grade `grid-cols-3`, cada amostra um `<button type="button">` com as 4 cores, o nome em texto, `aria-pressed` na atual, alvo ≥ 44px.

- [ ] **Step 1: Write the failing tests** (render com contexto de auth mockado):
  - abrir o dialog lista as 6 paletas pelo nome; a atual tem `aria-pressed="true"` e as demais `"false"`; com `user.paleta === null`, "Oceano (padrão)" está pressionada.
  - clicar em "Violeta" chama `escolherPaleta("violeta")`; clicar em "Oceano (padrão)" chama `escolherPaleta(null)`.
  - quando `escolherPaleta` resolve `false` → toast de erro "Não foi possível salvar a paleta." (variante destrutiva).
  - o dialog tem `DialogTitle` "Paleta de cores" e `DialogDescription` (leitor de tela); teclas Tab/Enter alcançam e acionam as amostras.
  - `MenuUsuario` aberto mostra o item "Paleta de cores".

- [ ] **Step 2: Run to verify fail**
  Run: `pnpm --filter @workspace/seshat exec vitest run src/components/vidro/seletor-paleta.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement** `SeletorPaleta` e inserir no `MenuUsuario`. O item do dropdown abre o dialog sem fechar o foco de forma quebrada (`onSelect={(e) => e.preventDefault()}` + estado `open`, como outros itens do projeto que abrem dialog a partir de dropdown — conferir com `grep -rn "DropdownMenuItem" -A3 src/components | grep -i dialog`). Cores das amostras vêm de `PALETAS[i].amostra`; **nunca** `bg-white`/`text-gray-*` (há teste `cores-fixas`).

- [ ] **Step 4: Run to verify pass**
  Run: `pnpm --filter @workspace/seshat exec vitest run` e `pnpm --filter @workspace/seshat run typecheck`
  Expected: PASS na suíte inteira (incluindo `cores-fixas.test.ts`).

- [ ] **Step 5: Commit**
```bash
git add artifacts/seshat/src/components/vidro
git commit -m "feat(menu): seletor de paleta de cores no menu do usuário"
```

---

### Task 7: Documentação (SDD) e conferência final

**Files:**
- Modify: `.specs/features/acessibilidade.md`, `.claude/skills/seshat-acessibilidade/SKILL.md`, `docs/superpowers/specs/2026-11-26-seshat-vidro-dock-design.md` (§5.1 "Tema padrão"), `.specs/features/auth.md`
- Create: `.specs/features/paleta-de-cores.md`

- [ ] **Step 1: Atualizar docs** — `acessibilidade.md` e a skill: tema padrão escuro, só `a11y-light` leva ao claro, alto contraste e modo claro vencem a paleta; `auth.md`: campo `paleta` em `/me` e `PUT /me/paleta`; design do vidro §5.1: nota "substituído por 2026-11-30-paleta-de-cores-design.md"; `paleta-de-cores.md`: resumo do comportamento, ids, espelho, logout, limites (paleta só muda destaque).
- [ ] **Step 2: Rodar tudo**
  Run: `pnpm -w run typecheck && pnpm --filter @workspace/seshat exec vitest run && pnpm --filter @workspace/api-server exec vitest run`
  Expected: tudo PASS, sem erros de tipo.
- [ ] **Step 3: Conferência visual** (skill `run`): para cada paleta × (escuro, claro, alto contraste) em 360px e 1280px, capturar a tela inicial e o dialog do seletor; confirmar que alto contraste ignora a paleta e que, após logout e novo login, a paleta escolhida volta.
- [ ] **Step 4: Commit**
```bash
git add .specs .claude docs
git commit -m "docs: spec da paleta de cores, tema padrão escuro e acessibilidade"
```

---

## Self-Review

- **Cobertura do spec:** §5.1 dados/API → T1; §5.2 aplicação/CSS/paletas → T3; §5.3 padrão escuro e precedência → T2 (+ `:not(.a11y-high-contrast)` testado em T3); §5.4 sem piscar/sem vazar → T3 (espelho), T4 (id e logout), T5 (script); §5.5 seletor → T6; §6 restrições (SDD, TDD) → T7 e Global Constraints; §7 itens do builder (valores das cores, lista compartilhada, script, layout, testes) → T3, T3, T5, T6, todos.
- **Consistência de tipos:** `PaletaId`, `ehPaletaId`/`paletaValida`, `aplicarPaleta`, `lerEspelho`/`gravarEspelho`/`limparEspelho`, `escolherPaleta(id): Promise<boolean>` e `AuthUser.paleta` são usados com os mesmos nomes de T3 a T6.
- **Review Focus:** itens 1→T1, 2→T1 e T4, 3→T3 e T4, 4→T4, 5→T4.
- **Aviso:** o espelho pode mostrar a paleta anterior na tela de login se a pessoa fechou o navegador sem sair; o `/me` corrige no login (aceito no spec).
