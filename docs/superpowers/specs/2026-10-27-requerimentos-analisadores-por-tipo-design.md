# Requerimentos — Analisadores por Tipo

**Goal:** Cada tipo de requerimento define quais perfis (roles) podem deferir ou indeferir seus requerimentos, substituindo a regra global hardcoded (`secretaria` + `supervisao_pedagogica`).

**Architecture:** Nova tabela `requerimento_tipo_analisadores (tipo_id, role_nome)` vincula roles autorizadas a cada tipo. A API consulta essa tabela em tempo de execução para verificar autorização. A UI de administração permite configurar as roles por tipo.

**Tech Stack:** PostgreSQL, Drizzle ORM, Express, React/shadcn

**Spec:** este documento

## Global Constraints

- Nenhuma role de analisador é hardcoded no código — toda verificação usa a tabela `requerimento_tipo_analisadores`
- Super-admin não bypassa a verificação — deve ter uma role listada na tabela
- Seed obrigatório: tipo "Geral" → roles `secretaria` e `supervisao_pedagogica`
- Skill `seshat-requerimentos` e spec devem ser atualizados após implementação

---

## Schema

### Nova tabela: `requerimento_tipo_analisadores`

```sql
CREATE TABLE requerimento_tipo_analisadores (
  tipo_id   uuid        NOT NULL REFERENCES requerimento_tipos(id) ON DELETE CASCADE,
  role_nome varchar(50) NOT NULL,
  PRIMARY KEY (tipo_id, role_nome)
);
```

Drizzle:
```typescript
export const requerimentoTipoAnalisadoresTable = pgTable("requerimento_tipo_analisadores", {
  tipoId:   uuid("tipo_id").notNull().references(() => requerimentoTiposTable.id, { onDelete: "cascade" }),
  roleNome: varchar("role_nome", { length: 50 }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tipoId, t.roleNome] }),
]);
```

Exportar em `lib/db/src/schema/index.ts`.

### Seed (idempotente)

```sql
INSERT INTO requerimento_tipo_analisadores (tipo_id, role_nome)
SELECT rt.id, roles.nome
FROM requerimento_tipos rt
CROSS JOIN (VALUES ('secretaria'), ('supervisao_pedagogica')) AS roles(nome)
WHERE rt.nome = 'Geral'
ON CONFLICT DO NOTHING;
```

---

## API

### Autorização nos endpoints existentes

Os endpoints `PUT /:id/analisar` e `POST /:id/assinar-analise` substituem o check hardcoded por:

```typescript
// 1. Resolve tipoId via assunto do requerimento
const [req_row] = await db
  .select({ tipoId: requerimentoAssuntosTable.tipoId })
  .from(requerimentosTable)
  .innerJoin(requerimentoAssuntosTable, eq(requerimentoAssuntosTable.id, requerimentosTable.assuntoId))
  .where(eq(requerimentosTable.id, requerimentoId))
  .limit(1);

// 2. Busca roles autorizadas para esse tipo
const rolesAutorizadas = await db
  .select({ roleNome: requerimentoTipoAnalisadoresTable.roleNome })
  .from(requerimentoTipoAnalisadoresTable)
  .where(eq(requerimentoTipoAnalisadoresTable.tipoId, req_row.tipoId));

// 3. Verifica se o usuário tem ao menos uma
const podeAnalisar = roles.some(r => rolesAutorizadas.map(x => x.roleNome).includes(r));
if (!podeAnalisar) return res.status(403).json({ error: "Permissão negada." });
```

### Filtro no GET /requerimentos (lista)

Analisadores veem apenas requerimentos de tipos em que têm role autorizada:

```typescript
// Busca tipos que o usuário pode analisar
const tiposPermitidos = await db
  .select({ tipoId: requerimentoTipoAnalisadoresTable.tipoId })
  .from(requerimentoTipoAnalisadoresTable)
  .where(inArray(requerimentoTipoAnalisadoresTable.roleNome, roles));
```

### Novos endpoints admin

| Método | Endpoint | Acesso | Descrição |
|---|---|---|---|
| GET | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` | Lista roles autorizadas do tipo |
| PUT | `/api/requerimentos/admin/tipos/:id/analisadores` | `roles:manage` | Substitui array de roles (body: `{ roles: string[] }`) |

O `PUT` substitui completamente (DELETE + INSERT) — não é patch parcial.

---

## UI de Administração

Na página `/requerimentos/tipos`, ao criar ou editar um tipo:

- Campo **"Perfis que podem analisar"**: checkboxes com todas as roles do sistema (via `GET /api/roles`)
- Pelo menos 1 role obrigatória (validação frontend + backend)
- Salvo via `PUT /admin/tipos/:id/analisadores`
- Exibido no card do tipo: badge com os perfis autorizados

---

## Arquivos a modificar/criar

| Arquivo | Mudança |
|---|---|
| `lib/db/src/schema/requerimentos.ts` | + `requerimentoTipoAnalisadoresTable` |
| `lib/db/src/schema/index.ts` | exportar nova tabela |
| `scripts/migrate-requerimentos-analisadores.sql` | DDL + seed |
| `artifacts/api-server/src/routes/requerimentos.ts` | substituir checks hardcoded + novos endpoints admin |
| `artifacts/seshat/src/pages/requerimentos/tipos.tsx` | checkboxes de roles no form de tipo |
| `.claude/skills/seshat-requerimentos.md` | atualizar seção Permissões e API |
| `.specs/features/requerimento-geral.md` | atualizar regras de análise (se existir) |
