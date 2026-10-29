# Skill: Módulo de Requerimento Geral

## Visão Geral

Permite ao estudante adulto (≥18 anos) ou ao Pai/Responsável solicitar serviços da Secretaria Escolar via formulário eletrônico com assinatura digital, fiel ao modelo físico institucional (Santa Maria – DF).

## Regras de Negócio

| Perfil | Acesso | Condição |
|---|---|---|
| `estudante` | ✅ | Obrigatório: ≥ 18 anos (`estudantes.dataNascimento`) |
| `pai_responsavel` | ✅ | Sem restrição — seleciona qual filho |
| `estudante` menor | ❌ | Bloqueado |
| Outros | ❌ | Sem acesso |

- Pai/Responsável seleciona filho via `responsaveis_estudantes`
- Sem limite de requerimentos por estudante
- Status: `pendente → em_analise → deferido | indeferido`
  - `em_analise` é aceito pela API (`PUT /analisar`) mas **não exposto na UI atual** — a tela de análise só tem botões para deferir/indeferir
- Análise exclusiva: roles configuradas por tipo via `requerimento_tipo_analisadores` (dinâmico — não hardcoded)
- Indeferido: parecer obrigatório (máx 1000 palavras)

## Isolamento Multi-Tenant (escola)

**CRÍTICO:** Todos os endpoints de listagem e escrita filtram por `estudantes.escola_id = req.escolaId` (extraído do JWT pelo middleware `requireAuth`). Um coordenador da Escola A jamais pode ver ou modificar requerimentos de estudantes de outra escola.

Endpoints protegidos:

| Endpoint | Filtro |
|---|---|
| `GET /api/requerimentos` (branch `isAnalisador`) | `eq(estudantesTable.escolaId, req.escolaId)` no WHERE |
| `GET /api/requerimentos/:id` | JOIN `estudantes` + `eq(escolaId)` no WHERE → 404 para outro tenant |
| `PUT /api/requerimentos/:id/analisar` | JOIN `estudantes` + `eq(escolaId)` no WHERE |
| `POST /api/requerimentos/:id/assinar-analise` | JOIN `estudantes` + `eq(escolaId)` no WHERE |
| `POST /api/requerimentos/:id/reprocessar-deferimento` | JOIN `estudantes` + `eq(escolaId)` no WHERE |

Endpoints que **não precisam** do filtro de escola (já isolados pelo vínculo do usuário):

| Endpoint | Motivo |
|---|---|
| `POST /api/requerimentos` (criação) | Estudante validado via `usuarioId` do JWT ou vínculo responsável |
| `POST /api/requerimentos/:id/assinar` | Validado por `isProprietario` ou `isResponsavel` com vínculo direto |

## Tabelas (4NF — 3NF garantida)

```
requerimento_tipos             → tipos de formulário
requerimento_assuntos          → assuntos por tipo (requer_motivos, requer_data_hora, slug)
requerimentos                  → cada pedido (+ data_solicitacao, hora_solicitacao)
requerimento_assinaturas       → assinaturas (UNIQUE requerimento_id, usuario_id, papel)
requerimento_tipo_analisadores → roles autorizadas a analisar cada tipo (tipo_id, role_nome) PK composta
```

## Assuntos (seed — modelo físico)

| # | Assunto | Slug | Requer Motivos | Requer Data/Hora | Efeito ao Deferir |
|---|---|---|---|---|---|
| 1 | Cancelamento de Matrícula | — | Não | Não | — |
| 2 | Trancamento de Curso | — | Não | Não | — |
| 3 | Troca de Curso | — | Sim | Não | — |
| 4 | Aproveitamento de Estudos | — | Sim | Não | — |
| 5 | Pedido de Saída Antecipada (Semestral) | `saida-semestral` | Sim | **Sim (hora apenas — sem data)** | Gera Cartão de Saída Semestral (horário armazenado em `carteiras.horario_saida`) |
| 6 | Pedido de Saída Antecipada (Eventual) | `saida-eventual` | Sim | **Sim** | Gera Cartão de Saída Diário |
| 7 | Outros | — | Sim | Não | — |

## Data e Hora nos Requerimentos

- `requerimento_assuntos.requer_data_hora = true` → formulário exige data e/ou hora
- `requerimentos.data_solicitacao` (date) — data desejada (null para saida-semestral)
- `requerimentos.hora_solicitacao` (time) — horário obrigatório sempre que requer_data_hora = true

### Diferenciação por slug

| Slug | Campos exigidos | Lógica |
|---|---|---|
| `saida-semestral` | **Apenas hora** (obrigatório) | Sem data — o cartão é válido todo dia do semestre no horário informado (±5 min) |
| `saida-eventual` | Data (obrigatório) + Hora (obrigatório se data preenchida) | Cartão válido apenas na data/hora especificada |

**Frontend:** `assunto.slug === 'saida-semestral'` → exibe somente campo `type="time"` (não desabilitado), mensagem "válido diariamente às HH:MM (±5 min)".
**Backend:** para `saida-semestral`, valida apenas `horaSolicitacao`; para outros, valida `dataSolicitacao` + `horaSolicitacao`.

## Efeitos do Deferimento

```typescript
// Função processarDeferimento() em requerimentos.ts
// Chamada automaticamente após status = 'deferido'

slug === 'saida-semestral':
  → INSERT carteiras (tipo='cartao-semestral', ano/semestre da matrícula ativa)
  → Idempotente: não duplica se já existir ativa no período

slug === 'saida-eventual':
  → INSERT cartoes_saida (status='aprovado', dataSaida, horarioSaida do requerimento)
  → Válido ±5 min do horário (regra já existente no portal do estudante)
  → Cancelamento automático: detectado pelo frontend (refetchInterval: 30s)
```

> **CRÍTICO:** A função `processarDeferimento` é envolvida em try/catch — erro na geração do cartão NÃO falha a análise. Cartão pode ser emitido manualmente via `/api/carteiras/emitir-liberacao/:usuarioId`.

## API Endpoints

| Método | Endpoint | Verificação de Acesso |
|---|---|---|
| GET | `/api/requerimentos/tipos` | autenticado |
| GET | `/api/requerimentos/elegibilidade` | autenticado + `buscarRoles` |
| GET | `/api/requerimentos` | autenticado + `buscarRoles` (analisador vê tudo; requerente vê só os seus) |
| POST | `/api/requerimentos` | autenticado + `buscarRoles` (`estudante` ≥18 ou `pai_responsavel`) |
| GET | `/api/requerimentos/:id` | autenticado + `buscarRoles` |
| POST | `/api/requerimentos/:id/assinar` | autenticado + `buscarRoles` |
| PUT | `/api/requerimentos/:id/analisar` | autenticado + `buscarRoles` (roles do tipo via `buscarRolesAnalisadoras`) |
| POST | `/api/requerimentos/:id/assinar-analise` | autenticado + `buscarRoles` (roles do tipo via `buscarRolesAnalisadoras`) |

> **IMPORTANTE:** Os endpoints de fluxo do requerimento (acima) usam `requireAuth` + `buscarRoles` (cache 60s), **nunca `requirePermissao`**.
> `requirePermissao` depende de seed na tabela `roles_permissoes` que pode não existir.
> `buscarRoles` consulta `usuarios_roles JOIN roles` — independente de seed de permissões.

### Endpoints ADMIN (gerenciamento de tipos e assuntos)

Estes endpoints usam `requirePermissao("roles:manage")` — destinados à administração do sistema, não ao fluxo do requerente.

| Método | Endpoint | Acesso |
|---|---|---|
| GET | `/api/requerimentos/admin/tipos` | `roles:manage` — inclui `analisadores: string[]` por tipo |
| POST | `/api/requerimentos/admin/tipos` | `roles:manage` |
| PUT | `/api/requerimentos/admin/tipos/:id` | `roles:manage` |
| GET | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` → `{ roles: string[] }` |
| PUT | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` — body `{ roles: string[] }`, atomic replace |
| POST | `/api/requerimentos/admin/assuntos` | `roles:manage` |
| PUT | `/api/requerimentos/admin/assuntos/:id` | `roles:manage` |
| DELETE | `/api/requerimentos/admin/assuntos/:id` | `roles:manage` |

## Numeração

```
REQ-AAAA-NNNN  ex: REQ-2026-0001
```
Gerada via `COUNT(*) WHERE EXTRACT(year FROM criado_em) = anoAtual` + lpad.

## Assinatura Digital

### Token
```typescript
SHA256(`${requerimentoId}:${usuarioId}:${Date.now()}:${senha}`)
```
Armazenado em `requerimento_assinaturas.token_hash` (SHA-256, 64 chars).

### Papéis
| Papel | Quem | Quando |
|---|---|---|
| `requerente` | Estudante adulto ou Pai/Responsável | Após criar |
| `analisador` | Secretaria ou Supervisor | Após deferir/indeferir |

### Métodos
| Método | Status |
|---|---|
| `senha` | ✅ Ativo — `bcrypt.compare` + SHA-256 |
| `gov_br` | 🔜 Placeholder |
| `certificado_digital` | 🔜 Placeholder |

## Contagem de Palavras

```typescript
function contarPalavras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}
// Validação no backend E contador em tempo real na UI
// Limite: 1000 palavras (exposicao_motivos e parecer)
```

## Elegibilidade — `/api/requerimentos/elegibilidade`

```typescript
// Estudante: verifica dataNascimento em estudantes (calcularIdade)
// Pai/Responsável: lista filhos via responsaveis_estudantes JOIN estudantes
// Retorna: { elegivel: boolean, motivo?: string, estudantes?: [] }
```

> **ATENÇÃO:** roles NÃO estão no JWT (`req.user?.roles` não existe).
> Usar `buscarRoles` exportada de `lib/permissions.ts` — tem cache de 60s:
> ```typescript
> import { requirePermissao, buscarRoles } from "../lib/permissions.js";
> const roles = await buscarRoles(req.usuarioId!);
> ```

## Cache de roles e permissões

`artifacts/api-server/src/lib/permissions.ts` mantém dois caches em memória com TTL de 60s:
- `permCache` — `Map<usuarioId, string[]>` de `"recurso:acao"`
- `roleCache` — `Map<usuarioId, string[]>` de nomes de role

Ambos são invalidados juntos por `invalidarCachePermissoes(usuarioId)` (chamada no logout e troca de role).

## UI — tratamento de elegibilidade

`/elegibilidade` retorna HTTP 403 com body `{ elegivel: false, motivo: "..." }` quando inelegível — isso é resposta legítima, não erro. A UI trata explicitamente:

```typescript
queryFn: async () => {
  const r = await fetch(url, { credentials: "include" });
  const body = await r.json().catch(() => ({}));
  if (r.status === 403) return body; // inelegível = dado válido
  if (!r.ok) throw body;             // outros erros = exceção
  return body;
},
```

```typescript
function calcularIdade(dataNasc: Date | null): number {
  if (!dataNasc) return 99; // assume adulto se sem data
  const hoje = new Date();
  let idade = hoje.getFullYear() - dataNasc.getFullYear();
  const m = hoje.getMonth() - dataNasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < dataNasc.getDate())) idade--;
  return idade;
}
```

## Enturmação por Requerimento — matriculaId

`requerimentos.matricula_id` (FK → `matriculas`) registra a enturmação específica escolhida ao criar o requerimento.

- `/elegibilidade` retorna `matriculas: MatriculaInfo[]` por estudante (cada matrícula tem `id`, `cursoNome`, `turmaSigla`, `turnoNome`)
- `buscarMatriculasAtivas()` retorna `Map<usuarioId, MatriculaInfo[]>` — lista por matrícula (não agregada)
- `POST /`: recebe `matriculaId` opcional; salva em `requerimentos.matricula_id`
- `GET /:id`: faz LEFT JOIN via `matriculaId → matriculas → turmas_mat → cursos_mat → turnosMat` (Drizzle `alias()`) para retornar `cursoNome`, `turmaSigla`, `turnoNome`
- `processarDeferimento`: prefere `matriculaId` do requerimento; fallback para qualquer matrícula ativa

```typescript
interface MatriculaInfo { id: string; cursoNome: string | null; turmaSigla: string | null; turnoNome: string | null }
async function buscarMatriculasAtivas(usuarioIds: string[]): Promise<Map<string, MatriculaInfo[]>>
```

## UI — Fluxo de Criação (3 steps)

```
Step 1 → Selecionar estudante (responsável com múltiplos filhos: radio list)
         Se estudante tem 1 matrícula → exibe curso/turma/turno diretamente
         Se estudante tem N matrículas → sub-seleção de enturmação (radio list obrigatório)
         Se estudante tem 0 matrículas → exibe "Sem enturmação" (matriculaId = null)
Step 2 → Selecionar assunto (radio list com descrição)
Step 3 → Exposição de motivos (textarea + contador de palavras em tempo real)
```

## UI — Detalhe do Requerimento

Fiel ao formulário físico:
- Dados do aluno: Nome, Curso, Turno
- Assunto selecionado + exposição de motivos
- Aviso legal: "prazo máximo de 05 dias"
- Local/Data: "Santa Maria – DF"
- Campo assinatura: "Assinatura e RG do responsável legal"
- Resultado: Deferido / Indeferido + parecer

## UI — Análise (`/requerimentos/analise`)

- KPIs: Pendentes / Deferidos / Indeferidos / Total
- Busca por número, estudante, assunto
- Tabs: Pendentes | Deferidos | Indeferidos | Todos
- Card de requerimento: badge "Assinar" aparece em deferidos/indeferidos sem assinatura do analisador
- Modal de análise: visualização completa + botões decisão + parecer
- Campos de assinatura lado a lado: Supervisor Pedagógico | Chefe de Secretaria (mostram assinatura real do DB)
- Após salvar deferido/indeferido: abre automaticamente modal de assinatura
- Botão "Assinar" no footer do modal também disponível para requerimentos já com decisão final
- **Arquitetura:** `analisando` e `assinando` são estados separados na página pai — sem Dialog aninhado

### Fluxo de Assinatura do Analisador

```
1. Analisador abre o modal e salva decisão (Deferido | Indeferido)
   → handleSalvar() chama PUT /analisar
   → Em caso de sucesso: fecha AnalisarModal, abre AssinarModal (via onSalvoComDecisao)

2. Se o modal de assinatura não abrir automaticamente (ex: sessão reiniciada):
   → Badge "Assinar" no card do requerimento → clique abre AssinarModal diretamente
   → Botão "Assinar" no footer do AnalisarModal

3. Cada analisador (Supervisor E Secretaria) deve assinar individualmente:
   → UNIQUE (requerimento_id, usuario_id, papel) — cada um registra uma linha
   → Modal exibe quais já assinaram e quais faltam
```

> **IMPORTANTE — sem Dialog aninhado:** `AssinarModal` é renderizado pelo componente pai
> `RequerimentoAnalisePage`, não dentro de `AnalisarModal`. Isso evita conflito de portais
> do shadcn/ui. O fluxo usa `setTimeout(..., 50)` para garantir desmontagem do Dialog anterior.

## Permissões

| Permissão | Roles |
|---|---|
| `requerimentos:create` | `estudante`, `pai_responsavel` |
| `requerimentos:view` | `estudante`, `pai_responsavel`, qualquer role com entrada em `requerimento_tipo_analisadores` |
| `requerimentos:manage` | qualquer role com entrada em `requerimento_tipo_analisadores` |

> **IMPORTANTE:** `buscarRolesAnalisadoras(assuntoId)` sempre retorna a união de `ROLES_ANALISADORAS_FIXAS` (`secretaria`, `supervisao_pedagogica`, `coordenador`) com as roles da tabela `requerimento_tipo_analisadores`. Isso garante que coordenador sempre possa analisar, mesmo sem o seed aplicado. Para o `GET /` (lista), usuários com role fixa recebem acesso a todos os tipos sem filtro de tabela.

## Menu

| Perfil | Grupo | Itens visíveis |
|---|---|---|
| `estudante` adulto | "Meu Portal" | `/requerimentos` |
| `pai_responsavel` | "Portal do Responsável" | `/requerimentos` |
| `coordenador` | "Portal do Coordenador" | **Somente** "Análise de Requerimentos" → `/requerimentos/analise` |
| admin / super-admin (`roles:manage`) | "Requerimentos" (grupo standalone) | Dashboard, Tipos de Solicitação, Texto padrão, Análise (se `requerimentos:manage`) |
| roles analisadoras sem `coordenador` | "Requerimentos" (grupo standalone) | Dashboard, Análise de Requerimentos |

> **Regra do coordenador:** o coordenador vê apenas "Análise de Requerimentos" no seu portal. Os itens de administração (Tipos de Solicitação, Texto padrão) aparecem somente para quem tem `roles:manage`.

## Textos Padrão

Modelos de texto por tipo de requerimento. Permissão: `roles:manage`.

### Tabela: `requerimentos_textos_padrao`

```sql
CREATE TABLE requerimentos_textos_padrao (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_id       uuid        NOT NULL REFERENCES requerimento_tipos(id) ON DELETE CASCADE,
  titulo        varchar(200) NOT NULL,
  corpo         text        NOT NULL,
  ativo         boolean     NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  deletado_em   timestamptz
);
```

### API

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/requerimentos/admin/textos-padrao` | `roles:manage` |
| POST | `/api/requerimentos/admin/textos-padrao` | `roles:manage` |
| PUT | `/api/requerimentos/admin/textos-padrao/:id` | `roles:manage` |
| DELETE | `/api/requerimentos/admin/textos-padrao/:id` | `roles:manage` (soft delete) |

### UI

Página: `artifacts/seshat/src/pages/requerimentos/textos-padrao.tsx` → rota `/requerimentos/textos-padrao`

- `RichTextEditor` — suporte a digitação rica + copiar/colar de Word
- Importação de arquivos: `.md`, `.txt`, `.docx`, `.pdf` (reutiliza `/api/textos-padrao/extrair-texto`)
- Vinculado a `requerimento_tipos` (select de tipo ao criar/editar)

### Migração

```bash
psql $DATABASE_URL -f scripts/migrate-requerimentos-textos-padrao.sql
```

## Migração

```bash
psql $DATABASE_URL -f scripts/migrate-requerimentos.sql
```

Idempotente: usa `CREATE TABLE IF NOT EXISTS` + seed em bloco `DO $$ ... $$`.

## Autorização — padrão buscarRoles + buscarRolesAnalisadoras

Os endpoints de **fluxo do requerimento** usam `requireAuth` + `buscarRoles` internamente.
**Nunca usar `requirePermissao`** nos endpoints de fluxo (criar, assinar, analisar) — depende de seed externo.
Os endpoints `/admin/` são a exceção: usam `requirePermissao("roles:manage")` legitimamente.

A autorização de análise é **dinâmica**: cada tipo de requerimento define suas próprias roles analisadoras na tabela `requerimento_tipo_analisadores`. Use `buscarRolesAnalisadoras(assuntoId)` para obter as roles autorizadas de um assunto específico.

```typescript
// Helper — busca roles analisadoras do tipo via assuntoId:
async function buscarRolesAnalisadoras(assuntoId: string): Promise<string[]> {
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.tipoId, requerimentoTipoAnalisadoresTable.tipoId))
    .where(eq(requerimentoAssuntosTable.id, assuntoId));
  return rows.map(r => r.roleNome);
}

// Padrão correto para endpoints de análise (dinâmico):
router.put("/:id/analisar", requireAuth, async (req, res) => {
  const roles = await buscarRoles(req.usuarioId!);
  // ... fetch existente (para obter assuntoId) ...
  const rolesAnalisadoras = await buscarRolesAnalisadoras(existente.assuntoId);
  const podeAnalisar = roles.some(r => rolesAnalisadoras.includes(r));
  if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
  // ...handler
});
```

### Troubleshooting: "Permissão Negada" ao analisar

Causas e soluções:

| Causa | Solução |
|---|---|
| Servidor rodando código anterior ao fix | Fazer `git pull` e reiniciar o servidor |
| Cache de roles com TTL (60s) desatualizado | Aguardar 60s ou reiniciar servidor (limpa cache em memória) |
| Usuário não tem a role atribuída no banco | Verificar `usuarios_roles` para o `usuarioId` do analisador |
| Servidor em produção sem rebuild | Rodar `pnpm build` em `artifacts/api-server` antes de reiniciar |

### Assinaturas — campo roleNome

Ambos `GET /api/requerimentos` (lista) e `GET /api/requerimentos/:id` (detalhe) retornam `roleNome` em cada assinatura com `papel === "analisador"`. Valores possíveis: `"secretaria"` | `"supervisao_pedagogica"` | `null`.

Usado no modal de análise para exibir a caixa de assinatura correta (Supervisor Pedagógico vs Chefe de Secretaria).

## Arquivos-chave

| Arquivo | Responsabilidade |
|---|---|
| `lib/db/src/schema/requerimentos.ts` | Schema Drizzle + Zod (inclui `requerimentoTipoAnalisadoresTable`) |
| `scripts/migrate-requerimentos.sql` | DDL + seed de assuntos |
| `scripts/migrate-requerimentos-analisadores.sql` | DDL `requerimento_tipo_analisadores` + seed tipo "Geral" |
| `artifacts/api-server/src/routes/requerimentos.ts` | Endpoints + lógica + `buscarRolesAnalisadoras()` |
| `artifacts/seshat/src/pages/requerimentos/index.tsx` | UI do requerente |
| `artifacts/seshat/src/pages/requerimentos/analise.tsx` | UI da análise |
| `artifacts/seshat/src/pages/requerimentos/tipos.tsx` | UI admin de tipos + seleção de analisadores |
| `.specs/features/requerimento-geral.md` | Spec completa |
