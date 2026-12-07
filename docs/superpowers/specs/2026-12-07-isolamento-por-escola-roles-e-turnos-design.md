# Design: Isolamento por escola de permissões de roles e de turnos

**Data:** 2026-12-07
**Status:** Abordagem B e escopo (roles + turnos) escolhidos pelo responsável; migração direta (há uma única escola hoje). Este documento aguarda aprovação.
**Tamanho:** projeto (migração, camada de permissões, rotas, tela).

## 1. Intenção e por quê

Hoje `roles`, `roles_permissoes` e `turnos` são tabelas **globais**, sem `escola_id`. Depois do PR #131, o administrador da escola edita permissões de roles comuns (como `coordenador`) e gerencia turnos, e qualquer mudança vale para **todas** as escolas. O responsável quer garantir que cada administrador de escola só aja sobre a própria escola (tenant).

## 2. Objetivos / não-objetivos / anti-objetivos

**Objetivos**
- O administrador da escola concede e revoga permissões de roles **só para a própria escola**, sem alterar a base global nem outras escolas.
- Turnos passam a pertencer a uma escola: cada escola vê e gerencia só os seus.
- Com zero ajustes, o comportamento de permissões é idêntico ao de hoje.

**Não-objetivos**
- Outras tabelas globais (`requerimento_tipos`, `requerimento_assuntos`) e `permissoes`.
- Criar, renomear ou excluir roles por escola (continua só super admin).
- Usuário em várias escolas com permissões diferentes por escola além do que o token já resolve (a escola vem de `req.escolaId`).

**Anti-objetivos**
- Qualquer caminho em que o administrador de uma escola leia ou altere permissões ou turnos de outra.
- Escalada de privilégio: conceder algo que o administrador não tem, ou tocar em role privilegiada.
- Quebrar o que funciona hoje na escola existente (permissões e turnos atuais continuam valendo).

## 3. Abordagens (decididas na conversa)

| Abordagem | Resultado |
|---|---|
| A: só super admin edita roles | descartada (desfaz o pedido original) |
| **B: ajustes por escola sobre a base global** | **escolhida** |
| C: cópia de cada role por escola | descartada (nome único e nomes fixos no código; muito invasiva) |

## 4. Design

### 4.1 Ajustes de permissões por escola
Nova tabela `roles_permissoes_escola`:
`escola_id uuid NOT NULL → escolas(id)`, `role_id uuid → roles(id) ON DELETE CASCADE`, `permissao_id uuid → permissoes(id) ON DELETE CASCADE`, `efeito text NOT NULL CHECK (efeito IN ('conceder','revogar'))`, `criado_por uuid`, `criado_em timestamptz`, `PRIMARY KEY (escola_id, role_id, permissao_id)`. RLS `tenant_isolation` igual às demais tabelas por escola (`escola_id = current_setting('app.current_escola_id')` ou super admin), com índice por `escola_id`. A base (`roles_permissoes`) continua global e só o super admin a edita.

### 4.2 Permissão efetiva
Uma única função `permissoesEfetivas(usuarioId, escolaId?)` em `lib/permissions.ts`. Para cada role do usuário: `(base ∪ conceder da escola) − revogar da escola`; o resultado é a **união** entre as roles do usuário. Sem `escolaId` (super admin sem escola no token) vale só a base. `buscarPermissoes(usuarioId, escolaId?)` passa a delegar a ela; a chave do cache vira `usuarioId:escolaId`. Todo ponto que hoje calcula permissões por conta própria usa a mesma função: `permissions.ts`, `routes/auth.ts` (login e `/me`), `routes/biometria.ts`, `routes/usuarios.ts` e `routes/roles.ts`. `requirePermissao` e `requireQualquerPermissao` passam `req.escolaId`.

### 4.3 Rotas de roles
- `PUT /api/roles/:id/permissoes`:
  - **Super admin** (tem `admin-escolas:manage`): continua editando a **base** global, como hoje.
  - **Administrador da escola** (`roles:manage`, com `req.escolaId`): o corpo é o conjunto efetivo desejado; o servidor calcula `conceder = desejado − base` e `revogar = base − desejado` e **regrava os ajustes dessa escola para a role** (apaga os da escola/role e insere os novos). Nada em `roles_permissoes` é tocado.
  - Travas do administrador da escola: role não editável (nome em `ROLES_PRIVILEGIADOS`, `administrador`, ou que tenha `admin-escolas:manage` na base) → 403; conceder só permissão que ele mesmo tem de forma efetiva, e nunca `admin-escolas:manage` → 403; chave desconhecida → 403; role inexistente → 404. **Revogar**: qualquer permissão da role (o efeito fica restrito à escola) — *minha escolha*.
- `GET /api/roles` e `GET /api/roles/:id`: para o administrador da escola, `permissoes` devolve o conjunto **efetivo** da escola; para o super admin, a base. Role inexistente → 404; roles privilegiadas continuam ocultas ao administrador da escola.
- Auditoria: cada regravação de ajustes chama `registrarAuditoria` (tabela `roles_permissoes_escola`).
- Invalidação do cache: ao gravar ajustes ou a base, `limparCachePermissoes()` (o cache é por processo; o TTL de 60 s continua como rede de segurança).

### 4.4 Turnos por escola
- Migração: `turnos.escola_id uuid NOT NULL → escolas(id)`; backfill com a escola existente (a escola padrão `00000000-0000-0000-0000-000000000001`; se não existir, a única escola; **se houver mais de uma e a padrão não existir, a migração aborta** com mensagem). Troca `UNIQUE(nome)` por `UNIQUE(escola_id, nome)`; índice por `escola_id`; RLS `tenant_isolation`.
- Schema Drizzle (`lib/db/src/schema/turnos.ts`) com `escolaId`; `insertTurnoSchema` omite `escolaId`.
- Rotas (`routes/turnos.ts`): listar, criar, editar, excluir **só dentro da escola** do token; o `INSERT` grava `escola_id = req.escolaId`; sem escola no token → 400 (como `requireTenant`). Segue o padrão de isolamento que `cursos.ts` já usa.
- Quem referencia turno (`turma_turnos`, `disciplina_ofertas`, `matriculas`, `ocorrencias`, importadores `planilha-importar`, `importar-base-alunos`, `importar-professores-seshat`, rotas de turmas/disciplinas/horários/seshat/stats etc.) deve resolver turnos **da escola do usuário**; nenhum turno de outra escola pode ser referenciado. O construtor mapeia cada ponto e confirma que ele já filtra por escola (ou passa a filtrar).
- Escola nova nasce sem turnos; o administrador cria os seus — *minha escolha*.

### 4.5 Front
A tela de roles passa a refletir o conjunto efetivo da escola e ganha o aviso "As alterações valem só para a sua escola". A lista de turnos já vem escopada pela API. Sem mudança de contrato OpenAPI além do que a geração do cliente exigir (construtor decide).

### 4.6 Testes
Em vermelho primeiro: função de permissão efetiva (base, conceder, revogar, união entre roles, sem escola); `PUT` do administrador da escola grava só ajustes e não toca a base (e nunca altera outra escola); super admin continua alterando a base; trava de escalada e de role não editável; isolamento de turnos entre duas escolas (uma não lista, não edita, não exclui e não referencia turno da outra); migração de `turnos` (schema); regressão: sem ajustes, permissões iguais às de hoje.

### 4.7 Decisões tomadas na revisão do design (minhas escolhas)
1. **Super admin e turnos:** segue o padrão que `turmas.ts` já usa. Sem escola no token, o super admin **lista** os turnos de todas as escolas; **criar, editar e excluir** exigem escola no token (senão 400). A política RLS mantém o ramo "super admin".
2. **Base mudando depois:** os ajustes de uma escola ficam como estão. Uma revogação da escola continua valendo mesmo que o super admin recoloque a permissão na base; uma concessão que a base passou a ter, ou uma revogação de algo que saiu da base, fica inofensiva. Sem rotina de limpeza.
3. **Revogar:** qualquer permissão pode ser revogada de uma role editável da escola. O administrador da escola não se tranca para fora porque a role `administrador_escola` (e `administrador`) não é editável por ele.
4. **Checagens por nome de role no código** (por exemplo o escopo do carômetro, que usa os nomes de role) **não** passam pelos ajustes e continuam valendo como hoje. O isolamento e os ajustes cobrem as rotas protegidas por permissão. Converter as checagens por nome fica fora deste projeto.
5. **Primeiros turnos de uma escola:** nenhuma carga automática. Os importadores mantêm o comportamento atual quando o turno não existe, agora procurando só entre os turnos da escola. A criação de escola não semeia turnos.
6. **Ambientes:** só há uma escola hoje; a migração aborta com mensagem clara se encontrar mais de uma escola sem a escola padrão, para ninguém perder dado em silêncio.

## 5. Riscos que o construtor deve checar
- Cada ponto que lê ou calcula permissões usa a função nova (nenhum caminho paralelo com a base global).
- Como as rotas aplicam o isolamento hoje (cláusula explícita por `escola_id` versus RLS com `withTenant`) e se a conexão da aplicação realmente é submetida ao RLS; seguir o mesmo padrão em turnos e na nova tabela.
- Chaves estrangeiras não passam pelo RLS: gravações que recebem `turnoId` precisam validar que o turno é da escola.

## 6. Deixado ao construtor
Nomes de funções auxiliares e arquivos de teste; formato exato dos erros além de 403/404/400 acima; se a lista de roles mostra a base ao lado do efetivo (opcional); ordem das tarefas.
