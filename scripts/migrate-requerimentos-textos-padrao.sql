-- Migração: Textos Padrão para Requerimentos
-- Idempotente: usa CREATE TABLE IF NOT EXISTS

CREATE TABLE IF NOT EXISTS requerimentos_textos_padrao (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_id       uuid        NOT NULL REFERENCES requerimento_tipos(id) ON DELETE CASCADE,
  titulo        varchar(200) NOT NULL,
  corpo         text        NOT NULL,
  ativo         boolean     NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  deletado_em   timestamptz
);

CREATE INDEX IF NOT EXISTS idx_req_textos_padrao_tipo ON requerimentos_textos_padrao(tipo_id);
