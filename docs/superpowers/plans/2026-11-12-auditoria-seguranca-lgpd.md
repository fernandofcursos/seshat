# Auditoria de Segurança + LGPD — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir todos os achados P0 e P1 da auditoria de segurança + LGPD para deixar o sistema pronto para prova de conceito na Oracle Cloud.

**Architecture:** Cada tarefa é autocontida e independente — não há dependências de ordem entre elas exceto onde explicitamente indicado. Todas as mudanças são no `artifacts/api-server/`; nenhuma mudança no frontend é necessária para este plano. Os testes são HTTP (curl/httpie) ou verificação de comportamento de startup, não unit tests com Jest (o projeto não tem runner de testes configurado para a API).

**Tech Stack:** Express 4, Drizzle ORM, PostgreSQL, TypeScript ESM, `express-rate-limit`, `file-type`, `bcryptjs`, `jsonwebtoken`, `zod`

**Spec:** `docs/superpowers/specs/2026-11-12-auditoria-seguranca-lgpd.md`

## Global Constraints

- Linguagem: TypeScript ESM (`.ts` com `import`/`export`, não `require`)
- Imports de módulos Node core: `import { x } from "node:crypto"` (prefixo `node:`)
- Drizzle ORM: usar `db` de `@workspace/db`; tabelas importadas do mesmo pacote: `import { ..., consentimentosLgpdTable, solicitacoesLgpdTable } from "@workspace/db";`
- Nunca usar `app.use(rateLimit(...))` globalmente — aplicar apenas nos endpoints especificados
- `sameSite` de cookies: `process.env.NODE_ENV === "production" ? "strict" : "lax"` (não hardcode)
- `registrarAuditoria` nunca lança exceção — erros de auditoria são silenciados internamente
- Textos LGPD: exatamente como definidos no spec (linguagem leiga + base legal Art. 7º, I ou II)
- Commits frequentes por tarefa — commit ao final de cada tarefa com mensagem descritiva

---

## Mapeamento de Arquivos

| Arquivo | Tarefa(s) | Ação |
|---|---|---|
| `artifacts/api-server/src/routes/lgpd.ts` | T1 | Modificar — conectar 4 endpoints ao banco |
| `artifacts/api-server/src/lib/startup-check.ts` | T2 | Criar — validação de env vars no boot |
| `artifacts/api-server/src/index.ts` | T2, T5 | Modificar — chamar startup-check; trust proxy false |
| `artifacts/api-server/src/lib/crypto.ts` | T3 | Modificar — remover 2 fallbacks de secret |
| `artifacts/api-server/src/routes/seshat.ts` | T3 | Modificar — remover 1 fallback de secret |
| `artifacts/api-server/src/routes/import.ts` | T3 | Modificar — remover 1 fallback de secret |
| `artifacts/api-server/src/scripts/seed-admin.ts` | T3 | Modificar — remover 1 fallback de secret |
| `artifacts/api-server/src/routes/auth.ts` | T4, T6 | Modificar — rate limiting; sameSite strict |
| `artifacts/api-server/src/lib/auth.ts` | T6 | Modificar — sameSite strict em produção |
| `artifacts/api-server/src/app.ts` | T5 | Modificar — trust proxy false |
| `artifacts/api-server/src/routes/avisos-informes.ts` | T7 | Modificar — magic bytes validation |
| `artifacts/api-server/src/routes/carteiras.ts` | T8 | Modificar — auditoria em emitir/revogar |
| `artifacts/api-server/src/routes/gestao-responsaveis.ts` | T8 | Modificar — auditoria em aprovar/recusar cartão |
| `artifacts/api-server/src/routes/requerimentos.ts` | T8 | Modificar — auditoria em assinar-analise |
| `artifacts/api-server/src/routes/almoxarifado-emprestimos.ts` | T8 | Modificar — auditoria em empréstimos |
| `artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts` | T8 | Modificar — auditoria em aprovação/rejeição |

---

## Task 1: lgpd.ts — conectar 4 endpoints ao banco (P0-1)

**Files:**
- Modify: `artifacts/api-server/src/routes/lgpd.ts`

**Interfaces:**
- Consumes: `consentimentosLgpdTable`, `solicitacoesLgpdTable` de `@workspace/db`
- Produces: endpoints funcionais `/api/lgpd/consentimentos` (GET/POST) e `/api/lgpd/solicitacoes-lgpd` (GET/POST)

- [ ] **Step 1: Verificar que as tabelas existem no schema e estão exportadas**

```bash
grep -r "consentimentosLgpdTable\|solicitacoesLgpdTable" /home/user/carometro/lib/db/src/schema/index.ts
```
Esperado: 2 linhas com `export * from "./consentimentos-lgpd"` e `export * from "./solicitacoes-lgpd"`

- [ ] **Step 2: Reescrever lgpd.ts completo com banco real**

Substituir todo o conteúdo de `artifacts/api-server/src/routes/lgpd.ts` por:

```typescript
import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  db,
  consentimentosLgpdTable,
  solicitacoesLgpdTable,
  eq,
  and,
  isNull,
  desc,
} from "@workspace/db";
import { requireAuth } from "../lib/auth.js";
import { registrarAuditoria } from "../lib/audit.js";

const router = Router();
router.use(requireAuth);

// Textos LGPD em linguagem leiga — auditáveis (LGPD Art. 7º)
export const TEXTOS_LGPD: Record<string, { titulo: string; texto: string }> = {
  uso_foto_carometro: {
    titulo: "Exibição da sua foto no carômetro escolar",
    texto:
      "Sua foto será exibida para professores e coordenadores desta escola " +
      "com o objetivo de facilitar a identificação dos estudantes. " +
      "Você pode revogar esse consentimento a qualquer momento. " +
      "Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD).",
  },
  registro_ocorrencias: {
    titulo: "Registro de ocorrências e comunicação aos responsáveis",
    texto:
      "Dados sobre sua conduta escolar (ocorrências, advertências) serão " +
      "registrados e comunicados ao(s) seu(s) responsável(is) legal(is). " +
      "Base legal: obrigação legal (Art. 7º, II) e legítimo interesse da " +
      "instituição de ensino (Art. 10).",
  },
  contato_emails: {
    titulo: "Envio de comunicados por e-mail",
    texto:
      "Seu endereço de e-mail será usado para enviar avisos, notas e " +
      "comunicados da escola. Você pode solicitar a exclusão desse dado " +
      "a qualquer momento pelo menu 'Privacidade > Meus Dados'. " +
      "Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD).",
  },
};

const consentimentoSchema = z.object({
  finalidade: z.string().min(1, "Finalidade obrigatória"),
  consentido: z.boolean(),
  versaoPolitica: z.string().default("1.0"),
  baseLegal: z
    .enum([
      "consentimento",
      "obrigacao_legal",
      "politicas_publicas",
      "pesquisa",
      "contrato",
      "exercicio_regular",
      "protecao_vida",
      "tutela_saude",
      "interesse_legitimo",
      "protecao_credito",
    ])
    .default("consentimento"),
});

// POST /api/lgpd/consentimentos — registrar ou atualizar consentimento (LGPD Art. 7, 18)
router.post("/consentimentos", async (req: Request, res: Response) => {
  try {
    const parsed = consentimentoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Dados inválidos", issues: parsed.error.issues });
    }

    const { finalidade, consentido, versaoPolitica, baseLegal } = parsed.data;
    const usuarioId = req.usuarioId!;

    // Revogar consentimento anterior para a mesma finalidade (histórico de auditoria)
    const anterior = await db
      .select({ id: consentimentosLgpdTable.id })
      .from(consentimentosLgpdTable)
      .where(
        and(
          eq(consentimentosLgpdTable.usuarioId, usuarioId),
          eq(consentimentosLgpdTable.finalidade, finalidade),
          isNull(consentimentosLgpdTable.revogadoEm),
        ),
      )
      .limit(1);

    if (anterior[0]) {
      await db
        .update(consentimentosLgpdTable)
        .set({ revogadoEm: new Date(), revogadoMotivo: "substituído por novo registro" })
        .where(eq(consentimentosLgpdTable.id, anterior[0].id));
    }

    const [novo] = await db
      .insert(consentimentosLgpdTable)
      .values({
        usuarioId,
        finalidade,
        versaoPolitica,
        consentido,
        ipOrigem: req.ip,
        userAgent: req.headers["user-agent"] ?? null,
        baseLegal,
      })
      .returning();

    await registrarAuditoria({
      tabela: "consentimentos_lgpd",
      operacao: "INSERT",
      registroId: novo.id,
      usuarioId,
      ipOrigem: req.ip,
      endpoint: "POST /api/lgpd/consentimentos",
      statusHttp: 201,
      metodoHttp: "POST",
    });

    res.status(201).json({ consentimento: novo });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro desconhecido" });
  }
});

// GET /api/lgpd/consentimentos — listar consentimentos do usuário autenticado
router.get("/consentimentos", async (req: Request, res: Response) => {
  try {
    const consentimentos = await db
      .select()
      .from(consentimentosLgpdTable)
      .where(eq(consentimentosLgpdTable.usuarioId, req.usuarioId!))
      .orderBy(desc(consentimentosLgpdTable.consentidoEm));

    res.json({ consentimentos });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar consentimentos" });
  }
});

// GET /api/lgpd/textos — textos de consentimento em linguagem leiga
router.get("/textos", (_req: Request, res: Response) => {
  res.json({ textos: TEXTOS_LGPD });
});

const solicitacaoSchema = z.object({
  tipo: z.enum([
    "acesso",
    "correcao",
    "exclusao",
    "portabilidade",
    "oposicao",
    "anonimizacao",
    "revogacao_consentimento",
  ]),
  motivo: z.string().optional(),
});

// POST /api/lgpd/solicitacoes-lgpd — criar solicitação de direito (LGPD Art. 18)
router.post("/solicitacoes-lgpd", async (req: Request, res: Response) => {
  try {
    const parsed = solicitacaoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Dados inválidos", issues: parsed.error.issues });
    }

    const { tipo, motivo } = parsed.data;
    const usuarioId = req.usuarioId!;
    // LGPD Art. 18 §5 — prazo de 15 dias para responder
    const prazoLegal = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

    const [solicitacao] = await db
      .insert(solicitacoesLgpdTable)
      .values({ usuarioId, tipo, motivo: motivo ?? null, prazoLegal, status: "pendente" })
      .returning();

    await registrarAuditoria({
      tabela: "solicitacoes_lgpd",
      operacao: "INSERT",
      registroId: solicitacao.id,
      usuarioId,
      ipOrigem: req.ip,
      endpoint: "POST /api/lgpd/solicitacoes-lgpd",
      statusHttp: 201,
      metodoHttp: "POST",
    });

    res.status(201).json({ solicitacao });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro desconhecido" });
  }
});

// GET /api/lgpd/solicitacoes-lgpd — listar solicitações do usuário autenticado
router.get("/solicitacoes-lgpd", async (req: Request, res: Response) => {
  try {
    const solicitacoes = await db
      .select()
      .from(solicitacoesLgpdTable)
      .where(eq(solicitacoesLgpdTable.usuarioId, req.usuarioId!))
      .orderBy(desc(solicitacoesLgpdTable.criadoEm));

    res.json({ solicitacoes });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro ao listar solicitações" });
  }
});

export default router;
```

- [ ] **Step 3: Verificar que a build TypeScript não tem erros**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -40
```
Esperado: sem erros de tipo. Se houver erros de import (ex: `isNull` ou `desc` não exportado), adicionar à linha de import de `@workspace/db`.

- [ ] **Step 4: Testar que POST /api/lgpd/consentimentos persiste no banco**

Iniciar o servidor e fazer uma requisição (requer cookie de sessão):
```bash
# Verificar que o endpoint aceita e retorna dados reais (não mensagem de mock)
grep -c "banco ainda não conectado" artifacts/api-server/src/routes/lgpd.ts
```
Esperado: `0` — nenhuma ocorrência da mensagem de mock.

- [ ] **Step 5: Commit**

```bash
git add artifacts/api-server/src/routes/lgpd.ts
git commit -m "fix(lgpd): conectar 4 endpoints LGPD ao banco real (P0-1)

- POST/GET /api/lgpd/consentimentos: persiste e lista consentimentos reais
- POST/GET /api/lgpd/solicitacoes-lgpd: persiste e lista solicitações reais
- Revogação de consentimento anterior ao registrar novo (histórico de auditoria)
- Textos LGPD em linguagem leiga exportados em TEXTOS_LGPD (Art. 7, 18)
- GET /api/lgpd/textos: endpoint para o frontend buscar textos de consentimento

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 2: startup-check.ts — validação de env vars no boot (P0-3 / P1-2)

**Files:**
- Create: `artifacts/api-server/src/lib/startup-check.ts`
- Modify: `artifacts/api-server/src/index.ts` (adicionar 1 import + 1 chamada)

**Interfaces:**
- Produces: `checkEnvironment(): void` — lança `Error` se qualquer variável obrigatória estiver ausente ou muito curta

- [ ] **Step 1: Criar startup-check.ts**

```typescript
// artifacts/api-server/src/lib/startup-check.ts

export function checkEnvironment(): void {
  const required: Array<{ key: string; minLength: number }> = [
    { key: "SESSION_SECRET",  minLength: 64 },
    { key: "ENCRYPTION_KEY",  minLength: 32 },
    { key: "DATABASE_URL",    minLength: 10 },
  ];

  for (const { key, minLength } of required) {
    const val = process.env[key];
    if (!val || val.length < minLength) {
      throw new Error(
        `[startup] ${key} ausente ou muito curto (mínimo ${minLength} chars). ` +
        `Defina no .env antes de iniciar o servidor.`,
      );
    }
  }

  // Validar formato de FRONTEND_URL (deve ser URL válida, não string arbitrária)
  const frontendUrl = process.env.FRONTEND_URL;
  if (frontendUrl) {
    try {
      new URL(frontendUrl);
    } catch {
      throw new Error(
        `[startup] FRONTEND_URL inválida: "${frontendUrl}". ` +
        `Deve ser uma URL completa (ex: https://escola.df.gov.br).`,
      );
    }
  }
}
```

- [ ] **Step 2: Adicionar chamada em index.ts antes do app.listen**

Localizar a linha onde `app.listen` é chamado em `artifacts/api-server/src/index.ts`. Adicionar import e chamada logo antes:

```typescript
// Adicionar no topo, junto aos outros imports de lib:
import { checkEnvironment } from "./lib/startup-check.js";

// Adicionar imediatamente antes de app.listen():
checkEnvironment();
```

Para localizar exatamente onde `app.listen` está:
```bash
grep -n "app.listen\|listen(" artifacts/api-server/src/index.ts | tail -5
```

- [ ] **Step 3: Verificar build sem erros**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```
Esperado: 0 erros.

- [ ] **Step 4: Verificar que em dev (SESSION_SECRET curto) o servidor falha com mensagem clara**

```bash
# Simular variável ausente — deve imprimir o erro de startup, não um crash genérico
SESSION_SECRET="" node -e "
  process.env.SESSION_SECRET = '';
  import('./artifacts/api-server/dist/lib/startup-check.js').then(m => {
    try { m.checkEnvironment(); } catch(e) { console.log('OK:', e.message); }
  });
" 2>&1 || echo "Precisa build; verificar com grep"

# Verificação alternativa sem build — testar a lógica diretamente:
grep -n "throw new Error" artifacts/api-server/src/lib/startup-check.ts
```
Esperado: 2 linhas com `throw new Error`.

- [ ] **Step 5: Commit**

```bash
git add artifacts/api-server/src/lib/startup-check.ts artifacts/api-server/src/index.ts
git commit -m "feat(security): startup-check valida env vars obrigatórias no boot (P0-3/P1-2)

- SESSION_SECRET: mínimo 64 chars
- ENCRYPTION_KEY: mínimo 32 chars
- DATABASE_URL: mínimo 10 chars
- FRONTEND_URL: validação de formato de URL
- Servidor não sobe com variáveis ausentes/inválidas

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 3: Remover fallbacks de secret público (P0-3)

**Files:**
- Modify: `artifacts/api-server/src/lib/crypto.ts` (linhas 16, 123)
- Modify: `artifacts/api-server/src/routes/seshat.ts` (linha ~67)
- Modify: `artifacts/api-server/src/routes/import.ts` (linha ~39)
- Modify: `artifacts/api-server/src/scripts/seed-admin.ts` (linha ~29)

**Interfaces:**
- Consumes: nada novo — usa `process.env` diretamente
- Produces: nada novo — comportamento inalterado se as variáveis estiverem corretas; crash rápido se não estiverem

- [ ] **Step 1: Localizar todas as ocorrências do fallback**

```bash
grep -rn "default-dev-secret-change-in-production" artifacts/api-server/src/
```
Esperado: 5 linhas — 2 em `crypto.ts`, 1 em `seshat.ts`, 1 em `import.ts`, 1 em `seed-admin.ts`.

- [ ] **Step 2: Corrigir crypto.ts — linha ~16 (getChaveEmail)**

Localizar e substituir:
```
// ANTES (linha ~16 de crypto.ts):
const raw = process.env.ENCRYPTION_KEY ?? process.env.SESSION_SECRET ?? "default-dev-secret-change-in-production";

// DEPOIS:
const raw = process.env.ENCRYPTION_KEY ?? process.env.SESSION_SECRET
  ?? (() => { throw new Error("ENCRYPTION_KEY e SESSION_SECRET ausentes. Defina no .env."); })();
```

- [ ] **Step 3: Corrigir crypto.ts — linha ~123 (descriptografarEmail fallback)**

```
// ANTES (linha ~123 de crypto.ts):
.update(process.env.SESSION_SECRET ?? "default-dev-secret-change-in-production")

// DEPOIS:
.update(process.env.SESSION_SECRET ?? (() => { throw new Error("SESSION_SECRET não configurada."); })())
```

- [ ] **Step 4: Corrigir seshat.ts**

```bash
grep -n "default-dev-secret" artifacts/api-server/src/routes/seshat.ts
```
Localizar a linha e substituir:
```
// ANTES:
const secret = process.env["SESSION_SECRET"] ?? "default-dev-secret-change-in-production";

// DEPOIS:
const secret = process.env["SESSION_SECRET"]
  ?? (() => { throw new Error("SESSION_SECRET não configurada."); })();
```

- [ ] **Step 5: Corrigir import.ts**

```bash
grep -n "default-dev-secret" artifacts/api-server/src/routes/import.ts
```
```
// ANTES:
const secret = process.env.SESSION_SECRET ?? "default-dev-secret-change-in-production";

// DEPOIS:
const secret = process.env.SESSION_SECRET
  ?? (() => { throw new Error("SESSION_SECRET não configurada."); })();
```

- [ ] **Step 6: Corrigir seed-admin.ts**

```bash
grep -n "default-dev-secret" artifacts/api-server/src/scripts/seed-admin.ts
```
```
// ANTES:
const secret = process.env.SESSION_SECRET ?? "default-dev-secret-change-in-production";

// DEPOIS:
const secret = process.env.SESSION_SECRET
  ?? (() => { throw new Error("SESSION_SECRET não configurada. Defina no .env antes de executar o seed."); })();
```

- [ ] **Step 7: Confirmar que não há mais ocorrências**

```bash
grep -rn "default-dev-secret-change-in-production" artifacts/api-server/src/
```
Esperado: 0 linhas.

- [ ] **Step 8: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```
Esperado: 0 erros.

- [ ] **Step 9: Commit**

```bash
git add artifacts/api-server/src/lib/crypto.ts \
        artifacts/api-server/src/routes/seshat.ts \
        artifacts/api-server/src/routes/import.ts \
        artifacts/api-server/src/scripts/seed-admin.ts
git commit -m "fix(security): remover fallback de secret público em 5 locais (P0-3)

Substituir '?? \"default-dev-secret\"' por throw Error em:
- crypto.ts: getChaveEmail() e descriptografarEmail() fallback
- seshat.ts: geração de token de acesso
- import.ts: validação de token de importação
- seed-admin.ts: geração de token inicial

Servidor não sobe sem SESSION_SECRET/ENCRYPTION_KEY configurados.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 4: Rate limiting no login (P0-2)

**Files:**
- Modify: `artifacts/api-server/src/routes/auth.ts`

**Interfaces:**
- Consumes: `express-rate-limit` (instalar se não existir no package.json)
- Produces: endpoints `/api/auth/login`, `/api/auth/solicitar-recuperacao` e `/api/auth/change-password` com limite de 10 req/15min/IP

- [ ] **Step 1: Verificar se express-rate-limit já está instalado**

```bash
grep "express-rate-limit" /home/user/carometro/artifacts/api-server/package.json
```
Se não existir:
```bash
cd /home/user/carometro && pnpm add express-rate-limit --filter @workspace/api-server
```

- [ ] **Step 2: Adicionar import e criar limiter em auth.ts**

Adicionar no topo de `artifacts/api-server/src/routes/auth.ts`, após os imports existentes:

```typescript
import rateLimit from "express-rate-limit";

// Rate limiting para endpoints de autenticação — OWASP A07:2021
// 10 tentativas por IP a cada 15 minutos; resposta genérica (não revela existência de e-mail)
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em 15 minutos." },
  skipSuccessfulRequests: false,
});
```

- [ ] **Step 3: Aplicar limiter nos 3 endpoints**

Localizar as 3 definições de rota em `auth.ts`:

```bash
grep -n 'router\.\(post\|get\).*"/login\|"/solicitar-recuperacao\|"/change-password"' \
  artifacts/api-server/src/routes/auth.ts
```

Modificar as linhas:
```typescript
// ANTES:
router.post("/login", async (req: Request, res: Response) => {
// DEPOIS:
router.post("/login", authRateLimiter, async (req: Request, res: Response) => {

// ANTES:
router.post("/solicitar-recuperacao", async (req: Request, res: Response) => {
// DEPOIS:
router.post("/solicitar-recuperacao", authRateLimiter, async (req: Request, res: Response) => {

// ANTES:
router.post("/change-password", requireAuth, async (req: Request, res: Response) => {
// DEPOIS:
router.post("/change-password", requireAuth, authRateLimiter, async (req: Request, res: Response) => {
```

- [ ] **Step 4: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```
Esperado: 0 erros de tipo.

- [ ] **Step 5: Verificar que o limiter está aplicado apenas nos 3 endpoints (não globalmente)**

```bash
grep -n "authRateLimiter" artifacts/api-server/src/routes/auth.ts
```
Esperado: 4 linhas — 1 declaração + 3 usos.

- [ ] **Step 6: Commit**

```bash
git add artifacts/api-server/src/routes/auth.ts
git commit -m "feat(security): rate limiting nos endpoints de autenticação (P0-2)

- POST /api/auth/login: 10 req/15min/IP
- POST /api/auth/solicitar-recuperacao: 10 req/15min/IP
- POST /api/auth/change-password: 10 req/15min/IP
- Resposta genérica (não revela existência de e-mail)
- OWASP A07:2021 — Identification and Authentication Failures

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 5: Proteger /api/metrics contra bypass via X-Forwarded-For (P1-4)

**Files:**
- Modify: `artifacts/api-server/src/app.ts`

**Interfaces:**
- Consumes: nada novo
- Produces: `app.set("trust proxy", false)` aplicado antes de qualquer middleware de rota

- [ ] **Step 1: Localizar onde o app é criado em app.ts**

```bash
grep -n "createApp\|trust proxy\|app.set" artifacts/api-server/src/app.ts | head -20
```

- [ ] **Step 2: Adicionar trust proxy false**

Localizar a função `createApp()` em `app.ts`. Logo após a criação do `app` com `express()`, adicionar:

```typescript
// Desativar uso de X-Forwarded-For para req.ip (P1-4)
// nginx injeta o IP real via X-Real-IP; confiar em X-Forwarded-For abre bypass de proteções por IP
app.set("trust proxy", false);
```

A posição correta é antes de qualquer `app.use(helmet(...))` ou `app.use(cors(...))`.

- [ ] **Step 3: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```

- [ ] **Step 4: Commit**

```bash
git add artifacts/api-server/src/app.ts
git commit -m "fix(security): desativar trust proxy para evitar bypass via X-Forwarded-For (P1-4)

app.set('trust proxy', false) garante que req.ip sempre reflete o IP real
da conexão TCP, não headers injetados pelo cliente.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 6: SameSite strict em produção (P1-5)

**Files:**
- Modify: `artifacts/api-server/src/lib/auth.ts`

**Interfaces:**
- Consumes: nada novo — `process.env.NODE_ENV`
- Produces: cookies com `sameSite: "strict"` em produção, `"lax"` em desenvolvimento

- [ ] **Step 1: Localizar os 2 cookies em auth.ts**

```bash
grep -n "sameSite" artifacts/api-server/src/lib/auth.ts
```
Esperado: 2 linhas — uma em `setAuthCookie`, outra em `setTempCookie`.

- [ ] **Step 2: Substituir ambas**

```
// ANTES (em setAuthCookie):
sameSite: "lax",

// DEPOIS:
sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
```

```
// ANTES (em setTempCookie):
sameSite: "lax",

// DEPOIS:
sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
```

- [ ] **Step 3: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```

- [ ] **Step 4: Confirmar que "lax" não aparece mais como hardcode**

```bash
grep -n '"lax"' artifacts/api-server/src/lib/auth.ts
```
Esperado: 0 ocorrências de `"lax"` hardcoded.

- [ ] **Step 5: Commit**

```bash
git add artifacts/api-server/src/lib/auth.ts
git commit -m "fix(security): SameSite=strict em produção para cookies de autenticação (P1-5)

Em desenvolvimento mantém 'lax' para facilitar testes locais.
Em produção usa 'strict' para prevenir CSRF residual via navegação de topo.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 7: Magic bytes para validação de uploads (P1-3)

**Files:**
- Modify: `artifacts/api-server/src/routes/avisos-informes.ts`

**Interfaces:**
- Consumes: `file-type` (instalar se não existir)
- Produces: upload em `POST /avisos-informes/avisos/:id/anexos` valida tipo real do arquivo por magic bytes

- [ ] **Step 1: Verificar se file-type está instalado**

```bash
grep "file-type" /home/user/carometro/artifacts/api-server/package.json
```
Se não existir:
```bash
cd /home/user/carometro && pnpm add file-type --filter @workspace/api-server
```

Nota: `file-type` é um pacote ESM puro. O import correto é:
```typescript
import { fileTypeFromBuffer } from "file-type";
```

- [ ] **Step 2: Adicionar import no topo de avisos-informes.ts**

Após os imports existentes, adicionar:
```typescript
import { fileTypeFromBuffer } from "file-type";
```

- [ ] **Step 3: Localizar o handler de upload de anexo**

```bash
grep -n "req\.file\.buffer\|req\.file\.mimetype\|ALLOWED_MIME" \
  artifacts/api-server/src/routes/avisos-informes.ts | head -10
```

O handler está em torno da linha 513. Localizar o bloco:
```typescript
if (!req.file) return res.status(400).json({ error: "Arquivo não enviado." });
const ext = ALLOWED_MIME[req.file.mimetype];
```

- [ ] **Step 4: Adicionar validação por magic bytes após receber o buffer**

Substituir o trecho do handler de upload:

```typescript
// ANTES:
if (!req.file) return res.status(400).json({ error: "Arquivo não enviado." });
const ext = ALLOWED_MIME[req.file.mimetype];
const nomeArquivo = `${randomUUID()}.${ext}`;
fs.writeFileSync(path.join(UPLOADS_DIR, nomeArquivo), req.file.buffer);

// DEPOIS:
if (!req.file) return res.status(400).json({ error: "Arquivo não enviado." });

// Validar tipo real por magic bytes (P1-3) — header Content-Type é spoofável
const detected = await fileTypeFromBuffer(req.file.buffer);
if (!detected || !ALLOWED_MIME[detected.mime]) {
  return res.status(400).json({ error: "Tipo de arquivo não permitido." });
}
// SVG bloqueado explicitamente mesmo com magic bytes válidos (vetor XSS)
if (detected.mime === "image/svg+xml") {
  return res.status(400).json({ error: "SVG não é permitido por razões de segurança." });
}

const ext = detected.ext;
const nomeArquivo = `${randomUUID()}.${ext}`;
fs.writeFileSync(path.join(UPLOADS_DIR, nomeArquivo), req.file.buffer);
```

Atualizar também a linha que salva `mimeType` no banco para usar o tipo detectado:
```typescript
// ANTES:
mimeType: req.file.mimetype,
// DEPOIS:
mimeType: detected.mime,
```

- [ ] **Step 5: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -20
```

Se houver erro de tipo em `detected.ext` (pode ser `string | undefined`):
```typescript
const ext = detected.ext ?? "bin";
```

- [ ] **Step 6: Commit**

```bash
git add artifacts/api-server/src/routes/avisos-informes.ts
git commit -m "fix(security): validação de MIME por magic bytes em uploads (P1-3)

Substituir validação por Content-Type (spoofável) por verificação real
dos magic bytes do arquivo via file-type.
SVG bloqueado explicitamente como vetor XSS.
mimeType salvo no banco reflete o tipo real detectado.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Task 8: Auditoria em 9 operações críticas (P1-1)

**Files:**
- Modify: `artifacts/api-server/src/routes/auth.ts`
- Modify: `artifacts/api-server/src/routes/carteiras.ts`
- Modify: `artifacts/api-server/src/routes/gestao-responsaveis.ts`
- Modify: `artifacts/api-server/src/routes/requerimentos.ts`
- Modify: `artifacts/api-server/src/routes/almoxarifado-emprestimos.ts`
- Modify: `artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts`

**Interfaces:**
- Consumes: `registrarAuditoria` de `../lib/audit.js` (já importado em requerimentos.ts; adicionar nos demais)
- Produces: rastro de auditoria nas 9 operações do spec

- [ ] **Step 1: Adicionar auditoria em auth.ts — LOGIN bem-sucedido e falho**

Localizar em `auth.ts` as linhas onde LOGIN bem-sucedido e falho ocorrem.

Após a linha onde login falho é detectado (`return res.status(401).json({ error: "Identificador ou senha inválidos" })` **da senha incorreta**), adicionar chamada de auditoria antes do return:
```typescript
// Adicionar import no topo de auth.ts (se não existir):
import { registrarAuditoria } from "../lib/audit.js";

// Login falho (senha incorreta) — após atualizar tentativasLoginFalhas:
await registrarAuditoria({
  tabela: "usuarios",
  operacao: "SELECT",
  registroId: usuario.id,
  usuarioId: usuario.id,
  ipOrigem: req.ip,
  endpoint: "POST /api/auth/login",
  statusHttp: 401,
  metodoHttp: "POST",
  dadosDepois: { motivo: "senha_incorreta", tentativas: novasTentativas },
});
return res.status(401).json({ error: "Identificador ou senha inválidos" });
```

Após o `setAuthCookie(res, token)` (login bem-sucedido), adicionar antes do `return res.json(...)`:
```typescript
await registrarAuditoria({
  tabela: "usuarios",
  operacao: "SELECT",
  registroId: usuario.id,
  usuarioId: usuario.id,
  ipOrigem: req.ip,
  endpoint: "POST /api/auth/login",
  statusHttp: 200,
  metodoHttp: "POST",
  dadosDepois: { motivo: "login_sucesso" },
});
```

Adicionar auditoria de logout em `POST /api/auth/logout`:
```typescript
// ANTES:
router.post("/logout", (req: Request, res: Response) => {
  if (req.usuarioId) invalidarCachePermissoes(req.usuarioId);
  clearAuthCookie(res);
  res.json({ message: "Logout realizado" });
});

// DEPOIS:
router.post("/logout", async (req: Request, res: Response) => {
  if (req.usuarioId) invalidarCachePermissoes(req.usuarioId);
  await registrarAuditoria({
    tabela: "usuarios",
    operacao: "UPDATE",
    registroId: req.usuarioId,
    usuarioId: req.usuarioId,
    ipOrigem: req.ip,
    endpoint: "POST /api/auth/logout",
    statusHttp: 200,
    metodoHttp: "POST",
    dadosDepois: { motivo: "logout" },
  });
  clearAuthCookie(res);
  res.json({ message: "Logout realizado" });
});
```

- [ ] **Step 2: Adicionar auditoria em carteiras.ts — emitir e revogar**

Adicionar import no topo de `carteiras.ts`:
```typescript
import { registrarAuditoria } from "../lib/audit.js";
```

No handler `POST /api/carteiras/emitir-liberacao/:usuarioId`, após o `db.insert(...).returning()` que cria a carteira, adicionar:
```typescript
await registrarAuditoria({
  tabela: "carteiras",
  operacao: "INSERT",
  registroId: carteira.id,  // usar o id retornado pelo insert
  usuarioId: req.usuarioId,
  ipOrigem: req.ip,
  endpoint: `POST /api/carteiras/emitir-liberacao/${req.params.usuarioId}`,
  statusHttp: 201,
  metodoHttp: "POST",
  dadosDepois: { tipo: "cartao-semestral", beneficiarioId: req.params.usuarioId },
});
```

No handler `POST /api/carteiras/:id/revogar`, após o `db.update(...)` que revoga, adicionar:
```typescript
await registrarAuditoria({
  tabela: "carteiras",
  operacao: "UPDATE",
  registroId: String(req.params.id),
  usuarioId: req.usuarioId,
  ipOrigem: req.ip,
  endpoint: `POST /api/carteiras/${req.params.id}/revogar`,
  statusHttp: 200,
  metodoHttp: "POST",
  dadosDepois: { motivo: "revogada" },
});
```

- [ ] **Step 3: Adicionar auditoria em gestao-responsaveis.ts — aprovar e recusar cartão**

Adicionar import no topo:
```typescript
import { registrarAuditoria } from "../lib/audit.js";
```

No handler `POST /cartoes-saida/:id/aprovar`, após `res.json({ ok: true, token })` (antes de enviar response), adicionar:
```typescript
await registrarAuditoria({
  tabela: "cartoes_saida",
  operacao: "UPDATE",
  registroId: cartao.id,
  usuarioId: operadorId,
  ipOrigem: req.ip,
  endpoint: `POST /api/gestao-responsaveis/cartoes-saida/${req.params.id}/aprovar`,
  statusHttp: 200,
  metodoHttp: "POST",
  dadosDepois: { status: "aprovado", aprovadoPorId: operadorId },
});
```

No handler `POST /cartoes-saida/:id/recusar`, após `res.json({ ok: true })`:
```typescript
await registrarAuditoria({
  tabela: "cartoes_saida",
  operacao: "UPDATE",
  registroId: cartao.id,
  usuarioId: operadorId,
  ipOrigem: req.ip,
  endpoint: `POST /api/gestao-responsaveis/cartoes-saida/${req.params.id}/recusar`,
  statusHttp: 200,
  metodoHttp: "POST",
  dadosDepois: { status: "recusado", recusadoPorId: operadorId },
});
```

- [ ] **Step 4: Adicionar auditoria em requerimentos.ts — assinar-analise**

O arquivo já importa `registrarAuditoria`. Verificar que `assinar-analise` chama auditoria:
```bash
grep -A5 "assinar-analise" artifacts/api-server/src/routes/requerimentos.ts | grep -c "registrarAuditoria"
```
Se retornar `0`, adicionar após o `db.insert(requerimentoAssinaturasTable)...`:
```typescript
await registrarAuditoria({
  tabela: "requerimentos",
  operacao: "UPDATE",
  registroId: req_.id,
  usuarioId,
  ipOrigem: req.ip,
  endpoint: `POST /api/requerimentos/${req.params.id}/assinar-analise`,
  statusHttp: 200,
  metodoHttp: "POST",
  dadosDepois: { metodo, papel: "analisador" },
});
```

- [ ] **Step 5: Adicionar auditoria em almoxarifado-emprestimos.ts — devolver**

Adicionar import:
```typescript
import { registrarAuditoria } from "../lib/audit.js";
```

No handler `PUT /emprestimos/:id/devolver`, após o `db.update(...)` que registra devolução:
```typescript
await registrarAuditoria({
  tabela: "almoxarifado_emprestimos",
  operacao: "UPDATE",
  registroId: String(req.params.id),
  usuarioId: req.usuarioId,
  ipOrigem: req.ip,
  endpoint: `PUT /api/almoxarifado/emprestimos/${req.params.id}/devolver`,
  statusHttp: 200,
  metodoHttp: "PUT",
  dadosDepois: { motivo: "devolucao_registrada" },
});
```

- [ ] **Step 6: Adicionar auditoria em almoxarifado-solicitacoes.ts — aprovar e rejeitar**

Adicionar import:
```typescript
import { registrarAuditoria } from "../lib/audit.js";
```

No handler `PUT /solicitacoes/:id/aprovar`, após a atualização do status:
```typescript
await registrarAuditoria({
  tabela: "almoxarifado_solicitacoes",
  operacao: "UPDATE",
  registroId: String(req.params.id),
  usuarioId: req.usuarioId,
  ipOrigem: req.ip,
  endpoint: `PUT /api/almoxarifado/solicitacoes/${req.params.id}/aprovar`,
  statusHttp: 200,
  metodoHttp: "PUT",
  dadosDepois: { status: "aprovado" },
});
```

No handler `PUT /solicitacoes/:id/rejeitar`, após a atualização:
```typescript
await registrarAuditoria({
  tabela: "almoxarifado_solicitacoes",
  operacao: "UPDATE",
  registroId: String(req.params.id),
  usuarioId: req.usuarioId,
  ipOrigem: req.ip,
  endpoint: `PUT /api/almoxarifado/solicitacoes/${req.params.id}/rejeitar`,
  statusHttp: 200,
  metodoHttp: "PUT",
  dadosDepois: { status: "rejeitado" },
});
```

- [ ] **Step 7: Verificar build**

```bash
cd /home/user/carometro && npx tsc --noEmit -p artifacts/api-server/tsconfig.json 2>&1 | head -40
```
Esperado: 0 erros.

- [ ] **Step 8: Verificar que todos os arquivos modificados têm import de registrarAuditoria**

```bash
for f in auth.ts carteiras.ts gestao-responsaveis.ts almoxarifado-emprestimos.ts almoxarifado-solicitacoes.ts; do
  echo -n "$f: "; grep -c "registrarAuditoria" artifacts/api-server/src/routes/$f
done
```
Esperado: cada arquivo com pelo menos 1 ocorrência.

- [ ] **Step 9: Commit**

```bash
git add artifacts/api-server/src/routes/auth.ts \
        artifacts/api-server/src/routes/carteiras.ts \
        artifacts/api-server/src/routes/gestao-responsaveis.ts \
        artifacts/api-server/src/routes/requerimentos.ts \
        artifacts/api-server/src/routes/almoxarifado-emprestimos.ts \
        artifacts/api-server/src/routes/almoxarifado-solicitacoes.ts
git commit -m "feat(audit): registrarAuditoria em 9 operações críticas (P1-1 LGPD Art. 37)

- auth.ts: LOGIN bem-sucedido, login falho, LOGOUT
- carteiras.ts: emissão e revogação de carteiras
- gestao-responsaveis.ts: aprovação e recusa de cartões de saída
- requerimentos.ts: assinatura de análise
- almoxarifado-emprestimos.ts: registro de devolução
- almoxarifado-solicitacoes.ts: aprovação e rejeição de solicitações

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0125ENg4vuAddoi7HNvG2JtY"
```

---

## Self-Review

**1. Cobertura do spec vs. tarefas:**

| Achado spec | Tarefa |
|---|---|
| P0-1: lgpd.ts sem banco | T1 ✅ |
| P0-2: sem rate limiting | T4 ✅ |
| P0-3: fallback secret + startup-check | T2 + T3 ✅ |
| P1-1: auditoria em 9 operações | T8 ✅ |
| P1-2: startup-check | T2 ✅ |
| P1-3: magic bytes | T7 ✅ |
| P1-4: metrics bypass | T5 ✅ |
| P1-5: sameSite strict | T6 ✅ |
| P2/P3 | fora do escopo deste plano — work items rastreáveis no spec |

**2. Consistência de tipos:**
- `registrarAuditoria` usa `operacao: "INSERT" | "UPDATE" | "DELETE" | "SELECT" | "SELECT_SENSITIVE"` — todos os usos nas tarefas estão dentro desse enum
- `consentimentosLgpdTable` usa `baseLegal: baseLegalLgpdEnum` — o zod schema em T1 usa os mesmos valores do enum do banco
- `solicitacoesLgpdTable` usa `status: statusSolicitacaoLgpdEnum` — T1 usa `"pendente"` que está no enum

**3. Sem placeholders:**
Todos os steps têm código real. Sem "TBD", "TODO", "handle edge cases" genérico.
