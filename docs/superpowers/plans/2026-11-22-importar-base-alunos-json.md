# Importar Base de Alunos (JSON v1) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** importar no tenant ativo o JSON v1 gerado pela automação `importar_base_dados_alunos_seshat` (alunos, responsáveis-contato, turmas), com upsert por chave, sem apagar e sem sobrescrever com vazio.

**Architecture:** regras puras (`regras.ts`) e orquestração (`importar.ts`) falam com o banco só por uma interface (`RepositorioImportacao`). A implementação real (`repositorio-drizzle.ts`) usa Drizzle + `withTenant`; os testes usam um repositório em memória. A rota `POST /api/import/alunos-seshat` valida o contrato e chama `importarBaseAlunos`.

**Tech Stack:** Express 5, Drizzle ORM, PostgreSQL com RLS, Zod, Vitest + Supertest, React 19 + shadcn/ui, Orval.

**Spec:** `docs/superpowers/specs/2026-11-22-importar-base-alunos-json-design.md`

## Global Constraints

- Sem Node no host: todo comando roda em `docker run --rm -v "$PWD":/w -v seshat-pnpm-store:/pnpm-store -w /w node:22 bash -c "corepack enable && <comando>"` a partir da raiz da worktree. Abaixo, `RUN <comando>` significa isso.
- Testes da API: `RUN "cd artifacts/api-server && npx vitest run <arquivo>"`.
- Tenant = `req.escolaId`; sem ele → 400 `{"error":"Contexto de escola não definido."}`. Permissão `import:execute`.
- Nunca apaga; `null` (e texto vazio) não sobrescreve; valor não-nulo substitui; listas aditivas.
- CPF só criptografado (`criptografarEmail` / `descriptografarEmail` de `artifacts/api-server/src/lib/crypto.ts`) + `cpf_hash` = SHA-256 dos dígitos. Chave do responsável só como SHA-256 (`chave_hash`).
- CPF, telefones e chaves nunca em `registrarAuditoria`, logs ou mensagens de erro. Mensagens de erro identificam o aluno pelo `nome`.
- `turmas.sigla` `varchar(150)`; `turmas.modulo` `varchar(10)` com `I, II, III, IV, V, VI, Bimestre, Semestre, Anual`; `cursos.sigla` `varchar(30)`.
- `registro` de aluno novo: `BG-<id_banco_geral>`, depois `BG-<id>-2`, `-3`…, até 20 tentativas; sem ID: `BG-<8 primeiros hex de sha256(chave)>`.
- Nenhum dado real no repositório; fixtures sintéticas (CPFs de teste válidos, ex. `529.982.247-25`, `111.444.777-35`).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Mesmo aluno duas vezes no mesmo JSON** (duas entradas com a mesma `chave`): a segunda deve atualizar o que a primeira criou, nunca criar outro — teste na Task 3.
2. **Sigla com caixa diferente entre `turmas[]` e `estudantes[].turmas`** (`tds_a` vs `TDS_A`): resolve para a mesma turma — teste na Task 3.
3. **Turma do aluno ausente de `turmas[]` mas já cadastrada no Seshat**: usa a cadastrada; ausente dos dois → erro só daquele aluno — teste na Task 3.
4. **Reimportação com responsável que agora tem e-mail de um usuário existente**: liga `usuario_id` e deriva `responsaveis_estudantes` para todos os alunos já vinculados (inclusive irmãos de importações anteriores) — teste na Task 3.
5. **Aluno sem nenhuma turma válida já existente no Seshat**: dados pessoais são atualizados e o erro de turma aparece; aluno novo nessa situação não é criado — teste na Task 3.

---

### Task 1: Schema e migração

**Files:**
- Modify: `lib/db/src/schema/estudantes.ts`, `lib/db/src/schema/turmas.ts`, `lib/db/src/schema/cursos.ts`, `lib/db/src/schema/index.ts`
- Create: `lib/db/src/schema/estudante-turmas.ts`, `lib/db/src/schema/responsaveis.ts`, `scripts/migrate-importar-base-alunos.sql`
- Modify: `artifacts/seshat/src/pages/turmas/index.tsx:31` (lista de módulos e rótulo: "Módulo I" para I–VI, só o nome para Bimestre/Semestre/Anual)
- Test: `artifacts/api-server/src/tests/importar-base-alunos-schema.test.ts`

**Interfaces:**
- Produces (Drizzle, exportados por `@workspace/db`):
  - `estudantesTable` + `chaveImportacao`, `idBancoGeral`, `nomeMae`, `filiacao2`, `sexo`, `cpfEncrypted`, `cpfHash` (char 64), `telefones` (`text[]`), `anee`, `dataMatricula` (date, string).
  - `estudanteTurmasTable` { id, escolaId, estudanteId, turmaId, criadoEm }, único `uq_estudante_turma(estudante_id, turma_id)`.
  - `responsaveisTable` { id, escolaId, chaveHash, nome, cpfEncrypted, cpfHash, telefones, emailEncrypted, emailHash, usuarioId (único, set null), criadoEm, atualizadoEm, deletadoEm }, único `uq_responsavel_chave(escola_id, chave_hash)`.
  - `responsavelEstudantesTable` { id, escolaId, responsavelId, estudanteId, parentesco, legal (default true), criadoEm, atualizadoEm }, único `uq_responsavel_estudante_contato(responsavel_id, estudante_id)`.
  - `MODULOS = ["I","II","III","IV","V","VI","Bimestre","Semestre","Anual"] as const`; `cursosTable.escolaId`.

- [ ] **Step 1: Teste** — `MODULOS` contém exatamente os 9 valores; `insertCursoSchema.parse({sigla:"cuidador_infantil", nome:"X"}).sigla === "CUIDADOR_INFANTIL"` (aceita até 30); o SQL de migração (lido com `fs`) contém `varchar(150)`, `'Bimestre','Semestre','Anual'` e `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY tenant_isolation` para `estudante_turmas`, `responsaveis` e `responsavel_estudantes`, e um índice único parcial `(escola_id, chave_importacao) WHERE chave_importacao IS NOT NULL AND deletado_em IS NULL`.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar schemas e SQL idempotente (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS ck_turma_modulo` + recriar, `ALTER COLUMN … TYPE varchar(…)`, bloco RLS igual ao de `scripts/migrate-multi-tenant.sql:203-225`). Atualizar a lista de módulos da tela de turmas.
- [ ] **Step 4:** teste passa; `RUN "pnpm -w run typecheck:libs"` sem erros.
- [ ] **Step 5: Commit** `feat(db): campos do Banco Geral, estudante_turmas e responsáveis-contato`

### Task 2: Contrato e regras puras

**Files:**
- Create: `artifacts/api-server/src/lib/importar-base-alunos/contrato.ts`, `artifacts/api-server/src/lib/importar-base-alunos/regras.ts`
- Test: `artifacts/api-server/src/tests/importar-base-alunos-regras.test.ts`

**Interfaces:**
- Produces (`contrato.ts`): `contratoV1Schema` (Zod; `versao: z.literal(1)`; campos desconhecidos ignorados; `""` → `null` em todo texto) e os tipos `ContratoV1 { versao: 1; turmas: TurmaJson[]; estudantes: EstudanteJson[] }`, `TurmaJson { sigla: string; curso; sigla_curso; letra; modulo; periodo; programa; turno: string | null }`, `EstudanteJson { chave: string; nome: string; id_banco_geral; data_nascimento; sexo; cpf; filiacao_1; filiacao_2; email; anee; data_matricula: string | null; telefones: string[] | null; turmas: string[]; responsaveis: ResponsavelJson[] | null }` (`turmas: null` vira `[]`), `ResponsavelJson { chave: string; parentesco; nome; cpf; email: string | null; telefones: string[] | null; legal: boolean | null }`.
- Produces (`regras.ts`):
  - `type ModuloTurma = typeof MODULOS[number]`
  - `mesclar<T extends Record<string, unknown>>(atual: T, novo: Partial<T>): Partial<T>` — patch só com chaves cujo valor novo é não-nulo, não-vazio e diferente do atual.
  - `unirTelefones(atual: string[] | null, novos: string[] | null): string[]` — mantém a ordem atual, acrescenta os novos cujos dígitos ainda não existem.
  - `mapearModulo(modulo: string | null, periodo: string | null): ModuloTurma | null`
  - `registroCandidato(idBancoGeral: string | null, chave: string, tentativa: number): string`
  - `sha256(texto: string): string`; `hashCpf(cpf: string | null): string | null` (SHA-256 dos dígitos; `null` sem dígitos); `mascararCpf(cpf: string | null): string | null`.

- [ ] **Step 1: Testes**
  - `mesclar({nome:"A", sexo:"F"}, {nome:null, sexo:"M"})` → `{sexo:"M"}`; `mesclar({nome:"A"}, {nome:""})` → `{}`; `mesclar({nome:"A"}, {nome:"A"})` → `{}`.
  - `unirTelefones(["61 99999-0000"], ["(61) 99999-0000", "61 3333-4444"])` → `["61 99999-0000", "61 3333-4444"]`; `unirTelefones(null, null)` → `[]`.
  - `mapearModulo("1",null)`→`"I"`, `("6",null)`→`"VI"`, `("Único","3º bimestre")`→`"Bimestre"`, `("Único","1º semestre")`→`"Semestre"`, `("Único",null)`→`null`, `("7",null)`→`null`.
  - `registroCandidato("200000001","K",1)`→`"BG-200000001"`, `(…,2)`→`"BG-200000001-2"`, `(null,"K",1)`→`"BG-"+sha256("K").slice(0,8)`.
  - `hashCpf("529.982.247-25") === hashCpf("52998224725")`; `mascararCpf("529.982.247-25")` → `"***.***.*47-25"`.
  - `contratoV1Schema.parse({versao:2,…})` lança; com `versao:1` e `email:""` resulta `email: null`; `turmas: null` → `[]`.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** testes passam.
- [ ] **Step 5: Commit** `feat(import-base-alunos): contrato v1 e regras de mescla`

### Task 3: Repositório (interface + memória) e orquestração

**Files:**
- Create: `artifacts/api-server/src/lib/importar-base-alunos/repositorio.ts`, `artifacts/api-server/src/lib/importar-base-alunos/importar.ts`, `artifacts/api-server/src/tests/helpers/repositorio-memoria.ts`
- Test: `artifacts/api-server/src/tests/importar-base-alunos.test.ts`

**Interfaces:**
- Consumes: Task 2 inteira; `criptografarEmail`, `descriptografarEmail` de `lib/crypto.ts`.
- Produces (`repositorio.ts`) — todas as operações já restritas ao tenant do repositório:
  ```ts
  export class ErroRegistroDuplicado extends Error {}
  export type EstudanteRegistro = { id: string; nome: string; dataNascimento: string | null; sexo: string | null;
    nomeMae: string | null; filiacao2: string | null; cpfEncrypted: string | null; cpfHash: string | null;
    anee: string | null; dataMatricula: string | null; idBancoGeral: string | null; telefones: string[] | null };
  export type ResponsavelRegistro = { id: string; nome: string | null; cpfEncrypted: string | null; cpfHash: string | null;
    emailEncrypted: string | null; emailHash: string | null; telefones: string[] | null; usuarioId: string | null };
  export interface RepositorioImportacao {
    transacao<T>(fn: (r: RepositorioImportacao) => Promise<T>): Promise<T>;
    buscarTurno(nome: string): Promise<string | null>;            criarTurno(nome: string): Promise<string>;
    buscarCurso(sigla: string, nome: string): Promise<string | null>;
    criarCurso(d: { sigla: string; nome: string }): Promise<string>;
    buscarTurmasPorSigla(sigla: string): Promise<{ id: string; modulo: string | null }[]>; // sem diferenciar maiúsculas
    criarTurma(d: { sigla: string; descricao: string; cursoId: string; modulo: string | null }): Promise<string>;
    definirModuloTurma(turmaId: string, modulo: string): Promise<void>;
    garantirTurmaTurno(turmaId: string, turnoId: string): Promise<void>;
    buscarEstudantePorChave(chave: string): Promise<EstudanteRegistro | null>;
    registroEmUso(registro: string): Promise<boolean>;
    criarEstudante(d: Omit<EstudanteRegistro, "id"> & { chaveImportacao: string; registro: string; turmaId: string }): Promise<string>; // lança ErroRegistroDuplicado em 23505 de registro
    atualizarEstudante(id: string, patch: Partial<Omit<EstudanteRegistro, "id">>): Promise<void>;
    garantirEstudanteTurma(estudanteId: string, turmaId: string): Promise<void>;
    listarEmailsProprios(estudanteId: string): Promise<string[]>;
    adicionarEmailProprio(estudanteId: string, email: string): Promise<void>;
    buscarResponsavel(chaveHash: string): Promise<ResponsavelRegistro | null>;
    criarResponsavel(d: Omit<ResponsavelRegistro, "id"> & { chaveHash: string }): Promise<string>;
    atualizarResponsavel(id: string, patch: Partial<Omit<ResponsavelRegistro, "id">>): Promise<void>;
    garantirVinculo(responsavelId: string, estudanteId: string, parentesco: string | null, legal: boolean | null): Promise<void>; // null não sobrescreve
    estudantesDoResponsavel(responsavelId: string): Promise<string[]>;
    buscarUsuarioPorEmailHash(emailHash: string): Promise<string | null>;
    responsaveisSemUsuarioPorEmailHash(emailHash: string): Promise<string[]>;
    garantirVinculoUsuario(usuarioId: string, estudanteId: string): Promise<void>; // responsaveis_estudantes, ON CONFLICT DO NOTHING
  }
  ```
- Produces (`importar.ts`):
  ```ts
  export type ResultadoImportacao = { estudantes: { criados: number; atualizados: number };
    responsaveis: { criados: number; atualizados: number }; turmas: { criadas: number; existentes: number };
    cursos: { criados: number }; turnos: { criados: number }; erros: string[]; imported: number };
  export function importarBaseAlunos(repo: RepositorioImportacao, c: ContratoV1): Promise<ResultadoImportacao>;
  export function ligarResponsavelAoUsuario(repo: RepositorioImportacao, emailHash: string, usuarioId: string): Promise<number>; // nº de responsáveis ligados
  ```
- Produces (`helpers/repositorio-memoria.ts`): `criarRepositorioMemoria(): RepositorioImportacao & { dados: { turnos; cursos; turmas; turmaTurnos; estudantes; estudanteTurmas; emails; responsaveis; vinculos; usuarios; vinculosUsuario } }` — `transacao` desfaz as mudanças do callback se ele lançar; `criarEstudante` lança `ErroRegistroDuplicado` se o registro existe em `dados.registrosOcupados` (Set pré-populável, simula outro tenant).

Comportamento de `importarBaseAlunos` — seções 6.1–6.3 do design; pontos que o design deixa ao construtor e ficam decididos aqui:
- Turmas processadas antes dos alunos, uma `transacao` por turma, só as usadas por algum aluno; mapa `sigla.toLowerCase() → turmaId | erro`.
- Turma referenciada por aluno e ausente de `turmas[]`: `buscarTurmasPorSigla`; 1 resultado → usa; 0 → erro `Aluno "<nome>": turma "<sigla>" não encontrada`; 2+ → `… turma "<sigla>" ambígua`.
- Cada aluno numa `transacao`; exceção dentro dela → erro `Aluno "<nome>": <mensagem>` e segue.
- "atualizados" conta alunos/responsáveis encontrados pela chave (mesmo sem mudança); "criados" os inseridos; responsável compartilhado conta uma vez por execução.
- E-mail do responsável: guarda `emailEncrypted`/`emailHash` (hash de `email.toLowerCase()`); se `usuarioId` vazio e `buscarUsuarioPorEmailHash` acha → `atualizarResponsavel({usuarioId})`; com `usuarioId`, `garantirVinculoUsuario` para cada `estudantesDoResponsavel`.

- [ ] **Step 1: Testes** (fixture sintética `contratoBase()` no próprio arquivo: 2 turmas, irmãos Ana e Bruno com responsável `cpf:52998224725` "Mãe", Carla com responsável `aluno:<chave Carla>|Mãe` sem CPF, Davi sem responsável e com 2 turmas):
  - `cria na primeira importação`: `estudantes.criados === 4`, `responsaveis.criados === 2`, `turmas.criadas === 2`, `cursos.criados`/`turnos.criados` > 0, `erros` vazio; registros `BG-<id>`.
  - `upsert: reimportar não duplica`: segunda execução → `criados 0`, `atualizados 4`; `dados.estudantes.length === 4`.
  - `null não sobrescreve`: reimportar com `sexo: null`, `filiacao_2: null`, `cpf: null` mantém os valores; com `sexo: "Masculino"` substitui.
  - `listas aditivas`: reimportar Davi com 1 turma e 1 telefone novo → continua com 2 turmas em `estudanteTurmas` e 3 telefones; `turmaId` principal não muda.
  - `irmãos compartilham responsável cpf:`: 1 registro em `responsaveis` com 2 vínculos.
  - `responsável sem CPF não é compartilhado`: Elisa com mesma mãe (nome) de Carla, sem CPF, chave `aluno:<chave Elisa>|Mãe` → 2 responsáveis distintos.
  - `CPF criptografado`: `cpfEncrypted !== "529.982.247-25"`, `descriptografarEmail(cpfEncrypted) === "529.982.247-25"`, `cpfHash === hashCpf(…)`.
  - `turma existente reaproveitada`: turma pré-cadastrada com sigla `TDS_A_MÓD_1_MATUTINO` e módulo `null` → `turmas.existentes === 1`, módulo passa a `"I"`; pré-cadastrada com módulo `"II"` → continua `"II"`.
  - `turma ambígua vira erro só do aluno` (2 turmas pré-cadastradas com a mesma sigla em caixas diferentes): erro contém o nome do aluno; os outros alunos importam.
  - `registro em uso`: `registrosOcupados = {"BG-<id Ana>"}` → Ana recebe `BG-<id>-2`.
  - Os 5 itens da Review Focus.
  - `ligarResponsavelAoUsuario`: responsável com e-mail e sem usuário; ao chamar com o hash → retorna 1 e cria `vinculosUsuario` para os dois irmãos.
  - Nenhuma mensagem de `erros` contém CPF ou `cpf:`.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar interface, repositório em memória e `importar.ts`.
- [ ] **Step 4:** testes passam.
- [ ] **Step 5: Commit** `feat(import-base-alunos): orquestração com upsert por chave`

### Task 4: Repositório Drizzle, rota e ligação no cadastro de usuário

**Files:**
- Create: `artifacts/api-server/src/lib/importar-base-alunos/repositorio-drizzle.ts`
- Modify: `artifacts/api-server/src/routes/import.ts` (rota nova no fim), `artifacts/api-server/src/routes/usuarios.ts` (após o insert em `POST /`), `lib/api-spec/openapi.yaml` (operação `importBaseAlunos`)
- Test: `artifacts/api-server/src/tests/importar-base-alunos-rota.test.ts`

**Interfaces:**
- Consumes: Task 1 (tabelas), Task 3 (`RepositorioImportacao`, `importarBaseAlunos`, `ligarResponsavelAoUsuario`, `ErroRegistroDuplicado`), `withTenant` de `middleware/tenant.ts`.
- Produces: `criarRepositorioDrizzle(escolaId: string): RepositorioImportacao` — cada método fora de `transacao` roda em `withTenant(escolaId, …)`; `transacao` abre um `withTenant` e passa um repositório preso ao `tx`; comparação sem caixa com `sql\`lower(${col}) = lower(${v})\``; inserts com `escolaId`; erro `23505` na constraint de `registro` → `ErroRegistroDuplicado`. `POST /api/import/alunos-seshat` → 200 com `ResultadoImportacao`.

- [ ] **Step 1: Testes** (padrão de `src/tests/cursos.test.ts`: `vi.mock("@workspace/db")` para as permissões; `vi.mock` de `../lib/importar-base-alunos/repositorio-drizzle.js` e `../lib/importar-base-alunos/importar.js`; `vi.mock("../lib/audit.js")`):
  - sem cookie → 401; sem `import:execute` → 403; token sem `escolaId` → 400 `"Contexto de escola não definido."`; `versao: 2` → 400.
  - válido → 200 com o retorno mockado; `criarRepositorioDrizzle` chamado com o `escolaId` do token.
  - `registrarAuditoria` chamado com `tabela` em `estudantes`, `responsaveis`, `turmas`, `endpoint: "POST /api/import/alunos-seshat"`, e `JSON.stringify(chamadas)` não contém o CPF nem `cpf:` da fixture.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar repositório Drizzle, rota (`requirePermissao("import:execute")`, `requireTenant`, `contratoV1Schema.safeParse` → 400 com a primeira mensagem), auditoria (`dadosDepois` = contagens). Em `usuarios.ts`, após criar o usuário e se `req.escolaId`: `await ligarResponsavelAoUsuario(criarRepositorioDrizzle(req.escolaId), emailHash, u.id)` num `try/catch` que não derruba a criação. Documentar a operação no OpenAPI.
- [ ] **Step 4:** testes passam; `RUN "cd artifacts/api-server && npx tsc --noEmit"` sem erros novos (comparar com a saída antes da mudança).
- [ ] **Step 5: Commit** `feat(import-base-alunos): rota POST /api/import/alunos-seshat`

### Task 5: Ficha do aluno

**Files:**
- Modify: `artifacts/api-server/src/routes/estudantes.ts:129-205` (GET `/:id`), `lib/api-spec/openapi.yaml` (schema `Estudante`: campos novos opcionais/nullable), gerados do Orval (`RUN "pnpm --filter @workspace/api-spec run codegen"`), `artifacts/seshat/src/pages/estudantes/detail.tsx`

**Interfaces:**
- Consumes: Task 1 (colunas/tabelas), Task 2 (`mascararCpf`), `descriptografarEmail`.
- Produces: resposta de `GET /api/estudantes/:id` com `nomeMae`, `filiacao2`, `sexo`, `cpf` (mascarado), `telefones: string[]`, `anee`, `dataMatricula`, `idBancoGeral`, `turmas: { id, sigla }[]` (de `estudante_turmas`), `contatos: { id, nome, parentesco, legal, telefones, temUsuario }[]` (de `responsavel_estudantes` + `responsaveis` não deletados). Campos existentes inalterados.

- [ ] **Step 1:** implementar a resposta (CPF decifrado só para mascarar; nada em log).
- [ ] **Step 2:** atualizar OpenAPI e rodar o codegen; `RUN "pnpm -w run typecheck"` sem erros novos.
- [ ] **Step 3:** em `detail.tsx`, cards somente leitura "Dados do Banco Geral" (campos acima, "—" para vazio) e "Contatos / Responsáveis" (lista; "sem contatos" quando vazia), com os componentes `Card` já usados na página.
- [ ] **Step 4:** typecheck do frontend sem erros novos.
- [ ] **Step 5: Commit** `feat(estudantes): ficha com dados do Banco Geral e contatos`

### Task 6: Card de importação

**Files:**
- Modify: `artifacts/seshat/src/pages/importar/index.tsx` (card "6. Importar Base de Alunos (JSON)" após o card 5)

**Interfaces:**
- Consumes: `POST /api/import/alunos-seshat` (Task 4) via `fetch(\`${BASE}/api/import/alunos-seshat\`, { method: "POST", credentials: "include", headers: {"Content-Type":"application/json"}, body })`, no mesmo estilo de `fetch` com `BASE` já usado no frontend.

- [ ] **Step 1:** input `accept=".json"`; ao escolher, `JSON.parse` e mostra "N alunos, M turmas (versão V)" ou erro "Arquivo não é um JSON de importação v1"; botão "Importar" desabilitado até um arquivo válido.
- [ ] **Step 2:** após enviar, mostra as contagens de `ResultadoImportacao` e a lista de `erros` (rolável), e `toast` de sucesso/erro como os outros cards.
- [ ] **Step 3:** typecheck do frontend sem erros novos.
- [ ] **Step 4: Commit** `feat(importar): card de importação da base de alunos (JSON)`

### Task 7: Spec, skill e teste com o JSON real

**Files:**
- Create: `.specs/features/import-base-alunos.md` (regras da seção 6 do design + "Casos de Teste" apontando para os testes das Tasks 2–4)
- Modify: `.claude/skills/seshat-import-estudantes/SKILL.md` (seção "Importação da base de alunos (JSON v1)"), `.claude/skills/seshat-portal-responsavel/SKILL.md` (responsáveis-contato e derivação de `responsaveis_estudantes`), `.specs/features/import.md` (link)
- Create: `artifacts/api-server/src/tests/importar-base-alunos-real.test.ts`

- [ ] **Step 1:** teste com `it.skipIf(!process.env.JSON_REAL)`: lê o arquivo, `contratoV1Schema.parse`, roda `importarBaseAlunos` no repositório em memória duas vezes e verifica: 1ª — `estudantes.criados === c.estudantes.length` menos os alunos com erro; 2ª — `criados === 0`; imprime só as contagens (nenhum nome/CPF).
- [ ] **Step 2:** rodar localmente montando a pasta do JSON real só no contêiner (`-v <pasta saida>:/real:ro -e JSON_REAL=/real/<arquivo>`); conferir as contagens contra o resumo da automação (1.904 alunos, 296 responsáveis, 87 turmas).
- [ ] **Step 3:** escrever spec e skills.
- [ ] **Step 4:** suíte inteira: `RUN "cd artifacts/api-server && npx vitest run"` — os testes novos passam e nenhum antigo passou a falhar (comparar com a execução antes da Task 1).
- [ ] **Step 5: Commit** `docs(import-base-alunos): spec, skills e teste com JSON real opcional`
