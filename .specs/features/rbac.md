# Spec: RBAC (Roles e Permissões)

**Agente responsável:** Ares  
**Status:** Parcialmente implementado (seed ✅, rotas /roles e /usuarios pendentes)

## Modelo

```
Usuario ──< UsuarioRole >── Role ──< RolePermissao >── Permissao
                                                           │
                                                     recurso:acao
```

## Guards

Todo endpoint protegido usa dois middlewares em sequência:
1. `requireAuth` — valida JWT, popula `req.usuarioId`
2. `requirePermissao("recurso:acao")` — verifica se o usuário tem a permissão

O middleware busca permissões via JOIN: `usuarios_roles → roles_permissoes → permissoes`, aplicando os ajustes da escola do usuário.

## Permissões efetivas por escola

`roles_permissoes` é a **base global** de cada role. `roles_permissoes_escola` guarda ajustes por escola (`escola_id`, `role_id`, `permissao_id`, `tipo` = `conceder` | `revogar`).

- Por role: `(base ∪ conceder) − revogar`; o usuário recebe a **união** das permissões efetivas de todas as suas roles.
- Usuário sem escola (ex.: super admin sem tenant) recebe só a base.
- `GET /api/roles` devolve o conjunto efetivo para o administrador da escola e a base para o super admin.
- `PUT /api/roles/:id/permissoes` por administrador da escola grava **apenas os ajustes da própria escola**; a base não muda. Por super admin (`admin-escolas:manage`) edita a base e vale para **todas** as escolas.
- Criar, renomear e excluir roles continua exclusivo do super admin.
- Migration: `scripts/migrate-roles-permissoes-escola.sql`.
- Cálculo único em `lib/permissions.ts` (`combinarPermissoesPorRole`, usado por `permissoesEfetivas` e `permissoesPorRole`); `GET /api/roles` usa 2 consultas, sem N+1.
- `GET /api/usuarios/:id` calcula as permissões do **alvo** na escola do alvo (`usuarios.escola_id`; o próprio cadastro usa a escola do token; alvo sem escola cai na do token).
- Token sem escola: só quem tem `admin-escolas:manage` enxerga turnos, turmas, cursos e lookups de turma de `/horarios` (`lib/escopo-escola.ts`); os demais recebem `[]`/404. `/api/cursos` é isolado por `escola_id`.
- Login biométrico com várias escolas usa `usuarios.escola_id` **somente se houver matrícula ativa nela**; senão o token sai sem escola.
- `DELETE /api/turnos/:id` de turno em uso devolve 409.
- Auditoria do PUT do admin da escola (`roles_permissoes_escola`): `dadosDepois = { roleId, escolaId, concedidas, revogadas }`.
- Ressalva: verificações **por nome de role** no código (ex.: escopo do carômetro) não passam pelos ajustes por escola.

## GET /api/roles

Lista todos os roles com suas permissões.  
**Requer:** `roles:manage`

## POST /api/roles

Cria novo role.  
**Requer:** `roles:manage`  
**Entrada:** `{ nome: string; descricao?: string }`

## PUT /api/roles/:id/permissoes

Substitui as permissões de um role.  
**Requer:** `roles:manage`  
**Entrada:** `{ permissaoIds: string[] }`

## DELETE /api/roles/:id

Exclui role se não houver usuários vinculados.  
**Requer:** `roles:manage`  
**Erro:** `409` se role tem usuários ativos

## Regras adicionais

- Editar permissões de roles por quem não é administrador de sistema (ex.: administrador da escola) é limitado a roles **não privilegiadas**; as permissões **adicionadas** e as **removidas** só podem ser as que o próprio chamador possui (anti-escalada; manter inalterada uma permissão que ele não tem é permitido). A role `administrador` (role de sistema global) também não pode ser editada por um administrador da escola, que também não pode conceder `admin-escolas:manage`. Roles são globais entre escolas; só as permissões efetivas variam por escola (ver acima).
- Listagens `GET /api/turnos`, `/api/cursos`, `/api/turmas` e `/api/disciplinas` (usadas pelos filtros do carômetro) aceitam `<r>:manage` **ou** `carometro:view` (`requireQualquerPermissao`). `GET /:id` e todas as escritas continuam exigindo `<r>:manage`.

## Casos de Teste

- [ ] Rota sem `requirePermissao` retorna dados para qualquer usuário autenticado ❌ (não deve existir)
- [ ] `requirePermissao("roles:manage")` com usuário sem essa permissão → 403
- [ ] `requirePermissao("roles:manage")` com administrador → 200
- [ ] Seed cria 14 permissões vinculadas ao role `administrador`
