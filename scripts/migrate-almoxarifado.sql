-- scripts/migrate-almoxarifado.sql

CREATE TABLE IF NOT EXISTS almoxarifado_categorias (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        varchar(100) NOT NULL UNIQUE,
  descricao   text,
  ativo       boolean     NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_fornecedores (
  id       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome     varchar(150) NOT NULL,
  cnpj     varchar(14),
  contato  varchar(100),
  ativo    boolean     NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_itens (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id      uuid        REFERENCES almoxarifado_categorias(id) ON DELETE SET NULL,
  nome              varchar(150) NOT NULL,
  descricao         text,
  unidade_medida    varchar(20)  NOT NULL,
  tipo              varchar(20)  NOT NULL CHECK (tipo IN ('consumivel','emprestavel')),
  prazo_padrao_dias integer,
  estoque_minimo    numeric(10,2) NOT NULL DEFAULT 0,
  ponto_reposicao   numeric(10,2) NOT NULL DEFAULT 0,
  controla_lote     boolean      NOT NULL DEFAULT false,
  ativo             boolean      NOT NULL DEFAULT true,
  criado_em         timestamptz  NOT NULL DEFAULT now(),
  atualizado_em     timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_saldos (
  item_id               uuid         PRIMARY KEY REFERENCES almoxarifado_itens(id) ON DELETE CASCADE,
  quantidade_fisica     numeric(10,2) NOT NULL DEFAULT 0 CHECK (quantidade_fisica >= 0),
  quantidade_reservada  numeric(10,2) NOT NULL DEFAULT 0 CHECK (quantidade_reservada >= 0),
  atualizado_em         timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_movimentos (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id          uuid        NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  tipo             varchar(20)  NOT NULL CHECK (tipo IN ('entrada','saida','ajuste','estorno')),
  quantidade       numeric(10,2) NOT NULL CHECK (quantidade > 0),
  motivo           varchar(60)  NOT NULL,
  referencia_tipo  varchar(30),
  referencia_id    uuid,
  lote             varchar(60),
  validade         date,
  fornecedor_id    uuid        REFERENCES almoxarifado_fornecedores(id) ON DELETE SET NULL,
  estorno_de_id    uuid        REFERENCES almoxarifado_movimentos(id) ON DELETE SET NULL,
  idempotencia_key varchar(100) UNIQUE,
  registrado_por_id uuid       NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  observacao       text,
  criado_em        timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_solicitacoes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitante_id uuid        NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  status         varchar(30)  NOT NULL DEFAULT 'rascunho'
                 CHECK (status IN ('rascunho','submetida','aprovada','rejeitada',
                                   'em_separacao','atendida','parcialmente_atendida','cancelada')),
  observacao     text,
  parecer        text,
  aprovado_por_id uuid       REFERENCES usuarios(id) ON DELETE SET NULL,
  aprovado_em    timestamptz,
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  atualizado_em  timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almoxarifado_solicitacao_itens (
  id                    uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id        uuid         NOT NULL REFERENCES almoxarifado_solicitacoes(id) ON DELETE CASCADE,
  item_id               uuid         NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  quantidade_solicitada numeric(10,2) NOT NULL CHECK (quantidade_solicitada > 0),
  quantidade_aprovada   numeric(10,2),
  observacao_item       text
);

CREATE TABLE IF NOT EXISTS almoxarifado_reservas (
  id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_id uuid         NOT NULL REFERENCES almoxarifado_solicitacoes(id) ON DELETE CASCADE,
  item_id        uuid         NOT NULL REFERENCES almoxarifado_itens(id) ON DELETE RESTRICT,
  quantidade     numeric(10,2) NOT NULL,
  criado_em      timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_reserva_solicitacao_item UNIQUE (solicitacao_id, item_id)
);

CREATE TABLE IF NOT EXISTS almoxarifado_emprestimos (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitacao_item_id   uuid        NOT NULL REFERENCES almoxarifado_solicitacao_itens(id) ON DELETE RESTRICT,
  data_prazo_devolucao  date        NOT NULL,
  data_retirada         timestamptz,
  data_devolucao        timestamptz,
  status                varchar(20)  NOT NULL DEFAULT 'pendente'
                        CHECK (status IN ('pendente','retirado','atrasado','devolvido','extraviado')),
  registrado_por_id     uuid        REFERENCES usuarios(id) ON DELETE SET NULL,
  observacao            text,
  notificacao_atraso_em timestamptz,
  criado_em             timestamptz  NOT NULL DEFAULT now(),
  atualizado_em         timestamptz  NOT NULL DEFAULT now()
);

-- Permissões
INSERT INTO permissoes (recurso, acao) VALUES ('almoxarifado', 'manage')
ON CONFLICT (recurso, acao) DO NOTHING;
INSERT INTO permissoes (recurso, acao) VALUES ('almoxarifado', 'solicitar')
ON CONFLICT (recurso, acao) DO NOTHING;

-- Role almoxarifado
INSERT INTO roles (id, nome, descricao)
VALUES (gen_random_uuid(), 'almoxarifado', 'Almoxarifado — controle total do portal de estoque')
ON CONFLICT (nome) DO NOTHING;

-- Atribuir almoxarifado:manage ao role almoxarifado
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r, permissoes p
WHERE r.nome = 'almoxarifado' AND p.recurso = 'almoxarifado' AND p.acao = 'manage'
ON CONFLICT DO NOTHING;

-- Atribuir almoxarifado:solicitar aos roles professor, secretaria, gestao, coordenacao
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r, permissoes p
WHERE r.nome IN ('professor','secretaria','gestao','coordenacao')
  AND p.recurso = 'almoxarifado' AND p.acao = 'solicitar'
ON CONFLICT DO NOTHING;
