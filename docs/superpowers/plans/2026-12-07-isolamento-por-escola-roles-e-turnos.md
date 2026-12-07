# Isolamento por escola de roles e turnos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O administrador da escola concede e revoga permissões de roles só para a própria escola, e `turnos` passa a pertencer a uma escola.

**Architecture:** Nova tabela `roles_permissoes_escola` guarda ajustes (`conceder`/`revogar`) por escola sobre a base global `roles_permissoes`. Uma única função `permissoesEfetivas(usuarioId, escolaId)` calcula `(base ∪ conceder) − revogar` por role e une as roles; todo cálculo de permissão passa por ela. `turnos` ganha `escola_id` (migração direta: há uma escola) e todas as rotas e importadores filtram por `req.escolaId`.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL 16 com RLS (`FORCE ROW LEVEL SECURITY`, política `tenant_isolation`), vitest + supertest (`artifacts/api-server`), React (`artifacts/seshat`).

**Spec:** `docs/superpowers/specs/2026-12-07-isolamento-por-escola-roles-e-turnos-design.md` (incluindo §4.7, decisões da revisão).

## Global Constraints

- Tabela nova: `roles_permissoes_escola(escola_id uuid NOT NULL → escolas(id) ON DELETE RESTRICT, role_id uuid → roles(id) ON DELETE CASCADE, permissao_id uuid → permissoes(id) ON DELETE CASCADE, efeito text NOT NULL CHECK (efeito IN ('conceder','revogar')), criado_por uuid, criado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (escola_id, role_id, permissao_id))`; `escola_id` com `DEFAULT escola_id_da_sessao()`; RLS `tenant_isolation` igual a `scripts/migrate-multi-tenant.sql` (ENABLE + FORCE, `escola_id = current_setting('app.current_escola_id', true)::uuid OR current_setting('app.is_super_admin', true) = 'true'`).
- `turnos`: `escola_id NOT NULL → escolas(id)`; `UNIQUE(nome)` vira `UNIQUE(escola_id, nome)`; RLS idem; backfill com a escola padrão `00000000-0000-0000-0000-000000000001`, ou a única escola; aborta com `RAISE EXCEPTION` (ERRCODE `23502`) se houver mais de uma e a padrão não existir. Migração transacional (`BEGIN`/`COMMIT`), idempotente, sem `DELETE`/`TRUNCATE`.
- Mensagens fixas: 403 `{error:"Permissão negada"}`; 400 `{error:"Contexto de escola não definido."}` para escrita de turnos sem escola no token.
- `ROLES_PRIVILEGIADOS = ["super_admin","administrador_escola"]`; roles não editáveis pelo administrador da escola = `ROLES_PRIVILEGIADOS` + `administrador` + qualquer role com `admin-escolas:manage` na **base** (padrão `Set` e `.has()`, já em `routes/roles.ts`).
- Administrador da escola: concede só permissões que ele mesmo tem de forma efetiva e nunca `admin-escolas:manage`; **revoga** qualquer permissão de role editável; chave desconhecida → 403; role inexistente → 404. Super admin (tem `admin-escolas:manage`) continua editando a **base** como hoje.
- Sem ajustes, as permissões efetivas são idênticas às de hoje (regressão obrigatória).
- Padrão de isolamento nas rotas (como `turmas.ts`): `req.escolaId ? eq(tabela.escolaId, req.escolaId) : undefined` nas consultas e `escolaId: req.escolaId` nos `INSERT`.
- Testes: `cd artifacts/api-server && npx vitest run <arquivo>`; estilo de mock em `src/tests/cursos.test.ts` / `roles-permissoes.test.ts` (`mockDb.select.mockReset()` no `beforeEach`; escola do token via `signToken(userId, roles, "escola-1")`); testes de migração no estilo `src/tests/escola-id-padrao-schema.test.ts` (lê o `.sql`).
- Há Postgres 16 em `/usr/lib/postgresql/16/bin` no sandbox: onde indicado, verificar a migração num banco temporário real (opcional se não subir; registrar no relatório).

## Review Focus

1. Dois administradores de escolas diferentes (tokens com `escolaId` distintos): um não vê, não altera nem referencia os ajustes ou turnos do outro. Tasks 4 e 6.
2. Role com a mesma permissão concedida por uma role e revogada por outra do mesmo usuário: vale a união (permissão mantida). Task 3.
3. Super admin sem `escolaId` no token: lista turnos de todas as escolas, mas criar/editar/excluir → 400; permissões efetivas = só base. Tasks 3 e 5.
4. `PUT` do administrador da escola com o mesmo conjunto já efetivo: grava zero ajustes novos, sem erro e sem tocar a base. Task 4.
5. `turnoId` de outra escola enviado em turma, oferta de disciplina, matrícula ou importação: rejeitado, não gravado. Task 6.

---

### Task 1: Tabela `roles_permissoes_escola` (migração + schema)

**Files:**
- Create: `scripts/migrate-roles-permissoes-escola.sql`
- Create: `lib/db/src/schema/roles-permissoes-escola.ts`
- Modify: `lib/db/src/schema/index.ts` (export)
- Test: `artifacts/api-server/src/tests/roles-permissoes-escola-schema.test.ts`

**Interfaces:**
- Produces: `rolesPermissoesEscolaTable` exportado de `@workspace/db` com colunas `escolaId`, `roleId`, `permissaoId`, `efeito: "conceder" | "revogar"`, `criadoPor`, `criadoEm`; tipo `EfeitoAjuste = "conceder" | "revogar"`.

- [ ] **Step 1: Write the failing test** lendo o `.sql`: `it("é transacional e não apaga nada")` (BEGIN/COMMIT; sem DELETE/TRUNCATE/DROP); `it("cria a tabela com PK composta e CHECK de efeito")` (`PRIMARY KEY (escola_id, role_id, permissao_id)`, `CHECK (efeito IN ('conceder','revogar'))`); `it("habilita e força RLS com a política tenant_isolation")`; `it("usa DEFAULT escola_id_da_sessao()")`; `it("é idempotente")` (`IF NOT EXISTS`, `DROP POLICY IF EXISTS` antes do `CREATE POLICY`). E um teste do schema: `rolesPermissoesEscolaTable` exporta as colunas acima.
- [ ] **Step 2: Run** `npx vitest run src/tests/roles-permissoes-escola-schema.test.ts` — Expected: FAIL (arquivo e export inexistentes).
- [ ] **Step 3: Implement** o `.sql` seguindo `migrate-multi-tenant.sql` (ETAPA 7) e o schema Drizzle em `roles-permissoes-escola.ts` (padrão de `roles-permissoes.ts`), exportando em `schema/index.ts`.
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS. Verificação opcional: subir um Postgres temporário, aplicar `migrate-multi-tenant.sql`, `migrate-escola-id-padrao.sql` e a nova migração duas vezes (idempotência) e confirmar `\d roles_permissoes_escola` com RLS forçado.
- [ ] **Step 5: Commit** `feat(db): tabela roles_permissoes_escola`

---

### Task 2: `turnos` por escola (migração + schema)

**Files:**
- Create: `scripts/migrate-turnos-escola.sql`
- Modify: `lib/db/src/schema/turnos.ts` (`escolaId` NOT NULL com FK e `uniqueIndex` `(escolaId, nome)` no lugar de `.unique()`; `insertTurnoSchema` omite `escolaId`)
- Test: `artifacts/api-server/src/tests/turnos-escola-schema.test.ts`

**Interfaces:**
- Produces: `turnosTable.escolaId`; `insertTurnoSchema` continua `{ nome }` apenas; tipo `Turno` ganha `escolaId: string`.

- [ ] **Step 1: Write the failing test** lendo o `.sql`: transacional e sem DELETE/TRUNCATE; adiciona `escola_id` e faz backfill com `00000000-0000-0000-0000-000000000001` ou a escola única; `RAISE EXCEPTION ... ERRCODE = '23502'` para o caso de várias escolas sem a padrão; troca a restrição única de `nome` por `(escola_id, nome)`; `ENABLE`+`FORCE ROW LEVEL SECURITY` e política `tenant_isolation`; `DEFAULT escola_id_da_sessao()`. Teste de schema: `turnosTable.escolaId` existe e `insertTurnoSchema.shape` não tem `escolaId`.
- [ ] **Step 2: Run** `npx vitest run src/tests/turnos-escola-schema.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** o `.sql` (nome da constraint única atual deve ser descoberta com `pg_constraint`, não presumida) e o schema Drizzle.
- [ ] **Step 4: Run** o mesmo comando e `cd artifacts/api-server && npx tsc --noEmit -p .` — Expected: PASS nos testes; o `tsc` pode listar os `INSERT` de turnos sem `escolaId` (tratados nas Tasks 5 e 6), registre a lista no relatório. Verificação opcional num Postgres temporário: com uma escola, a migração preenche `escola_id`; com duas e sem a padrão, aborta com 23502.
- [ ] **Step 5: Commit** `feat(db): turnos pertencem a uma escola`

---

### Task 3: Permissão efetiva por escola

**Files:**
- Modify: `artifacts/api-server/src/lib/permissions.ts`
- Modify: `routes/auth.ts` (~56-57), `routes/biometria.ts` (~85-86), `routes/usuarios.ts` (~339-340) — cálculos próprios passam a usar a função nova
- Modify: todos os chamadores de `buscarPermissoes` (`routes/usuarios.ts`, `roles.ts`, `ocorrencias.ts`, `turmas.ts`, `stats.ts`, `requerimentos.ts`, `portal-gestora.ts`, `matriculas.ts`, `gestao-responsaveis.ts`, `estudantes.ts`, `almoxarifado-solicitacoes.ts`, `lib/escopo-carometro-repositorio.ts`)
- Test: `artifacts/api-server/src/tests/permissoes-efetivas.test.ts`

**Interfaces:**
- Consumes: `rolesPermissoesEscolaTable` (Task 1).
- Produces:
  - `export async function permissoesEfetivas(usuarioId: string, escolaId: string | undefined): Promise<string[]>` — chaves `recurso:acao`, sem duplicatas; sem `escolaId` só a base.
  - `export async function buscarPermissoes(usuarioId: string, escolaId: string | undefined): Promise<string[]>` — **segundo parâmetro obrigatório** (o TypeScript acusa todo chamador esquecido); usa cache com chave `${usuarioId}:${escolaId ?? "-"}`.
  - `invalidarCachePermissoes(usuarioId)` apaga todas as chaves do usuário; `limparCachePermissoes()` apaga tudo.
  - `requirePermissao` e `requireQualquerPermissao` passam `req.escolaId`.

- [ ] **Step 1: Write the failing tests** (mock do `db` por ordem de `select`): `it("sem ajustes devolve exatamente a base")` (regressão); `it("conceder acrescenta à base")`; `it("revogar remove da base")`; `it("revogada numa role e concedida por outra do mesmo usuário continua valendo")` (Review Focus 2); `it("sem escolaId devolve só a base, ignorando ajustes")`; `it("ajustes de outra escola não entram")` (a consulta filtra por `escolaId`); `it("cache separa escolas do mesmo usuário")`; `it("invalidarCachePermissoes limpa todas as escolas do usuário")`.
- [ ] **Step 2: Run** `npx vitest run src/tests/permissoes-efetivas.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `permissoesEfetivas` (uma consulta da base com `roleId`, uma dos ajustes da escola; cálculo em memória por role) e trocar a assinatura de `buscarPermissoes`; atualizar os cálculos próprios de `auth.ts`, `biometria.ts` e `usuarios.ts:339` para chamar `permissoesEfetivas`; corrigir **todos** os chamadores apontados pelo `tsc` passando `req.escolaId` (ou o `escolaId` já disponível no escopo).
- [ ] **Step 4: Run** `cd artifacts/api-server && npx tsc --noEmit -p . && npx vitest run` — Expected: sem erros de tipo e suíte completa verde (ajustar mocks de testes existentes que contavam `select`s, sem enfraquecer asserções).
- [ ] **Step 5: Commit** `feat(api): permissões efetivas por escola`

---

### Task 3b (adicionada na execução): Logins por biometria/WebAuthn emitem token com `escolaId`

Achado da revisão da Task 3: `routes/biometria.ts` assina tokens sem `escolaId`, então as revogações da escola (Task 4) não valeriam para sessões de face/passkey, e essas sessões ficam "sem escola" em toda rota que filtra por `req.escolaId`. Correção: um helper compartilhado resolve a escola como o login por senha (matrículas, depois `usuarios.escola_id`); com várias escolas, a biometria usa `usuarios.escola_id`. Roda antes da Task 4.

---

### Task 4: Rotas de roles gravam ajustes da escola

**Files:**
- Modify: `artifacts/api-server/src/routes/roles.ts` (`PUT /:id/permissoes`, `GET /`, `GET /:id`, função `validarEdicaoPorAdminEscola`)
- Modify/Test: `artifacts/api-server/src/tests/roles-permissoes.test.ts` (atualizar casos de remoção) e novo `roles-permissoes-escola.test.ts`

**Interfaces:**
- Consumes: `rolesPermissoesEscolaTable` (Task 1), `permissoesEfetivas`/`buscarPermissoes(usuarioId, escolaId)` (Task 3).
- Produces: contrato de `PUT /api/roles/:id/permissoes` body `{permissoes: string[]}`:
  - super admin → grava a base (comportamento atual, resposta `{ok:true,total}`);
  - administrador da escola (exige `req.escolaId`, senão 400 `Contexto de escola não definido.`) → o corpo é o conjunto efetivo desejado; calcula `conceder = desejado − base` e `revogar = base − desejado`, apaga os ajustes da escola para a role e insere os novos, **sem tocar `roles_permissoes`**; resposta `{ok:true,total}` com o total efetivo; auditoria em `roles_permissoes_escola`; `limparCachePermissoes()`;
  - `validarEdicaoPorAdminEscola({ role, permissoesBaseDaRole, chavesPedidas, permissoesChamador })` passa a validar: role não editável → 403; conceder (`pedidas − efetivas atuais`) ⊆ permissões efetivas do chamador e sem `admin-escolas:manage` → 403 `"Você não pode conceder a permissão: <chave>"`; chave desconhecida → 403; **revogar não é restrito**.
  - `GET /api/roles` e `GET /api/roles/:id` devolvem para o administrador da escola o conjunto **efetivo** da escola; para o super admin, a base.

- [ ] **Step 1: Write the failing tests**: `it("administrador da escola grava ajustes e nunca a base")` (`mockDb.delete`/`insert` só em `rolesPermissoesEscolaTable`); `it("revogar permissão que ele não tem é permitido")`; `it("conceder permissão que ele não tem → 403")`; `it("conceder admin-escolas:manage → 403")`; `it("role privilegiada, administrador ou com admin-escolas:manage na base → 403")` com mensagem; `it("mesmo conjunto efetivo → 200 e zero inserts")` (Review Focus 4); `it("sem escola no token → 400")`; `it("super admin ainda grava a base")`; `it("GET /roles do administrador da escola mostra o efetivo da escola A, não o da B")` (Review Focus 1, dois tokens com `escolaId` diferentes).
- [ ] **Step 2: Run** `npx vitest run src/tests/roles-permissoes.test.ts src/tests/roles-permissoes-escola.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** em `roles.ts`; remover a regra antiga "remoções limitadas ao que o chamador tem" (agora o efeito é confinado à escola) e atualizar os testes antigos correspondentes (o caso "removing a permission the caller lacks → 403" passa a esperar 200).
- [ ] **Step 4: Run** os dois arquivos e `npx vitest run` completo — Expected: PASS.
- [ ] **Step 5: Commit** `feat(roles): administrador da escola grava ajustes só da sua escola`

---

### Task 5: Rotas de turnos isoladas por escola

**Files:**
- Modify: `artifacts/api-server/src/routes/turnos.ts`
- Test: `artifacts/api-server/src/tests/turnos-escola.test.ts`

**Interfaces:**
- Consumes: `turnosTable.escolaId` (Task 2).
- Produces: `GET /api/turnos` (permissão `turnos:manage` ou `carometro:view`) lista só `escolaId = req.escolaId`; sem `req.escolaId`, quem tem `admin-escolas:manage` lista todos e os demais recebem `[]`; `GET /:id`, `PUT`, `DELETE` filtram também por escola (404 se de outra); `POST` grava `escolaId: req.escolaId`; escrita sem escola no token → 400 `Contexto de escola não definido.`; nome duplicado só conflita dentro da escola (409 como hoje).

- [ ] **Step 1: Write the failing tests**: `it("lista só turnos da escola do token")`; `it("GET/PUT/DELETE de turno de outra escola → 404")` (Review Focus 1); `it("POST grava escolaId do token")`; `it("POST sem escola → 400")`; `it("super admin sem escola lista todos, mas não cria")` (Review Focus 3); `it("mesmo nome em duas escolas não conflita")`.
- [ ] **Step 2: Run** `npx vitest run src/tests/turnos-escola.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** seguindo o padrão de `turmas.ts` (consulta com `req.escolaId ? eq(...) : undefined`, e a regra de super admin de `turmas.ts:41-43`).
- [ ] **Step 4: Run** o arquivo e `npx vitest run` completo — Expected: PASS.
- [ ] **Step 5: Commit** `feat(turnos): rotas isoladas por escola`

---

### Task 6: Quem referencia turno usa só turnos da escola

**Files:**
- Modify (confirmar cada um e filtrar por escola onde ainda não filtra): `routes/turmas.ts`, `routes/disciplinas.ts`, `routes/matriculas.ts`, `routes/horarios.ts`, `routes/ocorrencias.ts`, `routes/seshat.ts`, `routes/stats.ts`, `routes/estudantes.ts`, `routes/import.ts`, `routes/usuario-disciplinas.ts`, `lib/planilha-importar.ts`, `lib/importar-base-alunos/repositorio-drizzle.ts` (inclui o `INSERT` de turno na linha ~30: passa a gravar `escolaId`), `lib/importar-professores-seshat/repositorio-drizzle.ts`
- Test: `artifacts/api-server/src/tests/turnos-isolamento-referencias.test.ts` (+ ajustes nos testes existentes dessas rotas)

**Interfaces:**
- Consumes: `turnosTable.escolaId` (Task 2).
- Produces: nenhuma rota ou importador lê, resolve por nome ou grava referência a um turno de outra escola. Importadores resolvem turno por `(escolaId, nome)`; turno inexistente na escola mantém o comportamento atual (erro ou criação, o que cada importador já faz hoje), **agora dentro da escola**.

- [ ] **Step 1: Write the failing tests**: `it("turma com turnoId de outra escola → 400")`; `it("oferta de disciplina com turnoId de outra escola → 400")`; `it("matrícula com turnoId de outra escola é rejeitada")`; `it("importador resolve turno pelo nome só na escola informada")` e `it("importar-base-alunos cria o turno com escolaId")` (Review Focus 5).
- [ ] **Step 2: Run** `npx vitest run src/tests/turnos-isolamento-referencias.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** nos arquivos listados; para cada um, registrar no relatório se já filtrava por escola ou foi alterado. Validação de `turnoId` recebido: consulta `turnosTable` por `id` e `escolaId` da escola; não achando → 400 com mensagem existente do módulo.
- [ ] **Step 4: Run** `cd artifacts/api-server && npx tsc --noEmit -p . && npx vitest run` — Expected: sem erros de tipo e suíte verde.
- [ ] **Step 5: Commit** `feat(turnos): referências a turno restritas à escola`

---

### Task 7: Front da tela de roles e documentação

**Files:**
- Modify: `artifacts/seshat/src/pages/roles/index.tsx` (aviso "As alterações valem só para a sua escola." no modal de permissões, exibido quando o usuário não é super admin: `useHasPermission("admin-escolas:manage")` falso)
- Modify: `.specs/features/rbac.md`, `.claude/skills/seshat-multi-tenant/SKILL.md` (tirar `turnos` da lista de tabelas globais; registrar `roles_permissoes_escola`), `.claude/skills/seshat-menu/SKILL.md` (permissões efetivas por escola)
- Test: `artifacts/seshat/src/pages/roles/roles.test.tsx` (novo, se ainda não houver teste da tela; senão estender)

**Interfaces:**
- Consumes: contrato da Task 4 (a API já devolve o conjunto efetivo).

- [ ] **Step 1: Write the failing test**: `it("mostra o aviso de escopo para quem não é super admin")` e `it("não mostra para o super admin")`.
- [ ] **Step 2: Run** `cd artifacts/seshat && npx vitest run src/pages/roles` — Expected: FAIL.
- [ ] **Step 3: Implement** o aviso e os ajustes de documentação.
- [ ] **Step 4: Run** `npx vitest run src/pages` e o typecheck do pacote (`npx tsc -b lib/api-client-react` antes, se o `dist` não existir) — Expected: PASS.
- [ ] **Step 5: Commit** `feat(roles): aviso de escopo por escola e documentação`

---

## Self-review

- **Cobertura do spec:** §4.1 → Task 1; §4.2 → Task 3; §4.3 → Task 4; §4.4 → Tasks 2, 5 e 6; §4.5 → Task 7; §4.6 testes → em cada task; §4.7 itens 1-6 → Tasks 5 (1), 3/4 (2 e 3), 6 (5), 2 (6); item 4 (nomes de role) é fora de escopo e fica só documentado na Task 7.
- **Consistência de nomes:** `permissoesEfetivas`, `buscarPermissoes(usuarioId, escolaId)`, `rolesPermissoesEscolaTable`, `validarEdicaoPorAdminEscola` definidos nas Tasks 1, 3 e 4 e usados com as mesmas assinaturas depois.
- **Ordem:** 1 e 2 (banco) → 3 (permissões) → 4 (roles) → 5 e 6 (turnos) → 7 (front/docs). As Tasks 5 e 6 dependem da 2; a 4 depende da 1 e da 3.
- **Risco de proporção:** a Task 6 é a maior (muitos arquivos); o implementador registra, arquivo a arquivo, se já filtrava ou foi alterado.
