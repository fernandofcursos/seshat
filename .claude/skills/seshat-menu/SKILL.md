# Skill: Menu lateral — Grupos e Permissões

## Arquivos

- `artifacts/seshat/src/components/navegacao/use-nav-groups.tsx` — hook `useNavGroups()`: grupos, permissões, `portalHomeUrl`, `isPortalOnlyUser`, `isActive` (fonte única do menu)
- `artifacts/seshat/src/components/vidro/dock-config.ts` — atalhos do dock por perfil (`ORDEM_ATALHOS`, `CORES_DOCK`, `montarAtalhos`)
- `artifacts/seshat/src/components/layout.tsx` — moldura: barra superior (busca Ctrl K, menu do usuário), dock e "Todos os módulos"

## Como o menu aparece (visual Vidro + Dock)

Não há mais sidebar nem menu inferior, e todas as telas renderizam direto sobre a aurora (área de vidro, `data-vd-area="vidro"` em `<html>`, via `useAreaVidro` em `src/lib/area-vidro.ts`; alto contraste desliga o vidro). Uma rota nova de `src/App.tsx` precisa ser registrada em `MIGRACAO` (`src/components/vidro/migracao.ts`) para entrar na verificação de cores fixas.

Os grupos de `useNavGroups()` são exibidos em três lugares:

- **Dock** (rodapé fixo): Início + até 5 atalhos na ordem de `ORDEM_ATALHOS[<perfil ativo>]` (cai em `padrao`), só com rotas que o usuário acessa; o perfil ativo é o `nome` de `user.allRoles` com `id === user.activeRoleId` (senão `roles[0]`)
- **"Todos os módulos"** (último botão do dock): diálogo com todos os grupos e subgrupos, com filtro por nome
- **Busca Ctrl K** (barra superior): mesma lista, filtrada sem acento; Enter abre a tela

Itens repetidos (mesmo `href` em grupos diferentes, ou `/importar` várias vezes) usam `chaveItem(grupo, subgrupo, item)` como key/value — nunca o `href`.

## Regra geral

Cada item de menu controla sua própria visibilidade via `hasAny("<recurso>:<acao>")`.
Nunca usar um flag genérico compartilhado para esconder/mostrar itens individuais —
cada item tem sua permissão granular.

As permissões que o front recebe (`useHasPermission`/`hasAny`) são as **efetivas da escola do usuário**: `(base ∪ conceder) − revogar` por role, unidas entre roles (tabela `roles_permissoes_escola`). Um administrador da escola pode ajustar isso em Roles & Permissões, só para a própria escola.

## Variáveis de permissão (ordem de declaração)

```typescript
// Roles especiais (devem vir primeiro — usadas em outras vars)
const isEstudante      = (user?.roles ?? []).includes("estudante");
const isPaiResponsavel = (user?.roles ?? []).includes("pai_responsavel");
const isAdmin          = hasAny("usuarios:manage", "roles:manage");

// Grupo Modulação — permissões granulares
const canManageCursos      = hasAny("cursos:manage");
const canManageTurnos      = hasAny("turnos:manage");
const canManageTurmas      = hasAny("turmas:manage");
const canManageDisciplinas = hasAny("disciplinas:manage");
const canManageHorarios    = hasAny("horarios:manage");
const canManageCalendario  = hasAny("calendario:manage");
// Grupo Modulação aparece se ao menos um dos três base tem permissão:
const canManageGeral = canManageCursos || canManageTurnos || canManageTurmas;

// Outros grupos
const canImport             = hasAny("import:execute");
const canManageUsuarios     = hasAny("usuarios:manage");
const canManageRoles        = hasAny("roles:manage");
const canViewCarometro      = hasAny("carometro:view") && !isEstudante && !isPaiResponsavel;
const canViewEstudantes     = hasAny("estudantes:view", "estudantes:manage");
const canManageEstudantes   = hasAny("estudantes:manage");
const canManageCarteiras    = hasAny("estudantes:manage");
const canViewOcorrencias    = hasAny("ocorrencias:view", "ocorrencias:create");
const canManageTiposOcorrencias = hasAny("tipos-ocorrencias:manage");
```

## Item fixo: Início

Primeiro botão do dock, disponível para **todos os perfis** (sem guard de permissão):

```tsx
montarAtalhos({ groups, inicioHref: isPortalOnlyUser ? portalHomeUrl : "/", perfil: perfilAtivo })
```

- Ícone: `Home` (lucide-react)
- Destino: `portalHomeUrl` para quem só tem papel de portal (`/portal`, `/portal-professor`, ...); `/` (Dashboard) para admin/super-admin, mesmo que também tenham papel de portal
- Ativo: `isActive(href)` (`/` só quando `location === "/"`)
- Visível: sempre, independente de perfil ou permissão

## Estrutura de grupos do menu

### Carômetro
- Permissão: `canViewCarometro` = `carometro:view` AND NOT (estudante | pai_responsavel)
- Itens: Carômetro geral + subgrupos por cargo; "Lista de estudantes" (`/estudantes`, `GraduationCap`) só com `canViewEstudantes`
- API: as listagens `GET /api/turnos`, `/api/cursos`, `/api/turmas` e `/api/disciplinas` (filtros do carômetro) aceitam `<r>:manage` **ou** `carometro:view`; detalhe e escrita seguem só com `<r>:manage`

### Administração
- Permissão: `canManageUsuarios` OR `canManageRoles`
- Itens: Roles & Permissões (`roles:manage`), Usuários (`usuarios:manage`), Diagnóstico de E-mail (`usuarios:manage`)

### Modulação
- Permissão de grupo: `canManageGeral` = `cursos:manage` | `turnos:manage` | `turmas:manage`
- Itens (cada um com permissão própria):

| Item | Permissão |
|---|---|
| Cursos | `cursos:manage` |
| Turnos | `turnos:manage` |
| Turmas | `turmas:manage` |
| Disciplinas | `disciplinas:manage` |
| Quadro de Horários | `horarios:manage` |
| Calendário Escolar | `calendario:manage` |

### Enturmação
- Permissão: `estudantes:manage`
- Itens: Estudantes, Carteiras e Cartões

### Ocorrências
- Permissão: `ocorrencias:view` | `ocorrencias:create` | `tipos-ocorrencias:manage`
- Itens: Tipos de Ocorrência, Textos Padrão, Relatório de Ocorrências

### Privacidade & Segurança
- Sem permissão de grupo (visível para todos autenticados)
- Itens: LGPD, Acessos & Permissões, Log de Auditoria, ISO 27001

## Migration de permissões

`scripts/migrate-permissoes-modulacao.sql` — insere todas as permissões do grupo Modulação:

```sql
INSERT INTO permissoes (recurso, acao)
VALUES
  ('cursos',     'manage'),
  ('turnos',     'manage'),
  ('turmas',     'manage'),
  ('disciplinas','manage'),
  ('horarios',   'manage'),
  ('calendario', 'manage')
ON CONFLICT (recurso, acao) DO NOTHING;
```

## Ícones usados (lucide-react)

| Item | Ícone |
|---|---|
| Modulação (grupo) | `Layers` |
| Cursos | `BookOpen` |
| Turnos | `Clock` |
| Turmas | `Building` |
| Disciplinas | `GraduationCap` |
| Quadro de Horários | `CalendarDays` |
| Calendário Escolar | `CalendarRange` |

## Anti-padrões

- ❌ `nav("Cursos", "/cursos", BookOpen)` sem guard — sempre visível independente de permissão
- ❌ `canManageGeral` como único guard para itens individuais dentro do grupo
- ✅ Cada item: `...(canManageCursos ? [nav(...)] : [])`
