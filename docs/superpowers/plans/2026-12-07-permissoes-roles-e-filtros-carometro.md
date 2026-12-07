# Permissões de roles e filtros do carômetro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Administrador da escola salva permissões de roles não privilegiadas; quem tem `carometro:view` lista turnos, cursos, turmas e disciplinas.

**Architecture:** Um middleware novo `requireQualquerPermissao` em `lib/permissions.ts`. `PUT /api/roles/:id/permissoes` troca a exigência de `admin-escolas:manage` por checagens no handler. Os quatro `GET /` de listagem passam a usar o middleware novo. Sem migração.

**Tech Stack:** Express, Drizzle (mockado nos testes), vitest + supertest (`artifacts/api-server`), React (`artifacts/seshat`).

**Spec:** `docs/superpowers/specs/2026-12-07-permissoes-roles-e-filtros-carometro-design.md`

## Global Constraints

- Mensagem de negação padrão: `{ error: "Permissão negada" }` com status 403 (igual a `requirePermissao`).
- `ROLES_PRIVILEGIADOS = ["super_admin", "administrador_escola"]` (já em `routes/roles.ts`); role privilegiada também é a que tem `admin-escolas:manage`.
- Super admin = quem tem `admin-escolas:manage`; seu comportamento em `PUT /:id/permissoes` não muda.
- `POST /api/roles`, `PUT /api/roles/:id` e `DELETE /api/roles/:id` não mudam. Escritas de turnos/cursos/turmas/disciplinas e todos os `GET /:id` não mudam.
- Testes rodam com `pnpm --filter @workspace/api-server test -- <arquivo>` (ou `cd artifacts/api-server && npx vitest run <arquivo>`). Padrão de mock: ver `src/tests/cursos.test.ts` e `src/tests/permissoes.test.ts` (`mockDb.select.mockReturnValueOnce(makeQuery(...))` na ordem das consultas; `limparCachePermissoes()` no `beforeEach`).

## Review Focus

1. Admin de escola reenvia o conjunto completo de uma role que tem permissões que ele não tem (a tela faz isso): deve salvar (200), pois só as **adicionadas** são checadas. Testado na Task 2.
2. Chave de permissão inexistente ou mal formada (`"lixo"`) enviada por não super admin: 403, nunca 500. Testado na Task 2.
3. `:id` de role inexistente por não super admin: 404 (não 403 nem 500). Testado na Task 2.
4. Usuário com `carometro:view` mas sem `manage` tentando `POST`/`PUT`/`DELETE` nas quatro rotas: continua 403. Testado na Task 3.
5. Usuário sem `carometro:view` e sem `manage` listando: 403. Testado na Task 3.

---

### Task 1: Middleware `requireQualquerPermissao`

**Files:**
- Modify: `artifacts/api-server/src/lib/permissions.ts` (após `requirePermissao`)
- Test: `artifacts/api-server/src/tests/permissoes.test.ts` (novo `describe` ao final)

**Interfaces:**
- Produces: `export function requireQualquerPermissao(...permissoes: string[]): (req: Request, res: Response, next: NextFunction) => Promise<void>` — 401 `{error:"Não autenticado"}` sem `req.usuarioId`; 403 `{error:"Permissão negada"}` se o usuário não tem nenhuma; 500 `{error:"Erro ao verificar permissões"}` se `buscarPermissoes` lançar; senão `next()`.

- [ ] **Step 1: Write the failing tests** em `permissoes.test.ts`, num `describe("requireQualquerPermissao")` que monta um app com `GET /x` protegido por `requireQualquerPermissao("a:manage","b:view")` e usa `makeAuthCookie`:
  - `it("401 sem autenticação")` → status 401.
  - `it("403 quando não tem nenhuma das permissões")` → mock das permissões `[{recurso:"c",acao:"x"}]`, status 403, `body.error === "Permissão negada"`.
  - `it("passa com a segunda permissão")` → mock `[{recurso:"b",acao:"view"}]`, status 200.
  - `it("passa com a primeira permissão")` → mock `[{recurso:"a",acao:"manage"}]`, status 200.
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/tests/permissoes.test.ts` — Expected: FAIL (`requireQualquerPermissao is not a function`).
- [ ] **Step 3: Implement** `requireQualquerPermissao` em `lib/permissions.ts` espelhando `requirePermissao`, com `permissoes.some((p) => doUsuario.includes(p))`.
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS (todos os testes do arquivo).
- [ ] **Step 5: Commit**
```bash
git add artifacts/api-server/src/lib/permissions.ts artifacts/api-server/src/tests/permissoes.test.ts
git commit -m "feat(api): middleware requireQualquerPermissao"
```

---

### Task 2: Admin de escola salva permissões de roles não privilegiadas

**Files:**
- Modify: `artifacts/api-server/src/routes/roles.ts` (rota `PUT /:id/permissoes`, linhas ~157-193)
- Modify: `artifacts/seshat/src/pages/roles/index.tsx` (`onError` em `PermissoesModal.save`, linha ~53)
- Test: `artifacts/api-server/src/tests/roles-permissoes.test.ts` (novo; mesmo esqueleto de mocks de `permissoes.test.ts`, montando `routes/roles.js` em `/api/roles`)

**Interfaces:**
- Consumes: nada da Task 1 (a rota só usa `requirePermissao("roles:manage")` e `buscarPermissoes`).
- Produces: contrato de `PUT /api/roles/:id/permissoes` body `{permissoes: string[]}`:
  - sem `roles:manage` → 403;
  - quem tem `admin-escolas:manage` → comportamento atual (200 `{ok:true,total}`);
  - senão, nesta ordem: role inexistente → 404 `{error:"Role não encontrado"}`; role privilegiada → 403 `{error:"Role privilegiada: somente o super admin pode alterar suas permissões"}`; chave adicionada que é `admin-escolas:manage`, desconhecida ou que o chamador não tem → 403 `{error:"Você não pode conceder a permissão: <chave>"}`; senão grava e responde 200.
- Ordem das consultas `db.select` no handler (os testes mockam nesta ordem): (1) permissões do chamador via `requirePermissao`/`buscarPermissoes` (a segunda chamada vem do cache); (2) role por id; (3) permissões atuais da role (join, para saber se é privilegiada e o que já tem); (4) `permissoesTable` completa.

- [ ] **Step 1: Write the failing tests** (`roles-permissoes.test.ts`), chamador com `roles:manage` e `usuarios:manage`, mais o que cada caso precisa:
  - `it("administrador de escola salva role comum e recebe 200")` → role `{nome:"coordenador"}`, pede `["carometro:view"]`, chamador tem `carometro:view`; esperar 200, `body.total === 1`, `mockDb.delete` e `mockDb.insert` chamados uma vez.
  - `it("403 para role privilegiada por nome")` → role `{nome:"administrador_escola"}`; 403 e `mockDb.delete` não chamado.
  - `it("403 para role que tem admin-escolas:manage mesmo com nome comum")` → role `{nome:"x"}` cujas permissões atuais incluem `admin-escolas:manage`.
  - `it("403 ao adicionar admin-escolas:manage")` → pede `["admin-escolas:manage"]`; `body.error` contém `admin-escolas:manage`.
  - `it("403 ao adicionar permissão que o chamador não tem")` → pede `["turnos:manage"]` sem o chamador tê-la.
  - `it("200 ao reenviar permissão que a role já tem e o chamador não tem")` → role já tem `ocorrencias:view`; chamador não; pede `["ocorrencias:view"]` → 200 (Review Focus 1).
  - `it("403 para chave desconhecida, sem 500")` → pede `["lixo"]` → 403 (Review Focus 2).
  - `it("404 quando a role não existe")` → select da role retorna `[]` → 404 (Review Focus 3).
  - `it("super admin mantém comportamento: salva role privilegiada")` → chamador com `admin-escolas:manage`, role `super_admin`, 200.
  - `it("403 sem roles:manage")`.
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/tests/roles-permissoes.test.ts` — Expected: FAIL (hoje o admin de escola leva 403 em todos os casos, e o super admin passa).
- [ ] **Step 3: Implement** em `roles.ts`: trocar o middleware da rota por `requirePermissao("roles:manage")` apenas; no handler, parse do body como hoje, `const permissoesChamador = await buscarPermissoes(req.usuarioId!)`, `ehSuperAdmin = permissoesChamador.includes("admin-escolas:manage")`; se não for super admin, aplicar a validação na ordem do contrato acima, extraindo a lógica para uma função local `validarEdicaoPorAdminEscola({ role, permissoesAtuaisDaRole, chavesPedidas, permissoesChamador }): { status: 403; error: string } | null` (testável e sem I/O). "Adicionadas" = `chavesPedidas` que não estão em `permissoesAtuaisDaRole`. Gravação, auditoria e resposta como hoje.
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS.
- [ ] **Step 5: Front** — em `PermissoesModal.save`, `onError` mostra `description` com a mensagem do servidor: usar `(err as ApiError<{error?: string}>).data?.error` (import de `ApiError` de `@workspace/api-client-react` se exportado; senão checar `err instanceof Error && "data" in err`), mantendo o `title: "Erro ao salvar permissões"`.
- [ ] **Step 6: Run** `cd artifacts/seshat && npx vitest run src/pages` e `cd artifacts && npx tsc --noEmit -p seshat` (ou o script `typecheck` do pacote) — Expected: PASS, sem erros de tipo.
- [ ] **Step 7: Commit**
```bash
git add artifacts/api-server/src/routes/roles.ts artifacts/api-server/src/tests/roles-permissoes.test.ts artifacts/seshat/src/pages/roles/index.tsx
git commit -m "fix(roles): administrador da escola edita permissões de roles não privilegiadas"
```

---

### Task 3: Filtros do carômetro (turnos, cursos, turmas, disciplinas)

**Files:**
- Modify: `artifacts/api-server/src/routes/turnos.ts:12`, `cursos.ts:12`, `turmas.ts:39`, `disciplinas.ts:51` (somente o `GET "/"`: `requirePermissao("<r>:manage")` → `requireQualquerPermissao("<r>:manage", "carometro:view")`; ajustar o import)
- Test: `artifacts/api-server/src/tests/filtros-carometro.test.ts` (novo)

**Interfaces:**
- Consumes: `requireQualquerPermissao(...permissoes: string[])` da Task 1.
- Produces: `GET /api/{turnos,cursos,turmas,disciplinas}` responde 200 para quem tem `<r>:manage` ou `carometro:view`; 403 para os demais.

- [ ] **Step 1: Write the failing tests** (`filtros-carometro.test.ts`; mocks do `@workspace/db` com as tabelas das quatro rotas, no estilo de `cursos.test.ts`; montar os quatro routers). Usar `it.each` sobre `[["turnos","turnos"],["cursos","cursos"],["turmas","turmas"],["disciplinas","disciplinas"]]`:
  - `it.each("200 listando só com carometro:view")` → permissões `[{recurso:"carometro",acao:"view"}]`; status 200 e `Array.isArray(body)`. Para `turmas`, o handler faz `if (!req.escolaId)` → `buscarPermissoes`; o teste deve definir `escolaId` via middleware de teste (`req.escolaId = "escola-1"`) antes do router.
  - `it.each("200 listando só com <r>:manage")` (regressão).
  - `it.each("403 sem carometro:view nem manage")` → permissões `[{recurso:"outro",acao:"x"}]` (Review Focus 5).
  - `it.each("403 em POST só com carometro:view")` → `POST /api/<r>` com body `{}`; status 403 (Review Focus 4). Complementar com `DELETE /api/<r>/x` para `cursos`.
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/tests/filtros-carometro.test.ts` — Expected: FAIL (os testes "200 só com carometro:view" levam 403).
- [ ] **Step 3: Implement** a troca nas quatro rotas, só no `GET "/"`.
- [ ] **Step 4: Run** `cd artifacts/api-server && npx vitest run` — Expected: PASS em toda a suíte (inclui `cursos.test.ts`, `permissoes.test.ts` etc.).
- [ ] **Step 5: Docs** — em `.specs/features/rbac.md` registrar a regra (editar roles não privilegiadas; listagens aceitam `carometro:view`); em `.claude/skills/seshat-menu/SKILL.md` acrescentar uma linha na tabela do grupo Modulação/Carômetro dizendo que as listagens de turnos, cursos, turmas e disciplinas aceitam `carometro:view`.
- [ ] **Step 6: Commit**
```bash
git add artifacts/api-server/src/routes artifacts/api-server/src/tests/filtros-carometro.test.ts .specs/features/rbac.md .claude/skills/seshat-menu/SKILL.md
git commit -m "feat(api): carometro:view lista turnos, cursos, turmas e disciplinas"
```

---

## Self-review

- **Cobertura do spec:** §4.1 → Task 1; §4.2 → Task 2 (inclui 404, privilegiada, escalada; front com mensagem do servidor); §4.3 → Task 3; §4.4 testes → todas; §4.5 doc → Task 3 Step 5.
- **Refinamento em relação ao spec:** a checagem de escalada vale só para permissões **adicionadas** (o spec §4.2 item 3 foi atualizado para refletir isso).
- **Consistência de nomes:** `requireQualquerPermissao` (Task 1) é o mesmo usado na Task 3; mensagens de erro da Task 2 estão definidas uma vez no contrato.
- **Proporção:** plano curto; corpos de código ficam com o implementador.
