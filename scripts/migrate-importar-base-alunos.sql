-- =============================================================================
-- Importação da base de alunos (JSON v1 do Banco Geral)
-- Spec: docs/superpowers/specs/2026-11-22-importar-base-alunos-json-design.md
--
-- Idempotente. Executar após migrate-multi-tenant.sql:
--   psql $DATABASE_URL -f scripts/migrate-importar-base-alunos.sql
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Turmas e cursos: tamanhos e módulos
-- ---------------------------------------------------------------------------
ALTER TABLE turmas ALTER COLUMN sigla TYPE varchar(150);
ALTER TABLE turmas ALTER COLUMN modulo TYPE varchar(10);
ALTER TABLE turmas DROP CONSTRAINT IF EXISTS ck_turma_modulo;
ALTER TABLE turmas ADD CONSTRAINT ck_turma_modulo
  CHECK (modulo IN ('I','II','III','IV','V','VI','Bimestre','Semestre','Anual'));

ALTER TABLE cursos ALTER COLUMN sigla TYPE varchar(30);

-- ---------------------------------------------------------------------------
-- Estudantes: dados do Banco Geral (todos opcionais)
-- ---------------------------------------------------------------------------
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS chave_importacao text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS id_banco_geral   text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS nome_mae         text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS filiacao_2       text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS sexo             text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS cpf_encrypted    text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS cpf_hash         char(64);
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS telefones        text[];
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS anee             text;
ALTER TABLE estudantes ADD COLUMN IF NOT EXISTS data_matricula   date;

CREATE UNIQUE INDEX IF NOT EXISTS uq_estudantes_chave_importacao
  ON estudantes (escola_id, chave_importacao)
  WHERE chave_importacao IS NOT NULL AND deletado_em IS NULL;

-- ---------------------------------------------------------------------------
-- Turmas do estudante (várias por estudante)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS estudante_turmas (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id    uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  estudante_id uuid NOT NULL REFERENCES estudantes(id) ON DELETE CASCADE,
  turma_id     uuid NOT NULL REFERENCES turmas(id) ON DELETE RESTRICT,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_estudante_turma ON estudante_turmas (estudante_id, turma_id);
CREATE INDEX IF NOT EXISTS idx_estudante_turmas_escola ON estudante_turmas (escola_id);

-- Turma principal de quem já existe também consta em estudante_turmas
INSERT INTO estudante_turmas (escola_id, estudante_id, turma_id)
SELECT e.escola_id, e.id, e.turma_id FROM estudantes e WHERE e.deletado_em IS NULL
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- Responsáveis (contato do estudante)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS responsaveis (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  chave_hash      char(64) NOT NULL,
  nome            text,
  cpf_encrypted   text,
  cpf_hash        char(64),
  telefones       text[],
  email_encrypted text,
  email_hash      char(64),
  usuario_id      uuid UNIQUE REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  deletado_em     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_responsavel_chave ON responsaveis (escola_id, chave_hash);
CREATE INDEX IF NOT EXISTS idx_responsaveis_email_hash ON responsaveis (email_hash);

CREATE TABLE IF NOT EXISTS responsavel_estudantes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id      uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  responsavel_id uuid NOT NULL REFERENCES responsaveis(id) ON DELETE CASCADE,
  estudante_id   uuid NOT NULL REFERENCES estudantes(id) ON DELETE CASCADE,
  parentesco     text,
  legal          boolean NOT NULL DEFAULT true,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_responsavel_estudante_contato
  ON responsavel_estudantes (responsavel_id, estudante_id);
CREATE INDEX IF NOT EXISTS idx_responsavel_estudantes_estudante ON responsavel_estudantes (estudante_id);

-- ---------------------------------------------------------------------------
-- RLS: mesma política de migrate-multi-tenant.sql
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tabela text;
  tabelas text[] := ARRAY['estudante_turmas', 'responsaveis', 'responsavel_estudantes'];
BEGIN
  FOREACH tabela IN ARRAY tabelas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tabela);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tabela);
    EXECUTE format($p$
      CREATE POLICY tenant_isolation ON %I
        USING (
          escola_id = current_setting('app.current_escola_id', true)::uuid
          OR current_setting('app.is_super_admin', true) = 'true'
        )
        WITH CHECK (
          escola_id = current_setting('app.current_escola_id', true)::uuid
          OR current_setting('app.is_super_admin', true) = 'true'
        )
    $p$, tabela);
  END LOOP;
END $$;

COMMIT;
