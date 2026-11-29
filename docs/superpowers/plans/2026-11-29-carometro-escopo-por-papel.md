# Carômetro com escopo por papel — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (execução nativa escolhida pelo responsável). Passos com `- [ ]`.

**Goal:** Aplicar no servidor as regras de acesso do carômetro (professor, coordenador, equipe, aluno/responsável bloqueados) e deixar o carrossel na `main`.

**Architecture:** `lib/escopo-carometro.ts` resolve o escopo do usuário por papel/permissão (repositório injetável); `routes/seshat.ts` aplica o escopo; migração e seeds tiram `carometro:view` de estudante/responsável; o front consulta `/api/carometro/escopo` e guia os filtros.

**Tech Stack:** TypeScript, Express, Drizzle, vitest/supertest, React + wouter.

**Spec:** `docs/superpowers/specs/2026-11-29-carometro-escopo-por-papel-design.md`

## Global Constraints

- O escopo é decidido no servidor; o front só reflete.
- Papéis de acesso total: `administrador`, `administrador_escola`, `equipe_gestora`, `secretaria`, `soe`, `aee`, `supervisao_pedagogica`, `administracao`, `educador`; ou permissão `usuarios:manage`/`roles:manage`; ou recurso `soe`/`aee`/`eeaa`/`sala_recursos`. Papel personalizado com `carometro:view` = total.
- Prioridade: total > coordenador > professor > bloqueado (`estudante`/`pai_responsavel` sem papel de equipe).
- `cursoId` aceita lista de UUIDs separada por vírgulas; sem mudar OpenAPI/cliente gerado.
- 500 com mensagem fixa (sem `err.message`).
- Mensagens de commit em português.

## Review Focus

1. Usuário com `pai_responsavel` **e** `professor`: vira professor (escopo), não bloqueado.
2. Professor sem nenhum vínculo: lista vazia (nunca "tudo").
3. `cursoId` com valor inválido na lista: ignorado/400, nunca vira "sem filtro" para professor.
4. Coordenador sem `coordenador_cursos`: `cursoIds = []` e vê tudo como opção, sem quebrar.
5. Professor tentando outra turma por `turmaId` na URL: continua restrito ao seu escopo.

---

### Task 1: Escopo por papel (`lib/escopo-carometro.ts`)
**Files:** Create `artifacts/api-server/src/lib/escopo-carometro.ts`; Test `artifacts/api-server/src/tests/escopo-carometro.test.ts`
**Interfaces — Produces:**
```ts
export type EscopoCarometro = { tipo: "bloqueado"|"total"|"coordenador"|"professor"; cursoIds: string[]; turmaTurnos: { turmaId: string; turnoId: string }[] };
export interface RepositorioEscopo {
  papeis(usuarioId: string): Promise<string[]>;
  permissoes(usuarioId: string): Promise<string[]>;
  cursosCoordenados(usuarioId: string, escolaId: string): Promise<string[]>;
  turmaTurnosDoProfessor(usuarioId: string, escolaId: string): Promise<{ turmaId: string; turnoId: string }[]>;
}
export async function resolverEscopo(repo: RepositorioEscopo, usuarioId: string, escolaId: string): Promise<EscopoCarometro>;
```
- [ ] Teste (RED): cada papel de acesso total → `total`; admin por permissão; permissão `soe:*`/`sala_recursos:*` → `total`; `coordenador` → cursos; `professor` → pares; professor sem vínculo → `turmaTurnos: []`; `pai_responsavel`+`professor` → `professor`; só `estudante`/`pai_responsavel` → `bloqueado`; papel personalizado → `total`; coordenador+professor → `coordenador`.
- [ ] Implementar; rodar `npx vitest run src/tests/escopo-carometro.test.ts` (PASS); commit.

### Task 2: Repositório Drizzle do escopo
**Files:** Create `artifacts/api-server/src/lib/escopo-carometro-repositorio.ts`; Test `…/tests/escopo-carometro-repositorio.test.ts`
- [ ] Teste (db simulado, como `credenciais-iniciais-repositorio.test.ts`): papéis via `usuarios_roles`⨝`roles`; permissões via `buscarPermissoes`; `cursosCoordenados` de `coordenador_cursos`; `turmaTurnosDoProfessor` usa `servidor_vinculos` (turma + turno da oferta) quando há servidor ligado e, senão, o legado (turmas do curso da oferta com o turno da oferta em `turma_turnos`).
- [ ] Implementar `criarRepositorioEscopo(): RepositorioEscopo`; testes PASS; verificar também em Postgres descartável (drizzle-kit push) com professor com/sem vínculo; commit.

### Task 3: API do carômetro
**Files:** Modify `artifacts/api-server/src/routes/seshat.ts` (`GET /` ~l.240; novo `GET /escopo` antes dele); Test `…/tests/carometro-escopo-rota.test.ts`
- [ ] Teste (RED): bloqueado → 403 em `/` e `/escopo`; professor: a query recebe condição restrita aos pares e `turmaId` de fora do escopo devolve vazio; professor sem vínculo → `[]`; coordenador/total → sem restrição; `cursoId=a,b` vira `inArray`, valor inválido → 400; `/escopo` devolve `{ tipo, cursoIds }`; 500 sem `err.message`.
- [ ] Implementar (resolver escopo uma vez por requisição, aplicar `or(and(turma=..., turno=...))`); PASS; commit.

### Task 4: Permissões (migração + seeds)
**Files:** Create `scripts/migrate-carometro-escopo.sql`; Modify `artifacts/api-server/src/scripts/seed-admin.ts`, `scripts/src/seed-admin.ts`; Test `…/tests/carometro-permissoes.test.ts`
- [ ] Teste (RED): seeds não dão `carometro:view` a `estudante`/`pai_responsavel`; SQL remove esses vínculos de forma idempotente (`DELETE FROM roles_permissoes … recurso='carometro' AND acao='view'` para esses papéis).
- [ ] Implementar; verificar a migração 2× em Postgres descartável; commit.

### Task 5: Front guiado pelo escopo
**Files:** Modify `artifacts/seshat/src/pages/seshat.tsx`, `artifacts/seshat/src/App.tsx` (guarda da rota); Tests `artifacts/seshat/src/pages/seshat-escopo.test.tsx` e ajustes em `seshat-carrossel.test.tsx`
- [ ] Teste (RED): estudante/responsável redirecionados; coordenador abre com "Meus cursos" e a chamada leva `cursoId=a,b`; "Todos os cursos" remove o filtro; professor: opções vêm dos dados retornados (não de `useListTurnos/Cursos/Turmas`); equipe vê o comportamento atual.
- [ ] Implementar via `customFetch` para `/api/carometro/escopo`; PASS; `tsc`; commit.

### Task 6: Docs e verificação
- [ ] Atualizar as skills `seshat-carometro-estudantes` e `seshat-portal-coordenador` com as regras; suítes completas (API e front) + `tsc`; commit.
