-- =============================================================================
-- Importação de professores e grade (JSON v1 da automação importar_professores_seshat)
-- Spec: docs/superpowers/specs/2026-11-24-importar-professores-seshat-design.md
--
-- Idempotente. Executar após migrate-importar-base-alunos.sql:
--   psql $DATABASE_URL -f scripts/migrate-importar-professores-seshat.sql
-- Requer PostgreSQL >= 15 (NULLS NOT DISTINCT).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- escola_id que migrate-multi-tenant.sql já criou (NOT NULL) e o Drizzle passa
-- a declarar. Em bancos sem aquela migração, entra nulo.
-- ---------------------------------------------------------------------------
ALTER TABLE disciplinas ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;
ALTER TABLE disciplina_ofertas ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;
ALTER TABLE usuario_disciplinas ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;
ALTER TABLE horarios_aulas ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;
ALTER TABLE usuarios_roles ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;
ALTER TABLE coordenador_cursos ADD COLUMN IF NOT EXISTS escola_id uuid REFERENCES escolas(id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- Servidores (cadastro, com ou sem e-mail)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servidores (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  chave_hash      char(64) NOT NULL,
  nome_hash       char(64) NOT NULL,
  nome            text,
  email_encrypted text,
  email_hash      char(64),
  usuario_id      uuid UNIQUE REFERENCES usuarios(id) ON DELETE SET NULL,
  perfis          text[],
  funcoes         text[],
  abas            text[],
  cargas_texto    text,
  carga_horaria   smallint,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  deletado_em     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_servidores_chave ON servidores (escola_id, chave_hash);
CREATE INDEX IF NOT EXISTS idx_servidores_nome_hash ON servidores (escola_id, nome_hash);
CREATE INDEX IF NOT EXISTS idx_servidores_email_hash ON servidores (email_hash);

-- ---------------------------------------------------------------------------
-- Vínculos do servidor no semestre (turma × oferta)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servidor_vinculos (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id            uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  servidor_id          uuid NOT NULL REFERENCES servidores(id) ON DELETE CASCADE,
  turma_id             uuid NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
  disciplina_oferta_id uuid NOT NULL REFERENCES disciplina_ofertas(id) ON DELETE CASCADE,
  ano                  integer NOT NULL,
  semestre             smallint NOT NULL,
  turma_arquivo_emails text,
  criado_em            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_servidor_vinculo
  ON servidor_vinculos (servidor_id, turma_id, disciplina_oferta_id, ano, semestre);
CREATE INDEX IF NOT EXISTS idx_servidor_vinculos_semestre ON servidor_vinculos (servidor_id, ano, semestre);

-- ---------------------------------------------------------------------------
-- Jornada (atividades fora de aula)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servidor_jornada (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id   uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  servidor_id uuid NOT NULL REFERENCES servidores(id) ON DELETE CASCADE,
  ano         integer NOT NULL,
  semestre    smallint NOT NULL,
  dia_semana  smallint NOT NULL,
  hora_inicio time NOT NULL,
  hora_fim    time,
  atividade   text NOT NULL,
  texto       text,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_servidor_jornada_semestre ON servidor_jornada (servidor_id, ano, semestre);

-- ---------------------------------------------------------------------------
-- Professor no horário: dois professores podem dar aula na mesma turma e hora.
-- Entre horários sem professor, a regra antiga (um por turma/dia/hora) continua.
-- ---------------------------------------------------------------------------
ALTER TABLE horarios_aulas ADD COLUMN IF NOT EXISTS servidor_id uuid REFERENCES servidores(id) ON DELETE SET NULL;
ALTER TABLE horarios_aulas DROP CONSTRAINT IF EXISTS uq_slot_turma;
DROP INDEX IF EXISTS uq_slot_turma;
ALTER TABLE horarios_aulas ADD CONSTRAINT uq_slot_turma
  UNIQUE NULLS NOT DISTINCT (turma_id, dia_semana, hora_inicio, ano, semestre, servidor_id);
CREATE INDEX IF NOT EXISTS idx_horarios_servidor ON horarios_aulas (servidor_id, ano, semestre);

-- ---------------------------------------------------------------------------
-- RLS: mesma política de migrate-importar-base-alunos.sql
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tabela text;
  tabelas text[] := ARRAY['servidores', 'servidor_vinculos', 'servidor_jornada'];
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
