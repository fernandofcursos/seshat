# Envio de credenciais iniciais — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Depois de uma carga de dados, o administrador envia (a qualquer tempo, filtrando por perfil) o e-mail inicial com código de acesso e senha provisória, sem que nenhuma senha seja guardada.

**Architecture:** A fila de pendentes é derivada de `usuarios.primeiro_acesso = true`. Ao enviar, o servidor gera uma senha nova, grava só o hash, manda o e-mail de boas-vindas existente e registra o resultado em uma tabela nova (só ids e status). A lógica fica em um serviço com repositório injetável (padrão de `importar-professores-seshat`); a rota é fina. O mailer passa a ter remetente fixo `noreply@seshat.app.br`.

**Tech Stack:** TypeScript, Express, Drizzle (Postgres + RLS), bcryptjs/bcrypt já usado em `routes/usuarios.ts`, Resend, vitest + supertest (API), React + wouter + vitest/RTL (front).

**Spec:** `docs/superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md`

## Global Constraints

- Remetente de todo e-mail: `Seshat <noreply@seshat.app.br>`; ignora `SMTP_FROM` e `RESEND_FROM`.
- Resend (`RESEND_API_KEY`) é o transporte principal; SMTP e captura local continuam como reserva, com o mesmo remetente.
- Nenhuma senha (nem cifrada) em banco, log, auditoria ou resposta de API.
- Senha provisória: `randomBytes(8).toString("base64url").slice(0, 10)`; hash `bcrypt` custo 12 (igual a `routes/usuarios.ts`).
- Nunca alterar a senha de usuário com `primeiro_acesso = false`; nunca enviar para e-mail fictício (`ehEmailFicticio`).
- Permissão nova: recurso `credenciais`, ação `enviar` (`credenciais:enviar`), concedida a quem tem `import:execute`.
- Rotas: `GET /api/credenciais-iniciais` e `POST /api/credenciais-iniciais/enviar`, ambas com `requirePermissao("credenciais:enviar")` e `requireTenant`; a escola vem sempre do token, nunca do corpo.
- Limite de 500 usuários por chamada de envio; pausa curta entre e-mails.
- Status do envio: `"enviado" | "falhou"`; `erro_codigo` é um código fixo curto (`email_invalido`, `envio_falhou`), nunca a mensagem do provedor.
- Menu: Manutenção → **Carga de Dados** → **Importar dados** (`/importar`) e **Enviar e-mails iniciais** (`/carga-dados/enviar-emails`). Textos da interface em português.
- Mensagens de commit em português, no estilo de `git log`.

## Review Focus

1. Usuário sem e-mail legível (descriptografia devolve `""`) → registra `falhou/email_invalido` e **não** troca a senha dele.
2. `usuarioIds` de outra escola ou inexistentes → ignorados, sem erro e sem vazar existência.
3. Filtro sem nenhum pendente → `200` com zeros, nunca `500`.
4. Provedor falha no meio do lote (cota, rede) → o restante continua; a resposta traz só o código, sem e-mail nem mensagem do provedor.
5. `pagina`/`porPagina` inválidos (0, negativo, texto) na listagem → valores padrão, sem erro.

---

### Task 1: Remetente fixo no mailer

**Files:**
- Modify: `artifacts/api-server/src/lib/mailer.ts` (`remetente()` ~linha 56, `enviarViaResend` ~linha 76-87)
- Test: `artifacts/api-server/src/tests/mailer-remetente.test.ts`

**Interfaces:**
- Produces: `export const REMETENTE = "Seshat <noreply@seshat.app.br>"` (consumido só por testes e pela skill de docs).

- [ ] **Step 1: Write the failing test** (`mailer-remetente.test.ts`, mesmo esqueleto de mocks de `mailer-ficticio.test.ts`). Casos:
  - `sendMail` do SMTP é chamado com `from` igual a `REMETENTE` mesmo com `SMTP_FROM="Outro <x@y.com>"` definido (usar `SMTP_HOST` para forçar o transporte SMTP).
  - Com `RESEND_API_KEY="re_x"`, `RESEND_FROM="Outro <x@y.com>"` e `fetch` stubado, o corpo enviado a `https://api.resend.com/emails` tem `from === REMETENTE`.
  - Com Resend e `RESEND_FROM` ausente, `from` continua `REMETENTE` (nunca `onboarding@resend.dev`).
  - `enviarEmailBoasVindas("a@x.com", "COD12345", "SenhaXyz123", "Fulana")` não escreve a senha `"SenhaXyz123"` em `console.log`/`console.error` (espiar os dois) em modo Resend e em modo SMTP.
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/tests/mailer-remetente.test.ts` — Expected: FAIL (`REMETENTE` não exportado).
- [ ] **Step 3: Implement.** Exportar `REMETENTE`; `remetente()` retorna `REMETENTE`; em `enviarViaResend` usar `REMETENTE` como `from` (remover o desvio para `onboarding@resend.dev` e a leitura de `RESEND_FROM`; manter o restante, inclusive o ramo "domínio não verificado → captura").
- [ ] **Step 4: Run** o arquivo novo e `npx vitest run src/tests/mailer-ficticio.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `git add artifacts/api-server/src/lib/mailer.ts artifacts/api-server/src/tests/mailer-remetente.test.ts && git commit -m "Mailer: remetente fixo noreply@seshat.app.br"`

### Task 2: Tabela de envios, migração e permissão

**Files:**
- Create: `lib/db/src/schema/envios-credenciais-iniciais.ts`
- Modify: `lib/db/src/schema/index.ts` (acrescentar `export * from "./envios-credenciais-iniciais";`)
- Create: `scripts/migrate-envio-credenciais-iniciais.sql`

**Interfaces:**
- Produces: `enviosCredenciaisIniciaisTable` com colunas `id`, `escolaId`, `usuarioId`, `enviadoPor`, `status` (`"enviado" | "falhou"`), `erroCodigo` (nullable), `criadoEm`. Consumido pela Task 3.

- [ ] **Step 1: Write the schema** no estilo de `lib/db/src/schema/usuarios.ts`: `usuarioId` → `usuarios.id` (`onDelete: "cascade"`), `escolaId` → `escolas.id` (`restrict`), `enviadoPor` uuid, `status` text.
- [ ] **Step 2: Write the migration** (idempotente, `BEGIN/COMMIT`, cabeçalho como `migrate-importar-professores-seshat.sql`): `CREATE TABLE IF NOT EXISTS envios_credenciais_iniciais`; `CHECK (status IN ('enviado','falhou'))`; índice `(usuario_id, criado_em DESC)`; RLS `ENABLE` + `FORCE` + política `tenant_isolation`/`super_admin` idêntica à de `migrate-multi-tenant.sql` (linhas 204-224); `INSERT INTO permissoes (recurso, acao) VALUES ('credenciais','enviar') ON CONFLICT DO NOTHING`; conceder a todo `role_id` que já tem `import:execute` (`INSERT INTO roles_permissoes ... SELECT rp.role_id, nova.id FROM roles_permissoes rp JOIN permissoes p ON p.id = rp.permissao_id AND p.recurso='import' AND p.acao='execute' ... ON CONFLICT DO NOTHING`).
- [ ] **Step 3: Register** o script do mesmo modo que `migrate-importar-professores-seshat.sql` (procurar essa string em `Makefile`, `entrypoint.sh`, `docs/` e replicar onde aparecer).
- [ ] **Step 4: Verify** — `cd lib/db && npx tsc --noEmit`; se houver Postgres de desenvolvimento, rodar o script duas vezes com `psql $DATABASE_URL -f scripts/migrate-envio-credenciais-iniciais.sql` — Expected: sem erro nas duas execuções.
- [ ] **Step 5: Commit** `git add lib/db scripts Makefile entrypoint.sh docs && git commit -m "Banco: tabela envios_credenciais_iniciais e permissão credenciais:enviar"` (só os arquivos que de fato mudaram).

### Task 3: Serviço, repositório e rotas da API

**Files:**
- Create: `artifacts/api-server/src/lib/credenciais-iniciais.ts` (serviço)
- Create: `artifacts/api-server/src/lib/credenciais-iniciais-repositorio.ts` (Drizzle)
- Create: `artifacts/api-server/src/routes/credenciais-iniciais.ts`
- Modify: `artifacts/api-server/src/index.ts` (importar e `app.use("/api/credenciais-iniciais", credenciaisIniciaisRouter);` junto das outras rotas, ~linha 140)
- Test: `artifacts/api-server/src/tests/credenciais-iniciais.test.ts` (serviço, repositório em memória) e `credenciais-iniciais-rota.test.ts` (guards, seguindo `importar-professores-seshat-rota.test.ts`)

**Interfaces:**
- Consumes: `enviosCredenciaisIniciaisTable` (Task 2); `enviarEmailBoasVindas(para, codigo, senha, nome)` de `lib/mailer.ts`; `descriptografarEmail` de `lib/crypto.ts`; `ehEmailFicticio` de `lib/email-ficticio.ts`; `registrarAuditoria` de `lib/audit.ts`.
- Produces (serviço):
  ```ts
  export const LIMITE_ENVIO = 500;
  export type StatusEnvio = "nunca" | "enviado" | "falhou";
  export type ItemPendente = { usuarioId: string; nome: string | null; perfis: string[]; emailMascarado: string; codigoAcesso: string; status: StatusEnvio; ultimoEnvioEm: string | null };
  export type FiltrosListagem = { perfil?: string; status?: StatusEnvio; busca?: string; pagina: number; porPagina: number };
  export type Selecao = { usuarioIds?: string[]; perfil?: string; somenteNaoEnviados?: boolean };
  export type AlvoEnvio = { usuarioId: string; nome: string | null; email: string; codigoAcesso: string };
  export type ResultadoEnvio = { enviados: number; ignorados: number; restantes: number; falhas: { usuarioId: string; motivo: "email_invalido" | "envio_falhou" }[] };
  export interface RepositorioCredenciais {
    listar(escolaId: string, f: FiltrosListagem): Promise<{ itens: ItemPendente[]; total: number; perfis: string[] }>;
    buscarAlvos(escolaId: string, s: Selecao, limite: number): Promise<{ alvos: AlvoEnvio[]; total: number }>;
    trocarSenhaSePendente(escolaId: string, usuarioId: string, senhaHash: string): Promise<boolean>;
    registrarEnvio(escolaId: string, usuarioId: string, adminId: string, status: "enviado" | "falhou", erroCodigo?: string): Promise<void>;
  }
  export function mascararEmail(email: string): string;              // "fulana@x.com" -> "f***@x.com"
  export function gerarSenhaProvisoria(): string;
  export async function enviarCredenciais(
    repo: RepositorioCredenciais,
    p: { escolaId: string; adminId: string; selecao: Selecao },
    deps?: { enviarEmail?: typeof enviarEmailBoasVindas; esperar?: (ms: number) => Promise<void>; gerarSenha?: () => string },
  ): Promise<ResultadoEnvio>;
  ```
- Produces (HTTP): `GET /` → `{ itens, total, pagina, porPagina, perfis }`; `POST /enviar` com `{ usuarioIds: string[] }` (máx. 500) **ou** `{ perfil: string, somenteNaoEnviados?: boolean }` → `ResultadoEnvio`.

- [ ] **Step 1: Write failing service tests** (`credenciais-iniciais.test.ts`, com um repositório em memória definido no próprio teste e `enviarEmail`/`esperar` como `vi.fn`):
  - `mascararEmail("fulana@x.com") === "f***@x.com"`.
  - envia: chama `enviarEmail(email, codigoAcesso, senha, nome)`; o hash recebido em `trocarSenhaSePendente` satisfaz `bcrypt.compare(senhaEnviada, hash)`; registra `"enviado"`; `enviados === 1`.
  - `trocarSenhaSePendente` devolve `false` (já definiu senha) → `ignorados === 1`, `enviarEmail` não chamado, nada registrado.
  - e-mail `""` → `falhas = [{ usuarioId, motivo: "email_invalido" }]`, `trocarSenhaSePendente` **não** chamado, registra `"falhou"/"email_invalido"`.
  - `enviarEmail` rejeita `new Error("quota ... fulana@x.com")` no 1º de 2 alvos → o 2º ainda é processado; `falhas[0].motivo === "envio_falhou"`; `JSON.stringify(resultado)` não contém o e-mail nem "quota".
  - 501 alvos disponíveis (`total: 501`, `alvos` com 500) → `restantes === 1`; `buscarAlvos` recebeu `limite === 500`.
  - `JSON.stringify(resultado)` e as chamadas a `registrarEnvio` nunca contêm a senha gerada.
  - `esperar` é chamado entre envios (n−1 vezes para n alvos).
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/tests/credenciais-iniciais.test.ts` — Expected: FAIL (módulo inexistente).
- [ ] **Step 3: Implement the service** em `lib/credenciais-iniciais.ts`: para cada alvo, em ordem, sequencial: valida e-mail (vazio/`ehEmailFicticio` → `email_invalido`) → gera senha → `bcrypt.hash(senha, 12)` → `trocarSenhaSePendente` (false → ignora) → `enviarEmail` (catch → `envio_falhou`) → `registrarEnvio`. `restantes = total - alvos.length`. Pausa padrão 200 ms via `setTimeout`.
- [ ] **Step 4: Run** o mesmo arquivo — Expected: PASS.
- [ ] **Step 5: Implement the Drizzle repository** (`criarRepositorioCredenciais(tx?)` em `credenciais-iniciais-repositorio.ts`): `listar` e `buscarAlvos` partem de `usuarios` com `escola_id = escolaId`, `deletado_em IS NULL`, `primeiro_acesso = true`, perfis via `usuarios_roles`⨝`roles`, último status via subconsulta em `envios_credenciais_iniciais` (mais recente por usuário); `busca` só por `ilike` no nome; e-mail decifrado com `descriptografarEmail` e fictícios excluídos; `status "nunca"` = sem registro. `trocarSenhaSePendente` é `UPDATE usuarios SET senha_hash, primeiro_acesso=true, tentativas_login_falhas=0, bloqueado_ate=NULL, atualizado_em=now() WHERE id=? AND escola_id=? AND primeiro_acesso=true` devolvendo se afetou 1 linha. Executar tudo com `withTenant(escolaId, …)` de `middleware/tenant.ts`.
- [ ] **Step 6: Write failing route tests** (`credenciais-iniciais-rota.test.ts`, mesmo esqueleto de mocks/`buildApp`/`cookie` do teste de rota de professores; mockar `../lib/credenciais-iniciais.js` e `../lib/credenciais-iniciais-repositorio.js`):
  - sem cookie → 401; token sem `credenciais:enviar` → 403; token sem escola → 400.
  - `POST /enviar` sem `usuarioIds` nem `perfil` → 400; `usuarioIds` com mais de 500 itens → 400; `perfil` com mais de 64 caracteres → 400.
  - `POST /enviar` válido → 200; `enviarCredenciais` recebe `escolaId` do token (mesmo que o corpo traga outro `escolaId`) e `adminId` do token; `registrarAuditoria` chamado com `tabela: "envios_credenciais_iniciais"`, `operacao: "INSERT"` e `dadosDepois` com `{ enviados, falhas, ignorados }` numéricos e **sem** senha/e-mail.
  - `POST` com zero pendentes (serviço devolve zeros) → 200.
  - `GET /?pagina=0&porPagina=abc` → serviço chamado com `pagina: 1` e `porPagina: 50`; `GET /?perfil=professor&status=nunca` repassa os filtros.
- [ ] **Step 7: Implement the route** e registrá-la em `index.ts`. Validar o corpo à mão (padrão do arquivo `routes/import.ts`); `porPagina` máximo 100.
- [ ] **Step 8: Run** `npx vitest run src/tests/credenciais-iniciais-rota.test.ts src/tests/credenciais-iniciais.test.ts && npx tsc --noEmit` — Expected: PASS, sem erros de tipo.
- [ ] **Step 9: Commit** `git add artifacts/api-server && git commit -m "API: listar e enviar credenciais iniciais sem guardar senha"`

### Task 4: Tela "Enviar e-mails iniciais"

**Files:**
- Create: `artifacts/seshat/src/pages/carga-dados/enviar-emails.tsx`
- Modify: `artifacts/seshat/src/App.tsx` (import e `<Route path="/carga-dados/enviar-emails" component={EnviarEmailsIniciaisPage} />` junto de `/importar`, ~linha 131)
- Test: `artifacts/seshat/src/pages/carga-dados/enviar-emails.test.tsx`

**Interfaces:**
- Consumes: `GET/POST /api/credenciais-iniciais` (Task 3) via `customFetch` de `@workspace/api-client-react`; componentes `Table`, `Checkbox`, `Select`, `AlertDialog`, `Badge`, `Button` de `@/components/ui`, `useToast`; paginação de `@/pages/usuarios/paginacao` se o componente servir como está.
- Produces: `export default function EnviarEmailsIniciaisPage()`.

- [ ] **Step 1: Write failing tests** (RTL; `customFetch` mockado; casos):
  - carrega e mostra nome, perfil, e-mail mascarado, código de acesso e status ("Nunca enviado", "Enviado em …", "Falhou").
  - trocar o filtro de perfil refaz a consulta com `perfil=` na URL.
  - selecionar uma linha e clicar **Enviar e-mails (1)** abre confirmação com o texto "senhas novas" e "e-mails anteriores deixam de valer"; só depois de confirmar faz `POST` com `{ usuarioIds: [id] }`.
  - "Selecionar todos do filtro" + confirmar → `POST` com `{ perfil, somenteNaoEnviados: true }`.
  - após o envio mostra "enviados / falhas / ignorados / restantes" e recarrega a lista; com `restantes > 0` mostra aviso para continuar.
  - nenhuma senha aparece na tela.
- [ ] **Step 2: Run** `cd artifacts/seshat && npx vitest run src/pages/carga-dados/enviar-emails.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** a página (estados: filtros, seleção, página, diálogo, resultado) e a rota em `App.tsx`. Opções do filtro de perfil vêm de `perfis` da resposta do `GET`.
- [ ] **Step 4: Run** o teste e `npx tsc -p tsconfig.json --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit** `git add artifacts/seshat && git commit -m "Tela: enviar e-mails iniciais com filtro por perfil"`

### Task 5: Menu "Carga de Dados" e atalho na importação

**Files:**
- Modify: `artifacts/seshat/src/components/navegacao/use-nav-groups.tsx` (`canImport` ~linha 44; bloco "Manutenção" ~linhas 275-292)
- Modify: `artifacts/seshat/src/pages/importar/index.tsx` (atalho no topo)
- Test: `artifacts/seshat/src/components/navegacao/use-nav-groups.test.tsx`, `artifacts/seshat/src/pages/importar/index.test.tsx`

**Interfaces:**
- Consumes: rota `/carga-dados/enviar-emails` (Task 4); permissão `credenciais:enviar`.

- [ ] **Step 1: Write failing tests.** Menu: usuário com `import:execute` e `credenciais:enviar` → grupo Manutenção tem subgrupo `Carga de Dados` com itens `["Importar dados" → "/importar", "Enviar e-mails iniciais" → "/carga-dados/enviar-emails"]` e **não** existe subgrupo "Importação"; só `import:execute` → apenas "Importar dados"; só `credenciais:enviar` → apenas "Enviar e-mails iniciais"; nenhuma das duas → sem Manutenção/Carga. Página `/importar`: com `credenciais:enviar` mostra link "Enviar e-mails iniciais" para `/carga-dados/enviar-emails`; sem a permissão não mostra.
- [ ] **Step 2: Run** `cd artifacts/seshat && npx vitest run src/components/navegacao src/pages/importar/index.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** `canEnviarCredenciais = hasAny("credenciais:enviar")`; o bloco Manutenção aparece se `canImport || canEnviarCredenciais`; o subgrupo "Importação" (5 itens) vira "Carga de Dados" (ícone `Upload`) com os dois itens condicionais (ícones `Upload` e `Mail`). Conferir `todasAsRotas` e a chave única de item (comentário na ~linha 342) com os hrefs novos. Em `/importar`, ler permissões com `useAuth` e exibir o atalho.
- [ ] **Step 6: Run** a suíte inteira do front `npx vitest run && npx tsc -p tsconfig.json --noEmit` — Expected: PASS.
- [ ] **Step 7: Commit** `git add artifacts/seshat && git commit -m "Menu: Carga de Dados com Importar dados e Enviar e-mails iniciais"`

### Task 6: Documentação, ambiente e verificação final

**Files:**
- Modify: `.claude/skills/seshat-mailer/SKILL.md` (remetente fixo, Resend principal, remover `RESEND_FROM`/`SMTP_FROM` da tabela), `env.dev` (comentário com `RESEND_API_KEY=` vazio e nota "remetente fixo no código")
- Create: `.claude/skills/seshat-credenciais-iniciais/SKILL.md` (fila derivada de `primeiro_acesso`, nada de senha guardada, rotas, permissão, limites)
- Modify: `docs/superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md` §5.7: corrigir a frase sobre o log da captura local — o log do mailer registra só assunto e destinatário; o risco real é a prévia pública do Ethereal em desenvolvimento e o conteúdo devolvido por `EnvioInfo.conteudo`; ambos são cobertos pelo teste da Task 1.

- [ ] **Step 1: Write** os três documentos acima.
- [ ] **Step 2: Verify** (skill `superpowers:verification-before-completion`): `cd artifacts/api-server && npx vitest run && npx tsc --noEmit`; `cd ../seshat && npx vitest run && npx tsc -p tsconfig.json --noEmit` — Expected: tudo verde; informar qualquer falha pré-existente separadamente.
- [ ] **Step 3: Commit** `git add .claude docs env.dev && git commit -m "Docs: remetente fixo e envio de credenciais iniciais"`
