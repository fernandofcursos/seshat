# Importar Professores e Grade (JSON v1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `POST /api/import/professores-seshat` importa o JSON v1 da automação `importar_professores_seshat` (servidores, disciplinas, vínculos, aulas, jornada) no tenant ativo, sem duplicar em reimportações.

**Architecture:** Igual à importação da base de alunos (PR #90): contrato Zod + regras puras + interface de repositório (memória nos testes, Drizzle/`withTenant` em produção) + orquestração `importar.ts` + rota + card. Tabelas novas `servidores`, `servidor_vinculos`, `servidor_jornada`; `horarios_aulas.servidor_id`.

**Tech Stack:** TypeScript, Express, Drizzle ORM, PostgreSQL ≥ 15, Zod, Vitest + supertest, React + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-24-importar-professores-seshat-design.md`

## Global Constraints

- Nenhum dado pessoal real em testes ou no repositório; o JSON real só é lido pelo e2e, fora do repositório, e o e2e imprime só contagens.
- E-mail nunca em texto puro: `email_encrypted` (via `criptografarEmail` de `lib/crypto.ts`) + `email_hash = sha256(lower(email))`; chave do servidor só como `chave_hash = sha256(chave)`.
- Mensagens de erro identificam o servidor pelo **nome**; erros do banco viram "erro ao gravar" (função `mensagem` igual à da base de alunos).
- Toda linha nova em `servidores`, `servidor_vinculos`, `servidor_jornada`, `disciplinas`, `disciplina_ofertas`, `usuario_disciplinas`, `horarios_aulas`, `usuarios`, `usuarios_roles` recebe `escola_id` do tenant.
- Nunca apagar servidores, disciplinas, ofertas, `usuario_disciplinas` ou `usuarios_roles`. `null` não sobrescreve.
- Código de modulação de disciplina criada: `A DEFINIR`. Sigla: iniciais, até 20 caracteres, sufixo `2`, `3`… se ocupada.
- Permissão `import:execute`; sem tenant → 400 "Contexto de escola não definido.".

## Review Focus

- Reimportar com um servidor que antes era `nome:` e agora tem e-mail: deve haver um só cadastro e a grade antiga dele (do `nome:`) substituída, não duplicada — teste em Task 3.
- Professor com `grade_completa: true` cuja turma sumiu do Seshat: a grade dele não pode ser apagada — teste em Task 3.
- E-mail de um usuário de outra escola (insert viola `email_hash` único): o servidor é gravado sem usuário e a importação continua — teste em Task 3 (memória) e tratamento do 23505 em Task 4.
- Sigla gerada já usada por disciplina de outra escola (invisível pelo RLS): tenta o próximo sufixo — teste em Task 3.
- Horários cadastrados à mão (sem `servidor_id`) na mesma turma/dia/hora: continuam lá após importar e reimportar — teste em Task 3 e verificação no e2e (Task 7).

---

### Task 1: Schema Drizzle e migração

**Files:**
- Create: `lib/db/src/schema/servidores.ts`
- Modify: `lib/db/src/schema/horarios.ts`, `disciplinas.ts`, `disciplina-ofertas.ts`, `usuario-disciplinas.ts`, `usuarios-roles.ts`, `index.ts`
- Create: `scripts/migrate-importar-professores-seshat.sql`
- Test: `artifacts/api-server/src/tests/importar-professores-seshat-schema.test.ts`

**Interfaces:**
- Produces: `servidoresTable`, `servidorVinculosTable`, `servidorJornadaTable` exportados de `@workspace/db`; `horariosAulasTable.servidorId`; `escolaId` em `disciplinasTable`, `disciplinaOfertasTable`, `usuarioDisciplinasTable`, `horariosAulasTable`, `usuariosRolesTable`.

- [ ] **Step 1: Teste do schema** (lendo fontes e SQL como `importar-base-alunos-schema.test.ts`):
  - `servidores.ts` declara `uniqueIndex("uq_servidores_chave").on(t.escolaId, t.chaveHash)`, índices `idx_servidores_nome_hash` e `idx_servidores_email_hash`, `usuarioId` com `.unique()`.
  - `horarios.ts`: `uniqueIndex("uq_slot_turma").on(t.turmaId, t.diaSemana, t.horaInicio, t.ano, t.semestre, t.servidorId).nullsNotDistinct()`.
  - SQL: `CREATE TABLE IF NOT EXISTS` para `servidores`, `servidor_vinculos`, `servidor_jornada`; `ADD COLUMN IF NOT EXISTS servidor_id`; `DROP INDEX IF EXISTS uq_slot_turma` seguido de `CREATE UNIQUE INDEX uq_slot_turma ... NULLS NOT DISTINCT`; `ADD COLUMN IF NOT EXISTS escola_id` nas 5 tabelas de 4.5; RLS `tenant_isolation` nas 3 tabelas novas.
- [ ] **Step 2:** rodar `pnpm --filter @workspace/api-server test importar-professores-seshat-schema` → FAIL.
- [ ] **Step 3:** escrever o schema conforme seção 4 do design (colunas, tipos e `onDelete` exatamente como lá) e a migração (BEGIN/COMMIT, idempotente, mesmo bloco RLS de `migrate-importar-base-alunos.sql`; índice `uq_servidor_vinculo (servidor_id, turma_id, disciplina_oferta_id, ano, semestre)`; índices `(servidor_id, ano, semestre)` em `servidor_vinculos`, `servidor_jornada`, `horarios_aulas`).
- [ ] **Step 4:** teste → PASS; `pnpm --filter @workspace/db exec tsc --noEmit` sem erro.
- [ ] **Step 5:** commit `feat(db): servidores, vínculos e jornada por semestre; professor no horário`.

### Task 2: Contrato e regras puras

**Files:**
- Create: `artifacts/api-server/src/lib/importar-professores-seshat/contrato.ts`, `regras.ts`
- Test: `artifacts/api-server/src/tests/importar-professores-seshat-regras.test.ts`

**Interfaces:**
- Produces:
  - `contratoProfessoresV1Schema` e tipos `ContratoProfessoresV1`, `ServidorJson`, `DisciplinaJson`, `VinculoJson`, `AulaJson`, `JornadaJson` (campos da seção 5; listas `null` → `[]`; texto vazio → `null`; `grade_completa` ausente → `false`; `dia_semana` int 1–5; horas `/^\d{2}:\d{2}$/`).
  - `normalizar(texto: string | null): string`
  - `sha256(texto: string): string`, `hashEmail(email: string): string` (lower + sha256)
  - `chaveNome(nome: string): string` → `"nome:" + normalizar(nome)`
  - `siglaCandidata(nome: string, tentativa: number): string`
  - `unirListas(atual: string[] | null, novos: string[] | null): string[] | null` (preserva ordem, sem repetir, `null` se vazia)
  - `mesclar` — reexportar de `../importar-base-alunos/regras.js`.
  - `semRepetidos<T>(itens: T[], chave: (t: T) => string): T[]`

- [ ] **Step 1: Testes:**
  - `normalizar("  José  da   Silva ")` = `"JOSE DA SILVA"`; `normalizar("Coordenação")` = `"COORDENACAO"`; `normalizar(null)` = `""`; `" "` vira espaço.
  - `siglaCandidata("Modelagem de Dados", 1)` = `"MD"`; `(…, 2)` = `"MD2"`; `siglaCandidata("Libras", 1)` = `"LIB"`; `siglaCandidata("Ética e Cidadania", 1)` = `"EC"`; nome com 25 palavras → `length <= 20` também com tentativa 12.
  - `chaveNome("Ana  Lúcia")` = `"nome:ANA LUCIA"`; `hashEmail("A@X.COM") === hashEmail("a@x.com")`.
  - `unirListas(["a"], ["b","a"])` = `["a","b"]`; `unirListas(null, null)` = `null`.
  - Contrato: `versao: 2` falha; `aulas: null` → `[]`; `email: ""` → `null`; sem `grade_completa` → `false`; `dia_semana: 6` falha.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar. Palavras de ligação ignoradas pela sigla: `de, da, do, das, dos, e, em, para, a, o, as, os, com, na, no`. Sufixo: corta a base para caber `base + n` em 20.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(import-professores-seshat): contrato v1 e regras`.

### Task 3: Repositório (interface + memória) e orquestração

**Files:**
- Create: `artifacts/api-server/src/lib/importar-professores-seshat/repositorio.ts`, `importar.ts`
- Create: `artifacts/api-server/src/tests/helpers/repositorio-professores-memoria.ts`
- Test: `artifacts/api-server/src/tests/importar-professores-seshat.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces (`repositorio.ts`):
```ts
export class ErroImportacao extends Error {}
export class ErroEmailEmUso extends Error {}      // usuarios.email_hash único violado
export class ErroSiglaEmUso extends Error {}      // disciplinas.sigla único violado
export class ErroNomeDisciplinaEmUso extends Error {} // disciplinas.nome único violado
export type ServidorRegistro = {
  id: string; chaveHash: string; nomeHash: string; nome: string | null;
  emailEncrypted: string | null; emailHash: string | null; usuarioId: string | null;
  perfis: string[] | null; funcoes: string[] | null; abas: string[] | null;
  cargasTexto: string | null; cargaHoraria: number | null;
};
export type NovoServidor = Omit<ServidorRegistro, "id">;
export type GradeServidor = {
  vinculos: { turmaId: string; ofertaId: string; turmaArquivoEmails: string | null }[];
  aulas: { turmaId: string; ofertaId: string; diaSemana: number; horaInicio: string; horaFim: string }[];
  jornada: { diaSemana: number; horaInicio: string; horaFim: string | null; atividade: string; texto: string | null }[];
};
export interface RepositorioProfessores {
  transacao<T>(fn: (r: RepositorioProfessores) => Promise<T>): Promise<T>;
  listarDisciplinas(): Promise<{ id: string; nome: string; sigla: string }[]>;
  criarDisciplina(d: { nome: string; sigla: string; codigoModulacao: string }): Promise<string>;
  buscarServidorPorChave(chaveHash: string): Promise<ServidorRegistro | null>;
  servidoresSemEmailPorNome(nomeHash: string): Promise<ServidorRegistro[]>;
  criarServidor(d: NovoServidor): Promise<string>;
  atualizarServidor(id: string, patch: Partial<NovoServidor>): Promise<void>;
  buscarUsuarioPorEmailHash(emailHash: string): Promise<string | null>;
  servidorDoUsuario(usuarioId: string): Promise<string | null>;
  criarUsuario(d: { nome: string; emailEncrypted: string; emailHash: string }): Promise<string>;
  buscarRole(nome: string): Promise<string | null>;
  garantirUsuarioRole(usuarioId: string, roleId: string): Promise<void>;
  buscarTurmasPorSigla(sigla: string): Promise<{ id: string; cursoId: string }[]>;
  listarTurnos(): Promise<{ id: string; nome: string }[]>;
  garantirOferta(disciplinaId: string, cursoId: string, turnoId: string): Promise<{ id: string; criada: boolean }>;
  substituirGrade(servidorId: string, ano: number, semestre: number, g: GradeServidor): Promise<void>;
  garantirUsuarioDisciplina(usuarioId: string, ofertaId: string): Promise<void>;
}
```
- Produces (`importar.ts`): `importarProfessoresSeshat(repo: RepositorioProfessores, c: ContratoProfessoresV1): Promise<ResultadoImportacaoProfessores>` com o formato exato da seção 6.6.
- O helper de memória expõe `dados` com: `disciplinas`, `servidores`, `usuarios {id, emailHash, escola: "a" | "outra"}`, `roles`, `usuariosRoles`, `turmas {id, sigla, cursoId}`, `turnos`, `ofertas`, `vinculos`, `aulas {…, servidorId: string | null}`, `jornada`, `usuarioDisciplinas`, `siglasOcultas: Set<string>` (siglas de outra escola). `buscarUsuarioPorEmailHash` só vê `escola: "a"`; `criarUsuario` lança `ErroEmailEmUso` se o hash existir em qualquer escola; `criarDisciplina` lança `ErroSiglaEmUso` para sigla em `siglasOcultas` ou repetida. `transacao` faz rollback por `structuredClone` como o helper dos alunos. `substituirGrade` apaga só linhas com aquele `servidorId`/ano/semestre.

- [ ] **Step 1: Testes** (fixture sintética `jsonBase()` com 2 turmas `TDS_A_Mód_1_Matutino`/`TRC_A_Mód_1_Matutino`, turno `Matutino`, roles `professor` e `coordenador`, e-mails `@exemplo.com`):
  - professor com e-mail → 1 servidor, 1 usuário, role professor; coordenador → role coordenador; `outro` com e-mail → usuário sem role.
  - sem e-mail → servidor sem usuário; segunda importação com o mesmo nome + e-mail → `servidores.unidos === 1`, `dados.servidores.length` igual, usuário criado, aulas do servidor não duplicadas.
  - dois sem e-mail de mesmo nome normalizado já no banco + chega com e-mail → não une, erro contém "nome ambíguo".
  - usuário existente no tenant com o hash → ligado (`usuarios.ligados === 1`), sem novo usuário; hash em `escola: "outra"` → erro "e-mail já usado em outra escola", servidor gravado com `usuarioId === null`.
  - **idempotência:** importar `jsonBase()` duas vezes → tamanhos de `servidores, usuarios, usuariosRoles, disciplinas, ofertas, vinculos, aulas, jornada, usuarioDisciplinas` iguais após 1ª e 2ª; 2ª rodada `servidores.criados === 0`.
  - substituição: 2ª importação sem uma aula → a aula some; aula do mesmo servidor em `semestre: 1` pré-existente continua.
  - `grade_completa: false` com grade pré-existente → mantida (`grade.mantidas === 1`).
  - turma `"INEXISTENTE"` num vínculo de servidor com `grade_completa: true` e grade pré-existente → grade mantida, erro contém `"INEXISTENTE"` e "não encontrada", outro servidor importado.
  - servidor ausente do JSON com grade → intocada; aula pré-existente com `servidorId: null` na mesma turma/dia/hora → continua.
  - dois servidores na mesma turma/dia/hora → 2 aulas.
  - disciplina existente "Modelagem de Dados" e JSON com chave `MODELAGEM DE DADOS` nome "MODELAGEM DE DADOS" → reaproveitada (`disciplinas.criadas === 0`); sigla `MD` em `siglasOcultas` → criada como `MD2`.
  - `usuarioDisciplinas` pré-existente de outra oferta → continua.
  - item de `aulas` com `servidor` fora de `servidores[]` → erro; jornada repetida idêntica entra uma vez.
  - nenhuma mensagem de `erros` contém `@`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar `importar.ts` seguindo a seção 6 do design, nesta ordem: disciplinas (fora de transação por servidor; até 20 tentativas de sigla com `ErroSiglaEmUso`; `ErroNomeDisciplinaEmUso` → erro "disciplina já existe em outra escola"); servidores (um `repo.transacao` cada; usuário criado num `transacao` aninhado para que `ErroEmailEmUso` não desfaça o servidor); grade (um `repo.transacao` por servidor gravado com `grade_completa`; resolve tudo antes de chamar `substituirGrade`; caches de turma, turno e oferta por importação; somar contagens só após commit, como `Delta` dos alunos). A grade de um servidor unido usa o id do cadastro unido.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(import-professores-seshat): orquestração com upsert e substituição da grade`.

### Task 4: Repositório Drizzle

**Files:**
- Create: `artifacts/api-server/src/lib/importar-professores-seshat/repositorio-drizzle.ts`

**Interfaces:**
- Consumes: Task 1 tabelas; Task 3 `RepositorioProfessores`.
- Produces: `criarRepositorioProfessoresDrizzle(escolaId: string): RepositorioProfessores`.

- [ ] **Step 1:** implementar no molde de `importar-base-alunos/repositorio-drizzle.ts` (`withTenant`, `naTransacao`, savepoint `tx.transaction` em inserts com unicidade):
  - `listarDisciplinas`/ofertas: `escola_id = escolaId OR escola_id IS NULL`.
  - `criarDisciplina`: 23505 com constraint contendo `sigla` → `ErroSiglaEmUso`; contendo `nome` → `ErroNomeDisciplinaEmUso`.
  - `criarUsuario`: `codigoAcesso` (8 chars do charset de `import.ts`) e senha temporária aleatória com `bcrypt.hash(…, 10)`, `primeiroAcesso: true`, `escolaId`; 23505 em `email_hash` → `ErroEmailEmUso`; em `codigo_acesso` → novo código (até 5 tentativas).
  - `garantirOferta`: insert `onConflictDoNothing` + select pelo trio.
  - `substituirGrade`: 3 deletes por `(servidor_id, ano, semestre)` e inserts em lote (horas `HH:MM` gravadas como `HH:MM:00`).
  - `buscarTurmasPorSigla`: `lower(sigla) = lower($1)`, `escola_id = escolaId`, `deletado_em IS NULL`.
  - `listarTurnos`: todos.
- [ ] **Step 2:** `pnpm --filter @workspace/api-server exec tsc --noEmit` sem erro novo.
- [ ] **Step 3:** commit `feat(import-professores-seshat): repositório Drizzle`.

(Prova em banco real: Task 7.)

### Task 5: Rota, OpenAPI e nginx

**Files:**
- Modify: `artifacts/api-server/src/routes/import.ts`, `lib/api-spec/openapi.yaml`, `nginx/nginx.conf`, `nginx/nginx.prod.conf`
- Test: `artifacts/api-server/src/tests/importar-professores-seshat-rota.test.ts`

**Interfaces:**
- Consumes: `contratoProfessoresV1Schema`, `importarProfessoresSeshat`, `criarRepositorioProfessoresDrizzle`.
- Produces: `POST /api/import/professores-seshat` → 200 com `ResultadoImportacaoProfessores`.

- [ ] **Step 1: Testes** (molde de `importar-base-alunos-rota.test.ts`, mocks dos módulos): 401 sem cookie; 403 sem `import:execute`; 400 sem tenant com `"Contexto de escola não definido."`; 400 com `versao: 2` e mensagem começando por `"JSON fora do contrato v1"`; 200 devolve o resultado do mock e chama `criarRepositorioProfessoresDrizzle` com o `escolaId` do token; `registrarAuditoria` chamado 3 vezes (`servidores`, `disciplinas`, `horarios_aulas`) e `JSON.stringify` dos argumentos não contém `@`; erro do importador → 500 `"Erro ao importar professores e grade"`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar a rota (mesmo formato da `/alunos-seshat`), a entrada no OpenAPI e o `location` de 600 s no nginx igual ao dos alunos.
- [ ] **Step 4:** rodar → PASS; `pnpm test` da api-server inteira → sem falhas novas.
- [ ] **Step 5:** commit `feat(import-professores-seshat): rota POST /api/import/professores-seshat`.

### Task 6: Card na tela Importar

**Files:**
- Create: `artifacts/seshat/src/pages/importar/professores-seshat-card.tsx`
- Modify: `artifacts/seshat/src/pages/importar/index.tsx`

- [ ] **Step 1:** `ProfessoresSeshatCard` no molde de `BaseAlunosCard`: título "7. Importar Professores e Grade (JSON)"; aceita `versao === 1` com `servidores` array; mostra `ano.semestre` e contagens de servidores, vínculos e aulas; aviso "Importe a base de alunos antes — as turmas vêm dela."; envia via `customFetch` para `/api/import/professores-seshat`; mostra contagens da seção 6.6 e a lista de erros.
- [ ] **Step 2:** `pnpm --filter @workspace/seshat exec tsc --noEmit` sem erro novo.
- [ ] **Step 3:** commit `feat(importar): card de importação de professores e grade (JSON)`.

### Task 7: E2E no banco de desenvolvimento e documentação

**Files:**
- Create: `artifacts/api-server/src/scripts/e2e-importar-professores-seshat.ts`
- Create: `.specs/features/import-professores-seshat.md`; Modify: `.specs/features/import.md`, `.claude/skills/seshat-import-professores/SKILL.md`

- [ ] **Step 1:** script no molde de `e2e-importar-base-alunos.ts`: lê `ESCOLA_ID`, `JSON_IMPORTACAO`; importa duas vezes; após cada rodada imprime as contagens do resultado e `count(*)` de `servidores`, `servidor_vinculos`, `servidor_jornada`, `horarios_aulas` (com servidor), `usuarios`, `usuarios_roles`, `disciplinas`, `disciplina_ofertas`, `usuario_disciplinas` do tenant, e `erros.length`. Nenhum nome ou e-mail.
- [ ] **Step 2:** subir Postgres 16 descartável (`docker run postgres:16`) e um contêiner `node:22` com o worktree montado; `pnpm install`; aplicar `scripts/init-schema.sql` → `migrate-multi-tenant.sql` → `migrate-importar-base-alunos.sql` → `migrate-importar-professores-seshat.sql` (duas vezes, para provar idempotência); criar a escola e as roles `professor`/`coordenador` se faltarem; rodar o e2e da base de alunos com o JSON de alunos mais recente; rodar este e2e com o JSON de professores.
  Expected: sem erro fatal; contagens de tabela idênticas entre rodada 1 e 2; `servidores = 106`.
- [ ] **Step 3:** spec da feature (contrato, regras, casos de teste), linha na tabela de `import.md`, seção na skill.
- [ ] **Step 4:** commit `docs(import-professores-seshat): spec, skill e e2e`.
