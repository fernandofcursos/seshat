-- =============================================================================
-- escola_id com valor padrão (compatibilidade com código que ainda não informa a escola)
--
-- Idempotente:
--   psql $DATABASE_URL -v ON_ERROR_STOP=1 -f scripts/migrate-escola-id-padrao.sql
--
-- Contexto: migrate-multi-tenant.sql torna escola_id NOT NULL em dezenas de tabelas, mas parte do código
-- (importadores CSV, planilha de docentes, turma↔turno, e-mails de estudantes, avisos, carteiras, fotos,
-- requerimentos etc.) grava sem informar a escola e falha com "campo obrigatório vazio em <tabela>.escola_id".
--
-- Solução: DEFAULT escola_id_da_sessao():
--   1. dentro de withTenant, usa a escola da sessão (app.current_escola_id);
--   2. sem sessão de escola, usa a única escola cadastrada;
--   3. havendo mais de uma escola e nenhuma sessão, FALHA (nunca atribui à escola errada).
-- Valores informados explicitamente pelo código continuam valendo.
--
-- Rodar depois de migrate-multi-tenant.sql (e das migrações que criam tabelas com escola_id).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION escola_id_da_sessao() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_sessao text := NULLIF(current_setting('app.current_escola_id', true), '');
  v_total  integer;
  v_id     uuid;
BEGIN
  IF v_sessao IS NOT NULL THEN
    RETURN v_sessao::uuid;
  END IF;
  SELECT count(*) INTO v_total FROM escolas;
  IF v_total = 1 THEN
    SELECT id INTO v_id FROM escolas LIMIT 1;
    RETURN v_id;
  END IF;
  RAISE EXCEPTION 'escola_id não informado: a sessão não define a escola e há % escolas cadastradas', v_total
    USING ERRCODE = '23502';
END;
$$;

DO $$
DECLARE
  t record;
  n integer := 0;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public'
      AND c.column_name = 'escola_id'
      AND c.is_nullable = 'NO'
      AND c.column_default IS NULL
      AND c.table_name <> 'escolas'
  LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN escola_id SET DEFAULT escola_id_da_sessao()', t.table_name);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'escola_id com valor padrão em % tabela(s).', n;
END $$;

COMMIT;
