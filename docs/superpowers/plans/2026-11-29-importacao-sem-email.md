# Professores e coordenadores sem e-mail — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quem vem sem e-mail na importação de professores vira usuário com e-mail fictício (só entra pelo código de acesso, nunca recebe e-mail) e fica marcado como "E-mail pendente" para correção.

**Architecture:** Um módulo `lib/email-ficticio.ts` é a fonte única da regra. O mailer, o login e a recuperação de senha consultam essa regra; a API de usuários expõe `emailPendente` e um filtro; a importação cria o usuário com e-mail fictício e troca pelo real quando ele chegar. Sem mudança de banco.

**Tech Stack:** Express + drizzle (api-server), React + react-query (seshat), Vitest + supertest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-importacao-sem-email-design.md`

## Global Constraints

- Sem mudança de banco e sem dependência nova.
- E-mail fictício: `pendente.<16 hex aleatórios>@sem-email.invalid`; reconhecido por terminar em `@sem-email.invalid` (sem diferenciar maiúsculas).
- Nunca enviar e-mail para endereço fictício; nunca aceitar login digitando o e-mail fictício; nunca mostrar o endereço fictício na tela (mostrar "E-mail pendente").
- Mensagens de login e recuperação para o caso fictício idênticas às genéricas atuais (não revelar existência).
- Textos de interface em português. Typecheck sem erros novos (comparar `grep -c "error TS"` antes/depois); builds de api-server e seshat OK.
- Cliente gerado (`lib/api-client-react`, `lib/api-zod`): o `codegen` está quebrado e os gerados estão defasados — aplicar só o delta desta mudança, coerente com `lib/api-spec/openapi.yaml`.

## Review Focus

1. **E-mail fictício em maiúsculas ou com espaços** (ex.: digitado no login como `PENDENTE.ABC@SEM-EMAIL.INVALID `) → reconhecido e bloqueado. Teste na Task 1 (`ehEmailFicticio`) e na Task 2 (login).
2. **Lista de destinatários mista** no mailer (`to` com real + fictício, string com vírgula ou array) → envia só aos reais; só fictícios → não envia, sem erro. Teste na Task 1.
3. **Usuário com e-mail fictício salva o próprio e-mail real em Meu Perfil** (`PUT /api/usuarios/:id`) → passa a ter e-mail real e deixa de ser pendente; tentar salvar outro e-mail fictício pela tela → 400. Teste na Task 3.
4. **Reimportação**: servidor sem e-mail (usuário fictício) volta com e-mail real já usado por outro usuário → mantém o fictício e avisa; sem conflito → troca. Teste na Task 4.
5. **Mesma pessoa duas vezes no arquivo sem e-mail** (homônimo) → não cria usuário duplicado indevidamente nem une por engano; segue a regra de homônimos existente. Teste na Task 4.

---

### Task 1: Regra do e-mail fictício + bloqueio no mailer

**Files:**
- Create: `artifacts/api-server/src/lib/email-ficticio.ts`
- Modify: `artifacts/api-server/src/lib/mailer.ts` (função interna `enviar`, ~linha 170)
- Test: `artifacts/api-server/src/tests/email-ficticio.test.ts`, `artifacts/api-server/src/tests/mailer-ficticio.test.ts`

**Interfaces:**
- Produces:
  - `export const DOMINIO_EMAIL_FICTICIO = "sem-email.invalid"`
  - `export function gerarEmailFicticio(): string` → `pendente.<16 hex>@sem-email.invalid` (use `randomBytes(8).toString("hex")`)
  - `export function ehEmailFicticio(email: string | null | undefined): boolean` → `trim().toLowerCase().endsWith("@sem-email.invalid")`
  - `export function semFicticios(to: SendMailOptions["to"]): string[]` (no mailer ou em email-ficticio.ts) — normaliza `to` (string com vírgulas, array, objetos `{address}`) e remove fictícios.
  - `enviar()` passa a filtrar `opts.to` (e `cc`/`bcc` se existirem) com a regra; se não sobrar destinatário, retorna `{ previewUrl: null, capturado: false, conteudo: null }` sem chamar transporte e registra `[mailer] envio ignorado: destinatário sem e-mail`.

- [ ] **Step 1: Testes que falham**

```ts
// email-ficticio.test.ts
it("gera no formato esperado", () => expect(gerarEmailFicticio()).toMatch(/^pendente\.[0-9a-f]{16}@sem-email\.invalid$/));
it("gera valores diferentes", () => expect(gerarEmailFicticio()).not.toBe(gerarEmailFicticio()));
it.each(["pendente.abc@sem-email.invalid", " PENDENTE.ABC@SEM-EMAIL.INVALID "])("reconhece %s", (e) => expect(ehEmailFicticio(e)).toBe(true));
it.each(["fulano@escola.edu.br", "", null, undefined, "x@sem-email.invalid.com"])("não reconhece %s", (e) => expect(ehEmailFicticio(e)).toBe(false));
// mailer-ficticio.test.ts (mock de nodemailer/transport)
it("não chama o transporte quando o único destinatário é fictício", async () => { /* enviarEmailTeste("pendente.x@sem-email.invalid") → sendMail não chamado */ });
it("envia só aos reais numa lista mista", async () => { /* to: "a@x.com, pendente.y@sem-email.invalid" → sendMail com to ["a@x.com"] */ });
```

- [ ] **Step 2:** `pnpm --filter @workspace/api-server test src/tests/email-ficticio.test.ts src/tests/mailer-ficticio.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** `git commit -m "feat(api): regra do e-mail fictício e bloqueio de envio"`

---

### Task 2: Login e recuperação de senha

**Files:**
- Modify: `artifacts/api-server/src/routes/auth.ts` (`POST /login` ~linha 78; `POST /solicitar-recuperacao` ~linha 445)
- Test: `artifacts/api-server/src/tests/auth-email-ficticio.test.ts` (padrão de `auth.test.ts`)

**Interfaces:**
- Consumes: `ehEmailFicticio` (Task 1).
- `/login`: se `identificador` for e-mail e `ehEmailFicticio(identificador)`, responder 401 `{ error: "Identificador ou senha inválidos" }` **sem consultar o banco**. Login pelo código continua igual.
- `/solicitar-recuperacao`: se o e-mail informado for fictício, ou se o usuário encontrado tiver e-mail fictício, não gerar token nem enviar; responder exatamente a mesma resposta de sucesso genérica atual.

- [ ] **Step 1: Testes que falham** — login com `" PENDENTE.X@SEM-EMAIL.INVALID "` → 401 com a mensagem genérica e `db.select` não chamado; login por código de usuário com e-mail fictício → 200; recuperação com e-mail fictício → mesma resposta genérica, token não gravado, `enviarEmailRecuperacao` não chamado.
- [ ] **Step 2:** rodar o arquivo → FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat(api): login e recuperação ignoram e-mail fictício"`

---

### Task 3: API de usuários — `emailPendente`, filtro e reset de senha

**Files:**
- Modify: `artifacts/api-server/src/routes/usuarios.ts` (listagem `GET /` ~linha 110, `GET /:id`, `PUT /:id`, `POST /` , `POST /:id/resetar-senha` ~linha 676), `lib/api-spec/openapi.yaml`, gerados (delta)
- Test: `artifacts/api-server/src/tests/usuarios-email-pendente.test.ts`

**Interfaces:**
- Consumes: `ehEmailFicticio` (Task 1).
- Cada usuário retornado por `GET /` e `GET /:id` ganha `emailPendente: boolean`; quando `true`, o campo `email` vem `""` (o endereço fictício nunca sai da API).
- `GET /api/usuarios?emailPendente=true` (zod: `"true" | "false"` opcional): restringe ao escopo atual os usuários com e-mail fictício — buscar `id` + `emailEncrypted` do escopo (mesmo `whereClause` da listagem), descriptografar, filtrar, e aplicar `inArray(usuarios.id, ids)` na consulta paginada e no `count`. Lista vazia de ids → `{ itens: [], total: 0, ... }` sem consultar.
- `PUT /:id` e `POST /`: rejeitar com 400 "Informe um e-mail real" um e-mail fictício enviado pelo cliente; e-mail real substitui o fictício normalmente.
- `POST /:id/resetar-senha`: se o e-mail do usuário é fictício, não chama `enviarEmailBoasVindas` e responde `{ ok: true, senhaGerada, semEmail: true }` (demais: `semEmail: false`).

- [ ] **Step 1: Testes que falham** — listagem marca `emailPendente` e zera `email`; filtro `emailPendente=true` restringe e conta certo; filtro sem pendentes → vazio; `PUT` com e-mail fictício → 400; `PUT` com e-mail real em usuário pendente → 200 e `emailPendente` false depois; reset em pendente → `semEmail: true` e envio não chamado.
- [ ] **Step 2–4:** rodar o arquivo → FAIL → implementar (+ openapi `emailPendente` no item e no `UsuarioDetalhe`, query param `emailPendente`, `semEmail` na resposta do reset; gerados só com o delta) → PASS.
- [ ] **Step 5:** `git commit -m "feat(api): usuários com e-mail pendente — marcação, filtro e reset sem envio"`

---

### Task 4: Importação de professores

**Files:**
- Modify: `artifacts/api-server/src/lib/importar-professores-seshat/importar.ts` (`gravarServidor` ~linhas 228–320; contadores ~linha 42), `contrato.ts` (tipo do resultado, se o contador mora lá), `repositorio.ts` + `repositorio-drizzle.ts` (novos métodos)
- Test: `artifacts/api-server/src/tests/importar-professores-seshat.test.ts` (repositório em memória: `src/tests/helpers/repositorio-professores-memoria.ts`)

**Interfaces:**
- Consumes: `gerarEmailFicticio`, `ehEmailFicticio` (Task 1).
- Novo contador `usuarios.semEmail` em `ResultadoImportacaoProfessores`.
- Repositório ganha: `servidoresComEmailPorNome(nomeHash: string): Promise<ServidorRegistro[]>`; `emailDoUsuario(usuarioId: string): Promise<string | null>` (descriptografado); `atualizarEmailUsuario(usuarioId: string, d: { emailEncrypted: string; emailHash: string }): Promise<void>` (lança `ErroEmailEmUso` em violação de unicidade, como `criarUsuario`).
- Regras em `gravarServidor`:
  1. **Sem e-mail e sem usuário:** criar usuário com `gerarEmailFicticio()` (mesmo `criarUsuario`), ligar ao servidor, conceder papéis e (coordenador) `coordenador_cursos`; `usuarios.semEmail++`; aviso `sem e-mail; usuário criado com e-mail pendente (entra pelo código de acesso)`.
  2. **Papéis:** a concessão (`garantirUsuarioRole`) roda sempre que houver `usuarioId`, com ou sem e-mail na linha; falta de role continua impedindo criar usuário e gerando o aviso atual.
  3. **E-mail real chegou** (união `nome:`→`email:` ou servidor já ligado) e o usuário ligado tem e-mail fictício: `atualizarEmailUsuario`; se `ErroEmailEmUso`, manter fictício e avisar `e-mail já usado por outro usuário; mantido e-mail pendente`.
  4. **Linha sem e-mail de quem já foi importado com e-mail:** se `buscarServidorPorChave` não achar e `s.email` for nulo, procurar `servidoresComEmailPorNome(nomeHash)`; exatamente um, sem homônimo no arquivo e chave dele fora do arquivo → reutilizar (sem trocar `chaveHash` nem e-mail) e avisar `veio sem e-mail; usado o cadastro existente`. Senão, segue criando cadastro novo (regra 1).

- [ ] **Step 1: Testes que falham** (repositório em memória):
  - coordenador `{chave:"nome:FERNANDO JOSE CORREA DA FONSECA", email:null, perfis:["coordenador"], cursos:["TDS"]}` → 1 usuário criado com e-mail que `ehEmailFicticio`, papel coordenador, coordenação TDS ligada, `usuarios.semEmail === 1`, aviso com "e-mail pendente";
  - reimportação do mesmo com `email:"fernando@escola.df.gov.br"` (chave `email:`) → servidor unido, mesmo usuário, e-mail do usuário agora real, `usuarios.criados` não aumenta;
  - idem, mas e-mail real já de outro usuário → e-mail continua fictício + aviso;
  - servidor importado com e-mail e usuário; arquivo novo traz só `nome:` sem e-mail → nenhum servidor novo, aviso "veio sem e-mail", aulas ligadas ao servidor existente;
  - usuário existente recebe perfil novo numa linha sem e-mail → papel concedido;
  - dois servidores no arquivo com o mesmo nome, ambos sem e-mail → nenhum é unido a cadastro com e-mail existente (regra de homônimos).
- [ ] **Step 2–4:** `pnpm --filter @workspace/api-server test src/tests/importar-professores-seshat` → FAIL → implementar → PASS (incluir `-regras` e `-rota` sem regressão).
- [ ] **Step 5:** `git commit -m "fix(importação): professores e coordenadores sem e-mail viram usuários com e-mail pendente"`

---

### Task 5: Telas — Usuários e Meu Perfil

**Files:**
- Modify: `artifacts/seshat/src/pages/usuarios/index.tsx`, `artifacts/seshat/src/pages/meu-perfil/index.tsx`
- Test: `artifacts/seshat/src/pages/usuarios/usuarios.test.tsx`, `artifacts/seshat/src/pages/meu-perfil/meu-perfil.test.tsx` (criar se não existir)

**Interfaces:**
- Consumes: `emailPendente`, filtro `emailPendente`, `semEmail` do reset (Task 3).
- Usuários: onde mostra o e-mail, se `emailPendente` → etiqueta "E-mail pendente" (tokens do tema, contraste ≥ 4.5:1, sem cor neutra fixa); ao lado da busca, um interruptor/checkbox "Só e-mail pendente" que manda `emailPendente=true` e volta à página 1; no diálogo de edição, campo de e-mail vazio com ajuda "E-mail pendente — informe o e-mail real"; no reset com `semEmail: true`, o texto "Usuário sem e-mail: entregue o código de acesso e esta senha pessoalmente." no lugar de "enviada por e-mail".
- Meu Perfil: se `emailPendente`, campo vazio com ajuda "Seu e-mail ainda não foi cadastrado. Informe-o para receber avisos e recuperar a senha."

- [ ] **Step 1: Testes que falham** — etiqueta aparece e o endereço não; filtro manda `emailPendente=true` e reseta página; reset pendente mostra o texto de entrega pessoal; Meu Perfil pendente mostra campo vazio + ajuda.
- [ ] **Step 2–4:** `pnpm --filter @workspace/seshat test src/pages/usuarios src/pages/meu-perfil` → FAIL → implementar → PASS; suíte completa do seshat; typecheck sem erros novos; build.
- [ ] **Step 5:** conferência visual rápida (Vite + Playwright fora do repo, API simulada) de Usuários com um pendente, em 1280 escuro e 360 claro.
- [ ] **Step 6:** `git commit -m "feat(usuarios): etiqueta e filtro de e-mail pendente; entrega de senha sem e-mail"`
