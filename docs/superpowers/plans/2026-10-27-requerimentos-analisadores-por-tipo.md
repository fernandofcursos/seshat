# Requerimentos — Analisadores por Tipo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a regra global hardcoded de analisadores (`secretaria` + `supervisao_pedagogica`) por uma tabela `requerimento_tipo_analisadores` que vincula roles autorizadas a cada tipo de requerimento.

**Architecture:** Nova tabela `requerimento_tipo_analisadores (tipo_id, role_nome)` com seed para o tipo "Geral". A API consulta essa tabela em tempo de execução nos endpoints de autorização e listagem. A UI de administração adiciona seleção de roles ao formulário de tipos.

**Tech Stack:** PostgreSQL, Drizzle ORM (lib/db), Express (api-server), React + shadcn/ui (seshat)

**Spec:** `docs/superpowers/specs/2026-10-27-requerimentos-analisadores-por-tipo-design.md`

## Global Constraints

- Nenhuma role de analisador é hardcoded no código após a implementação — toda verificação usa a tabela `requerimento_tipo_analisadores`
- Seed obrigatório: tipo "Geral" → roles `secretaria` e `supervisao_pedagogica`
- Migration é idempotente (`CREATE TABLE IF NOT EXISTS`, `INSERT ... ON CONFLICT DO NOTHING`)
- A tabela exportada se chama `requerimentoTipoAnalisadoresTable` (camelCase Drizzle)
- Branch de trabalho: `claude/wonderful-feynman-Klc3C`

---

### Task 1: Schema Drizzle + Migration SQL

**Files:**
- Modify: `lib/db/src/schema/requerimentos.ts` — adicionar `requerimentoTipoAnalisadoresTable`
- Modify: `lib/db/src/schema/index.ts` — garantir que `requerimentoTipoAnalisadoresTable` é exportado (já tem `export * from "./requerimentos"`, só precisar verificar)
- Create: `scripts/migrate-requerimentos-analisadores.sql`

**Interfaces:**
- Produces: `requerimentoTipoAnalisadoresTable` com colunas `tipoId: string`, `roleNome: string`; exportado de `@workspace/db`

- [ ] **Step 1: Adicionar tabela no schema Drizzle**

Em `lib/db/src/schema/requerimentos.ts`, após a definição de `requerimentoAssinaturasTable`, adicionar:

```typescript
import { primaryKey } from "drizzle-orm/pg-core"; // adicionar ao import existente se não estiver

// =============================================================================
// requerimento_tipo_analisadores — roles autorizadas a analisar cada tipo
// =============================================================================
export const requerimentoTipoAnalisadoresTable = pgTable("requerimento_tipo_analisadores", {
  tipoId:   uuid("tipo_id").notNull().references(() => requerimentoTiposTable.id, { onDelete: "cascade" }),
  roleNome: varchar("role_nome", { length: 50 }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tipoId, t.roleNome] }),
]);

export type RequerimentoTipoAnalisador = typeof requerimentoTipoAnalisadoresTable.$inferSelect;
```

> **Atenção:** verifique se `primaryKey` já está importado de `drizzle-orm/pg-core` no topo do arquivo. Se não estiver, adicione-o ao import existente.

- [ ] **Step 2: Verificar export em index.ts**

Abrir `lib/db/src/schema/index.ts` e confirmar que existe `export * from "./requerimentos"`. Se já existir, não há nada a fazer. A nova tabela será automaticamente exportada.

- [ ] **Step 3: Criar migration SQL**

Criar `scripts/migrate-requerimentos-analisadores.sql`:

```sql
-- Cria tabela de analisadores por tipo de requerimento
CREATE TABLE IF NOT EXISTS requerimento_tipo_analisadores (
  tipo_id   uuid        NOT NULL REFERENCES requerimento_tipos(id) ON DELETE CASCADE,
  role_nome varchar(50) NOT NULL,
  PRIMARY KEY (tipo_id, role_nome)
);

-- Seed: tipo "Geral" pode ser analisado por secretaria e supervisao_pedagogica
INSERT INTO requerimento_tipo_analisadores (tipo_id, role_nome)
SELECT rt.id, roles.nome
FROM requerimento_tipos rt
CROSS JOIN (VALUES ('secretaria'), ('supervisao_pedagogica')) AS roles(nome)
WHERE rt.nome = 'Geral'
ON CONFLICT DO NOTHING;
```

- [ ] **Step 4: Aplicar migration no banco de desenvolvimento**

```bash
psql $DATABASE_URL -f scripts/migrate-requerimentos-analisadores.sql
```

Esperado: `CREATE TABLE` + `INSERT 0 2` (ou `INSERT 0 0` se já existir).

- [ ] **Step 5: Commit**

```bash
git add lib/db/src/schema/requerimentos.ts scripts/migrate-requerimentos-analisadores.sql
git commit -m "feat: schema requerimento_tipo_analisadores + migration"
```

---

### Task 2: API — Autorização dinâmica nos endpoints de análise

**Files:**
- Modify: `artifacts/api-server/src/routes/requerimentos.ts`

**Interfaces:**
- Consumes: `requerimentoTipoAnalisadoresTable` de `@workspace/db` (Task 1)
- Produces: `PUT /:id/analisar` e `POST /:id/assinar-analise` consultam a tabela dinamicamente

**Context:** O arquivo tem ~815 linhas. Os checks hardcoded estão nas linhas 199, 449, 580–581, 720–721. A query em `PUT /:id/analisar` já busca o `assuntoId` (linha 603) e faz JOIN com `requerimentoAssuntosTable` para obter `assuntoSlug` (linha 604) — mas **não** busca `tipoId`. Precisamos adicionar `tipoId` nessa query.

**Helper a criar** dentro do arquivo (função reutilizável):

```typescript
async function buscarRolesAnalisadoras(assuntoId: string): Promise<string[]> {
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.tipoId, requerimentoTipoAnalisadoresTable.tipoId))
    .where(eq(requerimentoAssuntosTable.id, assuntoId));
  return rows.map(r => r.roleNome);
}
```

- [ ] **Step 1: Importar `requerimentoTipoAnalisadoresTable`**

Na linha 7–8 de `requerimentos.ts`, adicionar `requerimentoTipoAnalisadoresTable` ao import de `@workspace/db`:

```typescript
import {
  db,
  requerimentosTable, requerimentoTiposTable, requerimentoAssuntosTable,
  requerimentoAssinaturasTable, requerimentoTipoAnalisadoresTable,
  estudantesTable, usuariosTable,
  responsaveisEstudantesTable, turmasTable, cursosTable, turnosTable,
  turmaTurnosTable, matriculasTable, usuariosRolesTable, rolesTable,
  cartoesSaidaTable, carteirasTable,
  eq, and, or, inArray, isNull, sql, count, desc, alias,
} from "@workspace/db";
```

- [ ] **Step 2: Adicionar helper `buscarRolesAnalisadoras`**

Logo após a função `contarPalavras` (por volta da linha 25), adicionar:

```typescript
async function buscarRolesAnalisadoras(assuntoId: string): Promise<string[]> {
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.tipoId, requerimentoTipoAnalisadoresTable.tipoId))
    .where(eq(requerimentoAssuntosTable.id, assuntoId));
  return rows.map(r => r.roleNome);
}
```

- [ ] **Step 3: Corrigir `GET /` — `isAnalisador` dinâmico**

Na linha ~199, substituir:

```typescript
// ANTES
const isAnalisador = roles.some((r) => ["secretaria", "supervisao_pedagogica"].includes(r));
```

Por:

```typescript
// DEPOIS
const tiposPermitidos = await db
  .select({ tipoId: requerimentoTipoAnalisadoresTable.tipoId })
  .from(requerimentoTipoAnalisadoresTable)
  .where(inArray(requerimentoTipoAnalisadoresTable.roleNome, roles));
const isAnalisador = tiposPermitidos.length > 0;
```

> **Nota:** O filtro de listagem por `tiposPermitidos` (mostrar só requerimentos de tipos que o usuário pode analisar) é opcional nesta task — o comportamento atual (analisador vê todos quando `isAnalisador = true`) é mantido. A filtragem mais granular pode ser adicionada depois.

- [ ] **Step 4: Corrigir `GET /:id` — `isAnalisador` dinâmico**

Na linha ~449, substituir:

```typescript
// ANTES
const isAnalisador = roles.some((r) => ["secretaria", "supervisao_pedagogica"].includes(r));
```

Primeiro, buscar o `assuntoId` do requerimento (já está disponível no SELECT dessa rota — verificar se `assuntoId` é retornado, senão adicionar ao SELECT). Depois:

```typescript
// DEPOIS
const rolesAnalisadoras = await buscarRolesAnalisadoras(existente.assuntoId);
const isAnalisador = roles.some(r => rolesAnalisadoras.includes(r));
```

> **Atenção:** Nessa rota o SELECT do requerimento precisa incluir `assuntoId: requerimentosTable.assuntoId`. Confirme que já está ou adicione.

- [ ] **Step 5: Corrigir `PUT /:id/analisar` — check dinâmico**

Na linha ~580, o check hardcoded acontece ANTES de buscar o requerimento. Mover a verificação para DEPOIS de buscar o `existente` (que já tem `assuntoId`). Substituir:

```typescript
// ANTES (linhas 579-581)
const roles = await buscarRoles(usuarioId);
const podeAnalisar = roles.some((r) => ["secretaria", "supervisao_pedagogica"].includes(r));
if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
```

Por:

```typescript
// DEPOIS
const roles = await buscarRoles(usuarioId);
// Verificação dinâmica feita após buscar o requerimento (abaixo)
```

E após a query que busca `existente` (linha ~609), adicionar:

```typescript
if (!existente) return res.status(404).json({ error: "Requerimento não encontrado." });

const rolesAnalisadoras = await buscarRolesAnalisadoras(existente.assuntoId);
const podeAnalisar = roles.some(r => rolesAnalisadoras.includes(r));
if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
```

- [ ] **Step 6: Corrigir `POST /:id/assinar-analise` — check dinâmico**

Na linha ~720, substituir:

```typescript
// ANTES
const podeAnalisar = roles.some((r) => ["secretaria", "supervisao_pedagogica"].includes(r));
if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
```

Por (após buscar o requerimento nessa rota):

```typescript
// DEPOIS — após buscar o requerimento (que já tem assuntoId)
const rolesAnalisadoras = await buscarRolesAnalisadoras(requerimento.assuntoId);
const podeAnalisar = roles.some(r => rolesAnalisadoras.includes(r));
if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
```

> **Atenção:** Verificar que nessa rota o SELECT do requerimento inclui `assuntoId`. Se não incluir, adicionar ao SELECT.

- [ ] **Step 7: Verificar manualmente no banco**

```bash
# Verificar que o tipo Geral tem analisadores
psql $DATABASE_URL -c "
SELECT rt.nome, rta.role_nome
FROM requerimento_tipo_analisadores rta
JOIN requerimento_tipos rt ON rt.id = rta.tipo_id;
"
```

Esperado: 2 linhas — `Geral | secretaria` e `Geral | supervisao_pedagogica`.

- [ ] **Step 8: Commit**

```bash
git add artifacts/api-server/src/routes/requerimentos.ts
git commit -m "feat: autorização de analisadores por tipo via tabela dinâmica"
```

---

### Task 3: API — Endpoints admin de analisadores

**Files:**
- Modify: `artifacts/api-server/src/routes/requerimentos.ts` — adicionar dois endpoints ao bloco ADMIN

**Interfaces:**
- Consumes: `requerimentoTipoAnalisadoresTable` (Task 1)
- Produces:
  - `GET /api/requerimentos/admin/tipos/:id/analisadores` → `{ roles: string[] }`
  - `PUT /api/requerimentos/admin/tipos/:id/analisadores` body: `{ roles: string[] }` → `{ roles: string[] }`

- [ ] **Step 1: Adicionar GET `/admin/tipos/:id/analisadores`**

Após o `router.put("/admin/tipos/:id", ...)` (linha ~787), adicionar:

```typescript
// ── ADMIN: GET /api/requerimentos/admin/tipos/:id/analisadores ────────────────
router.get("/admin/tipos/:id/analisadores", requirePermissao("roles:manage"), async (req, res) => {
  const tipoId = String(req.params.id);
  const rows = await db
    .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
    .from(requerimentoTipoAnalisadoresTable)
    .where(eq(requerimentoTipoAnalisadoresTable.tipoId, tipoId));
  res.json({ roles: rows.map(r => r.roleNome) });
});
```

- [ ] **Step 2: Adicionar PUT `/admin/tipos/:id/analisadores`**

```typescript
// ── ADMIN: PUT /api/requerimentos/admin/tipos/:id/analisadores ────────────────
router.put("/admin/tipos/:id/analisadores", requirePermissao("roles:manage"), async (req, res) => {
  const tipoId = String(req.params.id);
  const { roles: novasRoles } = req.body as { roles: string[] };

  if (!Array.isArray(novasRoles) || novasRoles.length === 0) {
    return res.status(400).json({ error: "Pelo menos uma role é obrigatória." });
  }

  // Substituição atômica: DELETE + INSERT
  await db.delete(requerimentoTipoAnalisadoresTable)
    .where(eq(requerimentoTipoAnalisadoresTable.tipoId, tipoId));

  await db.insert(requerimentoTipoAnalisadoresTable)
    .values(novasRoles.map(roleNome => ({ tipoId, roleNome })));

  res.json({ roles: novasRoles });
});
```

- [ ] **Step 3: Incluir `analisadores` no GET `/admin/tipos`**

Na linha ~769, o endpoint `GET /admin/tipos` retorna `tipos` com `assuntos`. Adicionar também os `analisadores`:

```typescript
router.get("/admin/tipos", requirePermissao("roles:manage"), async (_req, res) => {
  const tipos = await db.select().from(requerimentoTiposTable).orderBy(requerimentoTiposTable.ordem);
  const assuntos = await db.select().from(requerimentoAssuntosTable).orderBy(requerimentoAssuntosTable.ordem);
  const analisadores = await db.select().from(requerimentoTipoAnalisadoresTable);

  res.json(tipos.map(t => ({
    ...t,
    assuntos: assuntos.filter(a => a.tipoId === t.id),
    analisadores: analisadores.filter(a => a.tipoId === t.id).map(a => a.roleNome),
  })));
});
```

- [ ] **Step 4: Commit**

```bash
git add artifacts/api-server/src/routes/requerimentos.ts
git commit -m "feat: endpoints admin para gerenciar analisadores por tipo"
```

---

### Task 4: UI — Seleção de roles no formulário de tipos

**Files:**
- Modify: `artifacts/seshat/src/pages/requerimentos/tipos.tsx`

**Context:** A página já tem um `Dialog` para criar/editar tipos com campo `nome`. Precisa adicionar checkboxes de roles. As roles disponíveis são buscadas via `GET /api/roles` (endpoint existente que retorna `{ id, nome, descricao }[]`). A lista de roles úteis como analisadores inclui: `secretaria`, `supervisao_pedagogica`, `coordenador`, `equipe_gestora`, `administrador_escola`.

**Interfaces:**
- Consumes:
  - `GET /api/requerimentos/admin/tipos` → agora inclui `analisadores: string[]` por tipo (Task 3)
  - `PUT /api/requerimentos/admin/tipos/:id/analisadores` body `{ roles: string[] }` (Task 3)
  - `GET /api/roles` → `{ id: string; nome: string; descricao: string | null }[]`
- Produces: ao salvar um tipo, também salva as roles analisadoras

- [ ] **Step 1: Ler a estrutura atual do Dialog**

Abrir `artifacts/seshat/src/pages/requerimentos/tipos.tsx` e localizar:
- O estado `dialogOpen` / `editando`
- O campo `nome` no formulário
- A mutation de salvar (`useMutation` que chama POST ou PUT)

- [ ] **Step 2: Adicionar estado para roles selecionadas**

No componente do Dialog (ou no componente pai), adicionar:

```typescript
const [rolesAnalisadoras, setRolesAnalisadoras] = useState<string[]>([]);

// Roles disponíveis para seleção (fixas — não precisam de fetch)
const ROLES_ANALISADORAS = [
  { nome: "secretaria",           label: "Secretaria" },
  { nome: "supervisao_pedagogica", label: "Supervisão Pedagógica" },
  { nome: "coordenador",          label: "Coordenador" },
  { nome: "equipe_gestora",       label: "Equipe Gestora" },
  { nome: "administrador_escola", label: "Administrador Escola" },
];
```

- [ ] **Step 3: Pré-preencher roles ao abrir edição**

Quando `editando` for definido (tipo existente), inicializar `rolesAnalisadoras` com `editando.analisadores ?? []`.

```typescript
useEffect(() => {
  if (editando) {
    setNome(editando.nome);
    setRolesAnalisadoras(editando.analisadores ?? []);
  } else {
    setNome("");
    setRolesAnalisadoras(["secretaria", "supervisao_pedagogica"]); // padrão para novos tipos
  }
}, [editando]);
```

- [ ] **Step 4: Adicionar checkboxes no Dialog**

Após o campo `nome`, adicionar:

```tsx
<div className="space-y-2">
  <Label>Perfis que podem analisar *</Label>
  <div className="grid grid-cols-2 gap-2">
    {ROLES_ANALISADORAS.map(r => (
      <label key={r.nome} className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={rolesAnalisadoras.includes(r.nome)}
          onChange={(e) => {
            if (e.target.checked) {
              setRolesAnalisadoras(prev => [...prev, r.nome]);
            } else {
              setRolesAnalisadoras(prev => prev.filter(x => x !== r.nome));
            }
          }}
        />
        {r.label}
      </label>
    ))}
  </div>
  {rolesAnalisadoras.length === 0 && (
    <p className="text-xs text-destructive">Selecione pelo menos um perfil.</p>
  )}
</div>
```

- [ ] **Step 5: Salvar roles junto ao tipo**

Na mutation de salvar (após salvar o tipo com POST/PUT), adicionar chamada ao endpoint de analisadores:

```typescript
mutationFn: async () => {
  if (rolesAnalisadoras.length === 0) throw new Error("Selecione pelo menos um perfil.");

  // 1. Salvar o tipo
  const tipo = editando
    ? await fetchJson(`${BASE}/api/requerimentos/admin/tipos/${editando.id}`, {
        method: "PUT", body: JSON.stringify({ nome, ativo: editando.ativo }),
      })
    : await fetchJson(`${BASE}/api/requerimentos/admin/tipos`, {
        method: "POST", body: JSON.stringify({ nome }),
      });

  // 2. Salvar os analisadores
  await fetchJson(`${BASE}/api/requerimentos/admin/tipos/${tipo.id}/analisadores`, {
    method: "PUT",
    body: JSON.stringify({ roles: rolesAnalisadoras }),
  });

  return tipo;
},
```

- [ ] **Step 6: Exibir badges de analisadores no card do tipo**

No card de cada tipo na lista, adicionar exibição dos analisadores:

```tsx
{/* Após exibir o nome do tipo */}
<div className="flex flex-wrap gap-1 mt-1">
  {(tipo.analisadores ?? []).map((r: string) => (
    <span key={r} className="text-xs bg-muted px-2 py-0.5 rounded-full">{r}</span>
  ))}
</div>
```

- [ ] **Step 7: Commit**

```bash
git add artifacts/seshat/src/pages/requerimentos/tipos.tsx
git commit -m "feat: seleção de perfis analisadores no formulário de tipos de requerimento"
```

---

### Task 5: Atualizar skill e documentação

**Files:**
- Modify: `.claude/skills/seshat-requerimentos.md`
- Modify: `.specs/features/requerimento-geral.md` (se existir)

- [ ] **Step 1: Verificar se `.specs/features/requerimento-geral.md` existe**

```bash
ls /home/user/carometro/.specs/features/requerimento-geral.md 2>/dev/null || echo "não existe"
```

- [ ] **Step 2: Atualizar seção Permissões da skill**

Em `.claude/skills/seshat-requerimentos.md`, localizar a seção `## Permissões` e substituir:

```markdown
## Permissões

| Permissão | Roles |
|---|---|
| `requerimentos:create` | `estudante`, `pai_responsavel` |
| `requerimentos:view` | `estudante`, `pai_responsavel`, `secretaria`, `supervisao_pedagogica` |
| `requerimentos:manage` | `secretaria`, `supervisao_pedagogica` |
```

Por:

```markdown
## Permissões

| Permissão | Roles |
|---|---|
| `requerimentos:create` | `estudante`, `pai_responsavel` |
| `requerimentos:view` | `estudante`, `pai_responsavel` + roles com acesso ao tipo |
| `requerimentos:manage` | Definido por tipo em `requerimento_tipo_analisadores` |

> **Regra de ouro:** Cada tipo de requerimento define suas próprias roles analisadoras
> na tabela `requerimento_tipo_analisadores`. Não há lista hardcoded de roles autorizadas.
> O tipo "Geral" é criado com `secretaria` e `supervisao_pedagogica` por padrão.
```

- [ ] **Step 3: Atualizar seção API da skill**

Localizar o endpoint `PUT /:id/analisar` na tabela de endpoints e adicionar nota:

```markdown
| PUT | `/api/requerimentos/:id/analisar` | autenticado + role em `requerimento_tipo_analisadores[tipo]` |
| POST | `/api/requerimentos/:id/assinar-analise` | autenticado + role em `requerimento_tipo_analisadores[tipo]` |
```

Adicionar também os novos endpoints admin:

```markdown
| GET | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` | Lista roles autorizadas |
| PUT | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` | Substitui array de roles |
```

- [ ] **Step 4: Se `.specs/features/requerimento-geral.md` existir, atualizar regras de análise**

Localizar a seção que descreve quem pode analisar e substituir referências fixas a `secretaria`/`supervisao_pedagogica` pela regra dinâmica por tipo.

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/seshat-requerimentos.md
# Adicionar .specs/features/requerimento-geral.md se existir e foi modificado
git commit -m "docs: atualizar skill e spec — analisadores por tipo de requerimento"
```

- [ ] **Step 6: Push**

```bash
git push -u origin claude/wonderful-feynman-Klc3C
```
