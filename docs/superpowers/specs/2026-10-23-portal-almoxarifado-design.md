# Portal Almoxarifado — Design Spec

**Data:** 2026-10-23  
**Status:** Aprovado — pronto para implementação

## 1. Visão Geral

Sistema de gestão de estoque escolar integrado ao Seshat. Permite que professores, secretaria, gestão e coordenação façam solicitações de materiais, com fluxo completo de aprovação, separação, entrega e devolução. O perfil `almoxarifado` tem controle total sobre catálogo, estoque e aprovações.

### Perfis

| Perfil | Permissão | Acesso |
|---|---|---|
| `almoxarifado` | `almoxarifado:manage` | Controle total |
| `professor` | `almoxarifado:solicitar` | Criar e acompanhar próprias solicitações |
| `secretaria` | `almoxarifado:solicitar` | Criar e acompanhar próprias solicitações |
| `gestao` | `almoxarifado:solicitar` | Criar e acompanhar próprias solicitações |
| `coordenacao` | `almoxarifado:solicitar` | Criar e acompanhar próprias solicitações |

---

## 2. Tipos de Item

| Tipo | Comportamento |
|---|---|
| `consumivel` | Entregue e consumido — sem devolução. Fluxo: `submetida → aprovada → em_separacao → atendida` |
| `emprestavel` | Emprestado com prazo — deve ser devolvido. Fluxo: `submetida → aprovada → em_separacao → retirado → devolvido \| atrasado → devolvido \| extraviado` |

Uma solicitação pode conter itens dos dois tipos simultaneamente.

---

## 3. Banco de Dados

### 3.1 `almoxarifado_categorias`

```sql
id          uuid PK
nome        varchar(100) NOT NULL UNIQUE
descricao   text
ativo       boolean DEFAULT true
criado_em   timestamptz DEFAULT now()
```

### 3.2 `almoxarifado_fornecedores`

```sql
id          uuid PK
nome        varchar(150) NOT NULL
cnpj        varchar(14)
contato     varchar(100)
ativo       boolean DEFAULT true
criado_em   timestamptz DEFAULT now()
```

### 3.3 `almoxarifado_itens`

```sql
id                    uuid PK
categoria_id          uuid FK → almoxarifado_categorias (SET NULL)
nome                  varchar(150) NOT NULL
descricao             text
unidade_medida        varchar(20) NOT NULL  -- "unidade", "resma", "caixa", etc.
tipo                  varchar(20) NOT NULL CHECK (tipo IN ('consumivel', 'emprestavel'))
prazo_padrao_dias     integer               -- só para emprestavel; NULL = sem prazo
estoque_minimo        numeric(10,2) DEFAULT 0
ponto_reposicao       numeric(10,2) DEFAULT 0
controla_lote         boolean DEFAULT false
ativo                 boolean DEFAULT true
criado_em             timestamptz DEFAULT now()
atualizado_em         timestamptz DEFAULT now()
```

### 3.4 `almoxarifado_saldos`

Projeção atualizada atomicamente junto com cada movimento. Fonte de leitura rápida para consultas de disponibilidade e concorrência (SELECT FOR UPDATE).

```sql
item_id               uuid PK FK → almoxarifado_itens (CASCADE)
quantidade_fisica     numeric(10,2) DEFAULT 0 CHECK (quantidade_fisica >= 0)
quantidade_reservada  numeric(10,2) DEFAULT 0 CHECK (quantidade_reservada >= 0)
-- quantidade_disponivel = quantidade_fisica - quantidade_reservada (derivada em query)
atualizado_em         timestamptz DEFAULT now()
```

**Regra:** nenhum movimento pode produzir `quantidade_fisica < 0`. Verificado com `SELECT FOR UPDATE` na mesma transação.

### 3.5 `almoxarifado_movimentos`

Livro de movimentações — imutável após confirmação. Correções geram estorno vinculado.

```sql
id                uuid PK
item_id           uuid FK → almoxarifado_itens (RESTRICT)
tipo              varchar(20) NOT NULL CHECK (tipo IN ('entrada', 'saida', 'ajuste', 'estorno'))
quantidade        numeric(10,2) NOT NULL CHECK (quantidade > 0)
motivo            varchar(60) NOT NULL  -- "recebimento", "entrega", "devolucao", "extravio", "ajuste_inventario", "ajuste_manual"
referencia_tipo   varchar(30)           -- "solicitacao", "emprestimo", "manual"
referencia_id     uuid                  -- FK lógica para a tabela referenciada
lote              varchar(60)
validade          date
fornecedor_id     uuid FK → almoxarifado_fornecedores (SET NULL)
estorno_de_id     uuid FK → almoxarifado_movimentos (SET NULL)  -- preenchido no estorno
idempotencia_key  varchar(100) UNIQUE   -- previne duplicatas por reenvio
registrado_por_id uuid FK → usuarios (RESTRICT)
observacao        text
criado_em         timestamptz DEFAULT now()
```

**Regra:** movimentos com `referencia_tipo = 'solicitacao'` ou `'emprestimo'` não podem ser estornados manualmente — apenas pelo sistema ao cancelar/extraviar.

### 3.6 `almoxarifado_solicitacoes`

```sql
id              uuid PK
solicitante_id  uuid FK → usuarios (RESTRICT)
status          varchar(30) NOT NULL DEFAULT 'rascunho'
                CHECK (status IN ('rascunho','submetida','aprovada','rejeitada',
                                  'em_separacao','atendida','parcialmente_atendida','cancelada'))
observacao      text                  -- preenchida pelo solicitante
parecer         text                  -- preenchido pelo almoxarifado ao rejeitar
aprovado_por_id uuid FK → usuarios (SET NULL)
aprovado_em     timestamptz
criado_em       timestamptz DEFAULT now()
atualizado_em   timestamptz DEFAULT now()
```

**Transições válidas:**

```
rascunho → submetida          (solicitante: submeter)
submetida → aprovada          (manage: aprovar)
submetida → rejeitada         (manage: rejeitar — parecer obrigatório)
submetida → cancelada         (solicitante ou manage)
aprovada  → em_separacao      (manage: iniciar separação)
aprovada  → cancelada         (manage — libera reservas)
em_separacao → atendida       (manage: confirmar entrega integral)
em_separacao → parcialmente_atendida  (manage: entrega parcial)
parcialmente_atendida → atendida      (manage: entrega do restante)
```

### 3.7 `almoxarifado_solicitacao_itens`

```sql
id                    uuid PK
solicitacao_id        uuid FK → almoxarifado_solicitacoes (CASCADE)
item_id               uuid FK → almoxarifado_itens (RESTRICT)
quantidade_solicitada numeric(10,2) NOT NULL CHECK (quantidade_solicitada > 0)
quantidade_aprovada   numeric(10,2)          -- preenchida ao aprovar
observacao_item       text
```

### 3.8 `almoxarifado_reservas`

Criada ao aprovar a solicitação; removida ao entregar ou cancelar.

```sql
id             uuid PK
solicitacao_id uuid FK → almoxarifado_solicitacoes (CASCADE)
item_id        uuid FK → almoxarifado_itens (RESTRICT)
quantidade     numeric(10,2) NOT NULL
criado_em      timestamptz DEFAULT now()

UNIQUE (solicitacao_id, item_id)
```

**Invariante:** `SUM(almoxarifado_reservas.quantidade) = almoxarifado_saldos.quantidade_reservada` para cada item.

### 3.9 `almoxarifado_emprestimos`

Criado automaticamente ao separar itens `emprestavel`.

```sql
id                       uuid PK
solicitacao_item_id      uuid FK → almoxarifado_solicitacao_itens (RESTRICT)
data_prazo_devolucao     date NOT NULL   -- prazo_padrao_dias ou ajustado ao aprovar
data_retirada            timestamptz
data_devolucao           timestamptz
status                   varchar(20) NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente','retirado','atrasado','devolvido','extraviado'))
registrado_por_id        uuid FK → usuarios (SET NULL)
observacao               text
criado_em                timestamptz DEFAULT now()
atualizado_em            timestamptz DEFAULT now()
```

**Detecção de atraso:** on-demand na API — ao buscar empréstimos com `status = 'retirado'` e `data_prazo_devolucao < now()`, o sistema atualiza para `atrasado` na mesma query (UPDATE + retorno), e dispara notificação se ainda não enviada (flag ou controle por data).

---

## 4. APIs

Base: `/api/almoxarifado/`

### 4.1 Catálogo — `almoxarifado:manage`

| Método | Rota | Ação |
|---|---|---|
| GET | `/categorias` | Listar categorias |
| POST | `/categorias` | Criar categoria |
| PUT | `/categorias/:id` | Editar categoria |
| GET | `/fornecedores` | Listar fornecedores |
| POST | `/fornecedores` | Criar fornecedor |
| PUT | `/fornecedores/:id` | Editar fornecedor |
| GET | `/itens` | Listar itens com saldo atual |
| POST | `/itens` | Criar item (cria registro em `almoxarifado_saldos` com zeros) |
| PUT | `/itens/:id` | Editar item |
| PUT | `/itens/:id/inativar` | Inativar (soft delete) |

### 4.2 Estoque — `almoxarifado:manage`

| Método | Rota | Ação |
|---|---|---|
| GET | `/saldos` | Posição atual — físico, reservado, disponível, alertas |
| POST | `/movimentos` | Lançar entrada/ajuste manual (com `idempotencia_key`) |
| GET | `/movimentos` | Histórico com filtros (item, tipo, período, motivo) |
| POST | `/movimentos/:id/estornar` | Criar estorno vinculado |
| GET | `/emprestimos` | Listar empréstimos (detecta atrasos on-demand) |
| PUT | `/emprestimos/:id/retirar` | Registrar retirada física |
| PUT | `/emprestimos/:id/devolver` | Registrar devolução + movimento `entrada` |
| PUT | `/emprestimos/:id/extraviar` | Marcar extraviado + movimento `saida` (motivo: extravio) |

### 4.3 Solicitações — acesso misto

| Método | Rota | Permissão | Ação |
|---|---|---|---|
| GET | `/solicitacoes` | manage: todas; solicitar: próprias | Listar |
| POST | `/solicitacoes` | solicitar | Criar rascunho |
| GET | `/solicitacoes/:id` | manage ou dono | Detalhe |
| PUT | `/solicitacoes/:id/submeter` | dono | Submeter para análise |
| PUT | `/solicitacoes/:id/cancelar` | dono ou manage | Cancelar + liberar reserva |
| PUT | `/solicitacoes/:id/aprovar` | manage | Aprovar + criar reservas + ajustar prazo empréstimo |
| PUT | `/solicitacoes/:id/rejeitar` | manage | Rejeitar (parecer obrigatório) |
| PUT | `/solicitacoes/:id/separar` | manage | Marcar `em_separacao` |
| PUT | `/solicitacoes/:id/entregar` | manage | Confirmar entrega + gerar movimentos `saida` + liberar reservas |

### 4.4 Portal do Solicitante

| Método | Rota | Ação |
|---|---|---|
| GET | `/portal-almoxarifado/me` | Minhas solicitações com status |
| GET | `/portal-almoxarifado/catalogo` | Itens disponíveis (saldo > 0, ativo) |

---

## 5. UI

### 5.1 Portal do Solicitante — `/portal-almoxarifado`

Visível para: `professor`, `secretaria`, `gestao`, `coordenacao` (`almoxarifado:solicitar`).

**Abas:**
- **Minhas Solicitações** — lista com badge de status colorido; botão Cancelar em `rascunho`/`submetida`; link para detalhe
- **Nova Solicitação** — wizard 2 steps:
  - Step 1: busca + seleção de itens do catálogo com quantidade (filtro por categoria/tipo)
  - Step 2: revisão dos itens + observação + botão "Salvar Rascunho" ou "Submeter"
- **Detalhe** — timeline de status + tabela de itens (solicitado vs. aprovado) + prazo de devolução se empréstimo

### 5.2 Dashboard — `/almoxarifado`

Visível para: `almoxarifado:manage`.

**KPIs (topo):**
- Solicitações pendentes de aprovação
- Empréstimos em atraso (badge vermelho se > 0)
- Itens com estoque abaixo do mínimo
- Solicitações em separação

**Listas:**
- Empréstimos em atraso (nome, item, dias em atraso, botão Devolver/Extraviar)
- Solicitações pendentes (nome, data, itens resumidos, botão Aprovar/Rejeitar)

### 5.3 Solicitações — `/almoxarifado/solicitacoes`

Abas: **Pendentes** | **Em Separação** | **Histórico**

- Cada card/linha: solicitante, data, resumo de itens, badge de status
- Ações inline: Aprovar / Rejeitar / Separar / Entregar
- Modal de aprovação: ajustar `quantidade_aprovada` por item + ajustar prazo de empréstimo

### 5.4 Catálogo — `/almoxarifado/itens`

- Lista com badge: `OK` (verde) / `Baixo` (amarelo, abaixo do mínimo) / `Zerado` (vermelho)
- Filtro por categoria e tipo
- CRUD completo via dialog
- Botão "Lançar Entrada" (recebimento de fornecedor) abre modal de movimento

### 5.5 Movimentos — `/almoxarifado/movimentos`

- Tabela com filtros: item, tipo, período, motivo, responsável
- Linha de estorno vinculada ao original (indicador visual)
- Botão "Lançar Entrada Manual"

### 5.6 Empréstimos — `/almoxarifado/emprestimos`

- Abas: **Em Aberto** | **Atrasados** | **Concluídos**
- Badge de dias em atraso
- Ações: Devolver / Extraviar

---

## 6. Notificações

| Evento | Quem recebe | Canal |
|---|---|---|
| Solicitação aprovada | Solicitante | Toast Seshat + e-mail |
| Solicitação rejeitada | Solicitante | Toast Seshat + e-mail (inclui parecer) |
| Solicitação em separação | Solicitante | Toast Seshat + e-mail |
| Empréstimo atrasado detectado | Solicitante | Toast Seshat + e-mail |
| Empréstimo atrasado detectado | Almoxarifado | Badge vermelho no dashboard |
| Estoque abaixo do mínimo (após saída) | Almoxarifado | Toast no dashboard |

Notificações de atraso: disparadas on-demand na primeira detecção. Campo `notificacao_atraso_em` no `almoxarifado_emprestimos` evita reenvio repetido.

---

## 7. Regras de Negócio

| Regra | Implementação |
|---|---|
| Saldo não pode ser negativo | `CHECK (quantidade_fisica >= 0)` + `SELECT FOR UPDATE` na transação |
| Movimento confirmado é imutável | Estorno gera novo registro vinculado via `estorno_de_id` |
| Duplicatas por reenvio | `UNIQUE (idempotencia_key)` em `almoxarifado_movimentos` |
| Reserva ao aprovar | `INSERT almoxarifado_reservas` + `UPDATE saldos.quantidade_reservada` na mesma transação |
| Liberação de reserva ao entregar/cancelar | `DELETE reservas` + `UPDATE saldos` na mesma transação |
| Prazo de devolução | `prazo_padrao_dias` no item; almoxarifado pode ajustar ao aprovar |
| Atrasado detectado on-demand | API atualiza `emprestimos.status` e dispara notificação na primeira detecção |
| Item inativado preserva histórico | `ativo = false`, sem DELETE |

---

## 8. Migração SQL

Arquivo: `scripts/migrate-almoxarifado.sql`

Ordem de criação:
1. `almoxarifado_categorias`
2. `almoxarifado_fornecedores`
3. `almoxarifado_itens`
4. `almoxarifado_saldos`
5. `almoxarifado_movimentos`
6. `almoxarifado_solicitacoes`
7. `almoxarifado_solicitacao_itens`
8. `almoxarifado_reservas`
9. `almoxarifado_emprestimos`
10. Permissões: `INSERT INTO permissoes (recurso, acao) VALUES ('almoxarifado', 'manage'), ('almoxarifado', 'solicitar') ON CONFLICT DO NOTHING`
11. Role: `INSERT INTO roles (nome, descricao) VALUES ('almoxarifado', 'Almoxarifado — gestão de estoque') ON CONFLICT (nome) DO NOTHING`
12. Atribuir `almoxarifado:manage` ao role `almoxarifado`
13. Atribuir `almoxarifado:solicitar` aos roles `professor`, `secretaria`, `gestao`, `coordenacao`

---

## 9. Arquivos a Criar/Modificar

| Arquivo | Ação |
|---|---|
| `scripts/migrate-almoxarifado.sql` | CRIAR — DDL completo + seed de permissões |
| `lib/db/src/schema/almoxarifado.ts` | CRIAR — todos os schemas Drizzle + tipos Zod |
| `lib/db/src/schema/index.ts` | MODIFICAR — exportar `almoxarifado` |
| `artifacts/api-server/src/routes/almoxarifado.ts` | CRIAR — todas as rotas |
| `artifacts/api-server/src/routes/portal-almoxarifado.ts` | CRIAR — rotas do portal solicitante |
| `artifacts/api-server/src/index.ts` | MODIFICAR — registrar rotas |
| `artifacts/seshat/src/pages/portal-almoxarifado/index.tsx` | CRIAR — portal do solicitante |
| `artifacts/seshat/src/pages/almoxarifado/index.tsx` | CRIAR — dashboard |
| `artifacts/seshat/src/pages/almoxarifado/solicitacoes.tsx` | CRIAR — gestão de solicitações |
| `artifacts/seshat/src/pages/almoxarifado/itens.tsx` | CRIAR — catálogo |
| `artifacts/seshat/src/pages/almoxarifado/movimentos.tsx` | CRIAR — histórico de movimentos |
| `artifacts/seshat/src/pages/almoxarifado/emprestimos.tsx` | CRIAR — gestão de empréstimos |
| `artifacts/seshat/src/App.tsx` | MODIFICAR — 7 novas rotas |
| `artifacts/seshat/src/components/layout.tsx` | MODIFICAR — 2 novos grupos no menu |
