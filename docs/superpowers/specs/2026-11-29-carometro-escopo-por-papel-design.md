# Design: Carômetro com escopo por papel e carrossel na main

**Data:** 2026-11-29
**Status:** Aprovado pelo responsável ("segue", sobre a lista de 4 passos); decisão do §5.6 é minha, para ele revisar.

## 1. Intenção

O carrossel do carômetro foi implementado (branch `claude/lucid-dijkstra-ar1ghf`, 10 commits de 28/11) mas nunca foi mesclado; por isso ninguém o vê. Ao revisar, o carômetro também não cumpre as regras de acesso do responsável.

## 2. Regras (do responsável)

1. **Professor:** vê só as turmas e turnos a que está vinculado.
2. **Coordenador:** começa vendo só o(s) curso(s) a que está vinculado; os demais cursos ficam como opção.
3. **Equipe gestora, SOE, AEE, SR e secretaria:** veem todos os carômetros, com filtros.
4. **Estudantes e pais/responsáveis:** não acessam o carômetro.
5. A página segue como hoje, com fotos 3x4. O carrossel faz parte dela.

## 3. Objetivos / não-objetivos / anti-objetivos

**Objetivos:** regras 1–4 aplicadas **no servidor** (o front só reflete); carrossel na `main`.
**Não-objetivos:** `GET /api/estudantes` e o widget "Carômetro · turma" do painel do professor (também sem escopo; ficam como pendência); permissões de ocorrências por estudante.
**Anti-objetivos:** esconder só no front; travar quem hoje usa o carômetro legitimamente (papéis personalizados).

## 4. Abordagens

| # | Abordagem | Trade-off |
|---|---|---|
| A | Só esconder no front (menu/rota) | Rápido, mas a API segue aberta a estudante/responsável |
| **B** | **Escopo resolvido no servidor por papel + front guiado por ele** | Mais código; é a única que cumpre a regra 4 e protege dado de menores |
| C | Uma permissão nova por perfil (`carometro:view-todos`, `…-proprios`) | Flexível, mas exige reatribuir permissões em todas as escolas |

**Escolhida: B.**

## 5. Design

### 5.1 Escopo (`lib/escopo-carometro.ts`)
`resolverEscopo(repo, usuarioId, escolaId)` → `{ tipo: "bloqueado" | "total" | "coordenador" | "professor", cursoIds: string[], turmaTurnos: {turmaId, turnoId}[] }`. Prioridade:
1. **total** se tem algum papel de acesso total — `administrador`, `administrador_escola`, `equipe_gestora`, `secretaria`, `soe`, `aee`, `supervisao_pedagogica`, `administracao`, `educador` — **ou** permissão `usuarios:manage`/`roles:manage` **ou** permissão de recurso `soe`, `aee`, `eeaa`, `sala_recursos`.
2. **coordenador** se tem o papel `coordenador`: `cursoIds` = `coordenador_cursos`.
3. **professor** se tem o papel `professor`: `turmaTurnos` (§5.2).
4. **bloqueado** se tem `estudante` ou `pai_responsavel` (e nenhum dos acima).
5. Qualquer outro com `carometro:view` (papel personalizado): **total** (compatibilidade).

### 5.2 Vínculo do professor
Pares (turma, turno): se o professor tem servidor ligado com `servidor_vinculos`, usa exatamente esses (turma + turno da oferta); senão, legado: turmas do curso de cada oferta em `usuario_disciplinas` cujo turno (`turma_turnos`) é o turno da oferta.

### 5.3 API
- `GET /api/carometro/escopo` → `{ tipo, cursoIds }` (403 se bloqueado).
- `GET /api/carometro`: bloqueado → 403; professor → resultado restrito aos pares (turma, turno) ∩ filtros; coordenador/total → como hoje. O filtro `cursoId` passa a aceitar uma lista de UUIDs separada por vírgulas ("Meus cursos"), sem mudar o contrato OpenAPI/cliente gerado. Erro 500 com mensagem fixa.

### 5.4 Permissões
Migração tira `carometro:view` de `estudante` e `pai_responsavel`; seeds idem. O servidor nega mesmo assim (defesa em profundidade).

### 5.5 Front
- Rota `/carometro` redireciona estudante/responsável.
- Coordenador: o filtro de curso ganha "Meus cursos" (padrão), "Todos os cursos" e cada curso.
- Professor: as opções de turno/curso/turma vêm dos dados devolvidos (não das listas globais).
- Carrossel: como já implementado, sobre os estudantes recebidos.

### 5.6 Decisão minha: ocorrências no carrossel
O slide mostra ocorrências a quem tem `ocorrencias:view`, só dos estudantes do escopo (a lista já vem do servidor com escopo). O design original deixava isso "pendente de revisão".

## 6. Deixado ao implementador
Nomes de colunas/arquivos, textos dos filtros, ordem das opções.
