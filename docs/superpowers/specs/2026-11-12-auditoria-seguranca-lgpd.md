# Auditoria de Segurança + LGPD — PoC Oracle Cloud

**Data:** 2026-11-12  
**Sistema:** Seshat — plataforma SaaS multi-tenant para gestão escolar  
**Stack:** Express + Drizzle ORM + PostgreSQL + React + nginx + Docker  
**Hospedagem alvo:** Oracle Cloud Infrastructure (OCI)  
**Objetivo:** Preparar o sistema para prova de conceito com postura de segurança auditável e conformidade LGPD demonstrável

---

## Escopo e Metodologia

### Superfície Auditada
- 49 rotas da API (`artifacts/api-server/src/routes/`)
- Middleware de segurança (`app.ts`, `auth.ts`, `lib/`)
- Schema do banco (`lib/db/src/schema/`)
- Configuração de deploy (`docker-compose.prod.yml`, nginx)
- Conformidade LGPD: Arts. 7, 15, 18, 37, 46, 50 e 11 (dados sensíveis)

### Fora de Escopo desta Fase
- Biometria facial (`POST /api/biometria/*`) — módulo desativado na PoC
- Testes de penetração ativos (fuzzing, scanner externo)
- Revisão de código interno do n8n / Grafana / Prometheus

### Escala de Prioridade

| Nível | Critério | Ação |
|---|---|---|
| **P0 Crítico** | Exploração trivial ou violação direta de LGPD | Corrigir nesta sessão |
| **P1 Importante** | Risco real com exploração moderada | Corrigir nesta sessão |
| **P2 Médio** | Hardening e melhores práticas | Work item rastreável |
| **P3 Informativo** | Polimento e recomendações Oracle Cloud | Recomendação documentada |

---

## P0 — Achados Críticos (implementar imediatamente)

### P0-1 — `lgpd.ts`: Endpoints de LGPD sem implementação real

**Arquivos:** `artifacts/api-server/src/routes/lgpd.ts`  
**Artigos LGPD violados:** Art. 18 (direitos do titular), Art. 37 (registro de operações)

**Problema:**  
Todos os 4 endpoints de consentimento e solicitações de direitos têm o corpo real comentado como `TODO`. Os endpoints aceitam requisições, respondem com sucesso aparente, mas não gravam nem leem nada do banco de dados. Um usuário que registra ou revoga consentimento recebe uma resposta de sucesso falsa.

**Endpoints afetados:**
- `POST /api/lgpd/consentimentos` — registrar consentimento
- `GET /api/lgpd/consentimentos` — listar consentimentos do titular
- `POST /api/lgpd/solicitacoes-lgpd` — solicitar direitos (exclusão, portabilidade, correção)
- `GET /api/lgpd/solicitacoes-lgpd` — listar solicitações do titular

**Remediação:**
1. Conectar os 4 endpoints ao banco (tabelas `consentimentos_lgpd` e `solicitacoes_lgpd` já existem no schema)
2. Remover todos os blocos `// TODO` e substituir por implementação real com Drizzle ORM
3. Para o endpoint `POST /consentimentos`: verificar consentimento anterior para mesma finalidade, marcar como revogado antes de inserir o novo (histórico de auditoria)
4. Os textos apresentados ao usuário devem seguir o padrão definido abaixo

**Textos LGPD para o usuário (linguagem leiga, auditável):**

```
Finalidade: uso_foto_carometro
Título: "Exibição da sua foto no carômetro escolar"
Texto: "Sua foto será exibida para professores e coordenadores desta escola
        com o objetivo de facilitar a identificação dos estudantes.
        Você pode revogar esse consentimento a qualquer momento.
        Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD)."

Finalidade: registro_ocorrencias
Título: "Registro de ocorrências e comunicação aos responsáveis"
Texto: "Dados sobre sua conduta escolar (ocorrências, advertências) serão
        registrados e comunicados ao(s) seu(s) responsável(is) legal(is).
        Base legal: obrigação legal (Art. 7º, II) e legítimo interesse da
        instituição de ensino (Art. 10)."

Finalidade: contato_emails
Título: "Envio de comunicados por e-mail"
Texto: "Seu endereço de e-mail será usado para enviar avisos, notas e
        comunicados da escola. Você pode solicitar a exclusão desse dado
        a qualquer momento pelo menu 'Privacidade > Meus Dados'.
        Base legal: consentimento (Art. 7º, I da Lei 13.709/2018 — LGPD)."
```

---

### P0-2 — Sem rate limiting no endpoint de login

**Arquivos:** `artifacts/api-server/src/routes/auth.ts`, `artifacts/api-server/src/app.ts`  
**Referência:** OWASP A07:2021 — Identification and Authentication Failures

**Problema:**  
`POST /api/auth/login` não possui rate limiting por IP. O bloqueio de conta (`tentativasLoginFalhas`) existe, mas opera por usuário conhecido — um atacante pode:
- Enumerar e-mails válidos via timing difference (tentativas ilimitadas)
- Testar senhas em diferentes contas sem ser bloqueado por IP

**Endpoints a proteger:**
- `POST /api/auth/login`
- `POST /api/auth/resetar-senha` (solicitação de reset)
- `POST /api/auth/change-password`

**Remediação:**
1. Instalar `express-rate-limit` (já listado em dependências candidatas)
2. Configurar limiter: 10 requisições / 15 minutos por IP
3. Resposta de erro deve ser genérica: `"Muitas tentativas. Tente novamente em 15 minutos."` — não revelar se o e-mail existe
4. Aplicar o limiter especificamente nesses 3 endpoints, não globalmente

---

### P0-3 — Fallback de secret público em produção

**Arquivos:**
- `artifacts/api-server/src/lib/crypto.ts` (linhas 16, 123)
- `artifacts/api-server/src/routes/seshat.ts` (linha 67)
- `artifacts/api-server/src/routes/import.ts` (linha 39)
- `artifacts/api-server/src/scripts/seed-admin.ts` (linha 29)

**Problema:**  
Quando `SESSION_SECRET` ou `ENCRYPTION_KEY` não está configurada, o sistema usa silenciosamente `"default-dev-secret-change-in-production"`. Como o código-fonte é público no GitHub, qualquer pessoa pode:
- Forjar tokens JWT válidos
- Descriptografar dados de e-mail e fotos de qualquer instância mal configurada

**Remediação:**
1. Substituir todos os `?? "default-dev-secret..."` por `?? (() => { throw new Error("SESSION_SECRET não configurada. Defina no .env antes de iniciar o servidor.") })()`
2. Criar `artifacts/api-server/src/lib/startup-check.ts` com validação de todas as variáveis obrigatórias, executado antes do `app.listen()`
3. Variáveis obrigatórias a validar: `SESSION_SECRET` (≥64 chars), `ENCRYPTION_KEY` (≥32 chars), `DATABASE_URL`, `NODE_ENV`

---

## P1 — Achados Importantes (implementar nesta sessão)

### P1-1 — Auditoria ausente em operações sensíveis

**Arquivos:** `auth.ts`, `carteiras.ts`, `avisos-informes.ts`, `portal-coordenador.ts`, `portal-secretaria.ts`, almoxarifado (`*`)  
**Artigos LGPD violados:** Art. 37 (registro de operações de tratamento)

**Problema:**  
31 das 49 rotas não chamam `registrarAuditoria` em operações de escrita. Operações críticas sem rastro:
- Login e logout bem-sucedidos
- Emissão e revogação de carteiras de estudante
- Aprovação/recusa de cartões de saída
- Aprovação/rejeição de requerimentos
- Mutações do almoxarifado (empréstimos, estoque)

**Remediação — operações prioritárias:**

| Rota | Operação | Tabela de auditoria |
|---|---|---|
| `POST /api/auth/login` | LOGIN bem-sucedido e falho | `usuarios` |
| `POST /api/auth/logout` | LOGOUT | `usuarios` |
| `POST /api/carteiras/emitir-liberacao/:id` | INSERT carteira | `carteiras` |
| `POST /api/carteiras/:id/revogar` | UPDATE revogação | `carteiras` |
| `POST /api/gestao-responsaveis/cartoes-saida/:id/aprovar` | UPDATE aprovação | `cartoes_saida` |
| `PUT /api/requerimentos/:id/analisar` | UPDATE análise | `requerimentos` |
| `PUT /api/requerimentos/:id/assinar-analise` | UPDATE assinatura | `requerimentos` |
| `POST /api/almoxarifado/emprestimos` | INSERT empréstimo | `almoxarifado_emprestimos` |
| `PUT /api/almoxarifado/emprestimos/:id/devolver` | UPDATE devolução | `almoxarifado_emprestimos` |

---

### P1-2 — Validação de startup ausente

**Arquivos:** `artifacts/api-server/src/lib/startup-check.ts` (a criar), `artifacts/api-server/src/index.ts`

**Problema:**  
Complementar ao P0-3: mesmo com o fallback removido, o servidor pode falhar de forma obscura se a variável existir mas estiver vazia ou inválida.

**Remediação:**
```typescript
// startup-check.ts
export function checkEnvironment() {
  const required = [
    { key: "SESSION_SECRET",  minLength: 64 },
    { key: "ENCRYPTION_KEY",  minLength: 32 },
    { key: "DATABASE_URL",    minLength: 10 },
  ];
  for (const { key, minLength } of required) {
    const val = process.env[key];
    if (!val || val.length < minLength) {
      throw new Error(`[startup] ${key} ausente ou muito curto (mínimo ${minLength} chars). Defina no .env.`);
    }
  }
}
```
Chamar `checkEnvironment()` em `index.ts` antes de `app.listen()`.

---

### P1-3 — Upload: validação de MIME por header (spoofável)

**Arquivos:** `artifacts/api-server/src/routes/avisos-informes.ts`

**Problema:**  
O filtro de upload valida `file.mimetype` que é o `Content-Type` declarado pelo cliente — um atacante pode enviar um arquivo executável ou XML malicioso declarando `image/jpeg`. Isso abre vetores de upload de malware e XSS via SVG.

**Remediação:**
1. Instalar `file-type` (`pnpm add file-type -w`)
2. Após receber o buffer, verificar magic bytes reais:
   ```typescript
   import { fileTypeFromBuffer } from "file-type";
   const detected = await fileTypeFromBuffer(req.file.buffer);
   if (!detected || !ALLOWED_MIME[detected.mime]) {
     return res.status(400).json({ error: "Tipo de arquivo não permitido." });
   }
   ```
3. Bloquear SVG explicitamente (mesmo com magic bytes válidos — vetor XSS)

---

### P1-4 — `/api/metrics` bypassável via `X-Forwarded-For`

**Arquivos:** `artifacts/api-server/src/index.ts`, configuração nginx

**Problema:**  
A proteção atual checa `req.ip`, mas se um proxy repassar `X-Forwarded-For: 10.0.0.1`, o Express pode usar esse valor como `req.ip`. Expõe métricas internas (contagens de requisições, rotas, status codes) que auxiliam reconhecimento de alvos.

**Remediação:**
1. Adicionar em `app.ts`: `app.set("trust proxy", false)` — desativa uso de `X-Forwarded-For` para `req.ip`
2. No nginx, adicionar bloco de negação direta:
   ```nginx
   location /api/metrics {
     deny all;
   }
   ```
   O Express continua como segunda camada de defesa.

---

### P1-5 — `SameSite: "lax"` permite CSRF residual

**Arquivos:** `artifacts/api-server/src/lib/auth.ts`

**Problema:**  
Com `SameSite: "lax"`, o cookie JWT é enviado em navegações de topo originadas de outros domínios (links, redirects). Para uma aplicação escolar sem SSO externo, `"strict"` é o valor correto e não causa perda de UX — o usuário já está logado quando usa o sistema.

**Remediação:**
```typescript
// auth.ts — setAuthCookie e setTempCookie
sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
```
Em desenvolvimento, `"lax"` facilita testes locais com ferramentas que não respeitam `"strict"`.

---

## P2 — Work Items (implementar antes de produção real)

| ID | Achado | Artigo/Referência | Ação |
|---|---|---|---|
| P2-1 | `auditoria_logs` cresce indefinidamente — sem política de purge | LGPD Art. 15 (término do tratamento) | Criar job de limpeza: registros > 2 anos → arquivar ou deletar |
| P2-2 | Token de recuperação de senha não é invalidado após primeiro uso | ISO 27001 A.8.5 | Marcar `recuperacao_token_hash = NULL` após uso |
| P2-3 | `express.json({ limit: "10mb" })` aplicado globalmente | Mitigação DoS | Manter 10mb apenas nas rotas de foto; demais rotas: 100kb |
| P2-4 | Biometria facial sem política de minimização e prazo de exclusão | LGPD Art. 11 (dados sensíveis) | Fora do escopo da PoC — documentar antes de ativar |
| P2-5 | Pino pode serializar `req.body` em logs de erro (vazar senhas) | LGPD Art. 46 | Adicionar redact: `["req.body.senha", "req.body.senhaAtual"]` no pinoHttp |
| P2-6 | CORS aceita qualquer string em `FRONTEND_URL` sem validação | Hardening | Validar formato de URL no startup-check |

---

## P3 — Recomendações Oracle Cloud

### Arquitetura de Rede (OCI VCN)

```
Internet (443/TCP) → OCI Load Balancer → VM Compute
                                          └── nginx:443
                                               ├── → api-server:8080 (rede Docker interna)
                                               ├── → grafana:3000   (rede Docker interna)
                                               └── → static files

Portas expostas externamente: 443 apenas
SSH (22): restrito ao IP do administrador via Security List
PostgreSQL (5432): sem exposição externa
Prometheus (9090): sem exposição externa
```

### OCI Vault (Secrets Management)

Para produção, substituir `.env` por referências ao OCI Vault:

| Secret | Rotação | Observação |
|---|---|---|
| `SESSION_SECRET` | Semestral | Invalida todos os JWTs ativos |
| `ENCRYPTION_KEY` | Nunca (após dados em produção) | Rotacionar quebraria descriptografia de dados existentes |
| `POSTGRES_PASSWORD` | Anual | Atualizar `DATABASE_URL` junto |
| Credenciais SMTP | Conforme política do provedor | |

Para a PoC: `.env` em VM privada é aceitável, mas documentar migração para Vault como pré-requisito de produção.

### TLS / Certificados

- PoC com domínio real: **Let's Encrypt via Certbot** com renovação automática (`certbot renew` em crontab)
- PoC com IP direto: certificado autoassinado aceitável, documentar como temporário
- Configuração nginx: TLS 1.2+ apenas, desativar TLS 1.0/1.1, cipher suites modernos (ECDHE + AES-GCM)

### Módulos Desativados na PoC

As rotas abaixo devem ser **bloqueadas no nginx** (não apenas não usadas) para reduzir superfície de ataque:

```nginx
# nginx.conf — PoC
location /api/biometria/ { return 503 "Módulo não disponível nesta fase."; }
location /api/ia/        { return 503 "Módulo não disponível nesta fase."; }
location /api/metrics    { deny all; }
```

### Content-Security-Policy no Frontend

Helmet cobre a API, mas os assets estáticos servidos pelo nginx não têm CSP. Adicionar no bloco nginx do frontend:

```nginx
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self';" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
```

---

## Resumo de Implementação

### Fase 1 — P0 (esta sessão)
- [ ] `lgpd.ts`: implementar 4 endpoints com banco real + textos LGPD em linguagem leiga
- [ ] `auth.ts` / `app.ts`: rate limiting no login (express-rate-limit)
- [ ] `crypto.ts`, `seshat.ts`, `import.ts`, `seed-admin.ts`: remover fallback de secret público → throw

### Fase 2 — P1 (esta sessão, após P0)
- [ ] `startup-check.ts`: validação de variáveis obrigatórias no boot
- [ ] Auditoria em 9 operações críticas identificadas
- [ ] `avisos-informes.ts`: magic bytes para validação de upload
- [ ] `index.ts` + nginx: fixar exposição de `/api/metrics`
- [ ] `auth.ts`: `sameSite: "strict"` em produção

### Fase 3 — P2 (antes de produção)
- [ ] Job de purge de `auditoria_logs` (> 2 anos)
- [ ] Invalidar token de recuperação de senha após uso
- [ ] Ajustar limite de body por rota
- [ ] Redact de senhas nos logs Pino
- [ ] Validação de FRONTEND_URL no startup

### Fase 4 — P3 (Oracle Cloud, pré-produção)
- [ ] Configurar OCI Vault para secrets
- [ ] Security List: apenas porta 443 externa
- [ ] TLS 1.2+ com cipher suites modernos
- [ ] CSP no nginx para assets estáticos
- [ ] Desativar rotas inativas no nginx

---

## Mapeamento LGPD — Artigos vs. Achados

| Artigo LGPD | Tema | Achados relacionados |
|---|---|---|
| Art. 7º | Bases legais do tratamento | P0-1 (textos de consentimento) |
| Art. 11 | Dados sensíveis (biometria) | P2-4 |
| Art. 15 | Término do tratamento | P2-1 (retenção de logs) |
| Art. 18 | Direitos do titular | P0-1 (endpoints não implementados) |
| Art. 37 | Registro de operações | P0-1, P1-1 |
| Art. 46 | Segurança e sigilo | P0-2, P0-3, P1-3, P1-4, P2-5 |
| Art. 50 | Boas práticas e governança | P1-2, P1-5, P2-6, P3 (OCI Vault) |
