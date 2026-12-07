# Design: Permissões de roles pelo administrador da escola e filtros do carômetro

**Data:** 2026-12-07
**Status:** Abordagens aprovadas pelo responsável ("A + A, pode seguir"); este documento aguarda aprovação.
**Tamanho:** mudança pequena (só API, sem migração).

## 1. Intenção

1. O administrador da escola recebe "Permissão negada" ao salvar as permissões de uma role, porque `PUT /api/roles/:id/permissoes` exige `admin-escolas:manage` (só super admin) além de `roles:manage`.
2. Quem tem `carometro:view` recebe 403 nos filtros do carômetro (turnos, cursos, turmas, disciplinas), porque os `GET` de listagem exigem `<recurso>:manage`.

## 2. Objetivos / não-objetivos / anti-objetivos

**Objetivos**
- Administrador da escola edita permissões de roles **não privilegiadas**.
- Quem tem `carometro:view` lista turnos, cursos, turmas e disciplinas (somente leitura).

**Não-objetivos**
- Criar, renomear e excluir role continuam só do super admin.
- Escrita (`POST`/`PUT`/`DELETE`) de turnos, cursos, turmas e disciplinas continua exigindo `manage`.
- Sem migração e sem permissões novas.

**Anti-objetivos**
- Escalada de privilégio: um administrador de escola não pode dar a uma role (nem a si mesmo) algo que ele não tem.
- Liberar qualquer coisa a quem **não** tem `carometro:view` nem `manage`.

## 3. Abordagens

| Parte | Escolhida | Descartadas |
|---|---|---|
| Roles | **A**: checagem no código em `PUT /:id/permissoes` | B: permissão nova `roles:permissoes` (migração e reatribuição por escola) |
| Filtros | **A**: `GET` aceita `manage` **ou** `carometro:view` | B: rotas novas `/carometro/filtros` (duplica consultas, mexe no front e no OpenAPI); C: permissões `*:view` (migração) |

## 4. Design

### 4.1 `requireQualquerPermissao(...chaves)` (`lib/permissions.ts`)
Middleware novo, irmão de `requirePermissao`: 401 sem usuário, 403 `"Permissão negada"` se o usuário não tem **nenhuma** das chaves, 500 em erro de banco. Usa `buscarPermissoes` (cache existente).

### 4.2 Roles (`routes/roles.ts`, `PUT /:id/permissoes`)
O middleware passa a ser só `requirePermissao("roles:manage")`. No handler, quem tem `admin-escolas:manage` (super admin) mantém o comportamento atual. Quem não tem:
1. Role-alvo inexistente → 404.
2. Role-alvo privilegiada → 403. Privilegiada = nome em `ROLES_PRIVILEGIADOS` ou que tenha `admin-escolas:manage` (mesma definição de `/disponiveis`).
3. Alguma chave **adicionada** (pedida e que a role ainda não tem) é `admin-escolas:manage` ou não está entre as permissões do chamador → 403 com mensagem clara. Só as adicionadas contam: manter ou remover uma permissão que o chamador não tem é permitido, senão a tela (que reenvia o conjunto completo) falharia em roles que já têm permissões além das dele. *(Refinamento do construtor/plano.)*

Respostas e auditoria iguais às atuais. `POST`, `PUT /:id` e `DELETE` ficam como estão.

### 4.3 Filtros do carômetro
Nos `GET /` (listagem) de `turnos.ts`, `cursos.ts`, `turmas.ts` e `disciplinas.ts`, trocar `requirePermissao("<r>:manage")` por `requireQualquerPermissao("<r>:manage", "carometro:view")`. `GET /:id` e escritas não mudam. O escopo por papel do carômetro (`GET /api/carometro`) segue limitando os dados dos estudantes; estas listagens devolvem só catálogo (nomes de curso, turno, turma, disciplina).

### 4.4 Testes (primeiro, em vermelho)
- `requireQualquerPermissao`: 401, 403, passa com uma das chaves.
- Roles: admin escola salva role comum (200); role privilegiada (403); pedir `admin-escolas:manage` (403); pedir permissão que não tem (403); super admin mantém tudo (200).
- Filtros: usuário só com `carometro:view` lista as quatro (200); sem `carometro:view` nem `manage` (403); `POST` com só `carometro:view` (403).

### 4.5 Doc
Atualizar `.claude/skills/seshat-menu` (ou o skill de RBAC/spec `rbac.md`) com a regra nova.

## 5. Deixado ao construtor
Mensagens exatas de erro, nome do helper de teste e se o front deve mostrar o motivo do 403 ao salvar (hoje mostra só "Erro ao salvar permissões"; **minha escolha**: exibir a mensagem do servidor, pois é uma linha).
