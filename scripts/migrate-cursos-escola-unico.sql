-- =============================================================================
-- cursos: unicidade por escola (e não global)
--
-- Idempotente:
--   psql $DATABASE_URL -v ON_ERROR_STOP=1 -f scripts/migrate-cursos-escola-unico.sql
--
-- - preenche cursos.escola_id nulo quando a escola é inequívoca (curso com turmas de uma única escola;
--   senão a escola padrão 00000000-0000-0000-0000-000000000001 ou a única escola). Linhas ainda
--   ambíguas ficam como estão (NULL não conflita nos índices únicos) e precisam de ajuste manual
-- - UNIQUE(sigla) e UNIQUE(nome) viram UNIQUE(escola_id, sigla) e UNIQUE(escola_id, nome)
--
-- Rodar ANTES de `pnpm --filter db push` (o push usa os mesmos nomes de índice e não conflita).
-- Se já houver duplicidade dentro da MESMA escola, o CREATE UNIQUE INDEX aborta a transação sem alterar nada.
-- =============================================================================

BEGIN;

-- escola_id é RLS: o papel que migra precisa enxergar as linhas com escola_id NULL
SELECT set_config('app.is_super_admin','true',true);

-- 1) curso com turmas de uma única escola herda essa escola
UPDATE cursos c SET escola_id = x.escola_id
FROM (
  SELECT curso_id, min(escola_id::text)::uuid AS escola_id
  FROM turmas
  WHERE escola_id IS NOT NULL
  GROUP BY curso_id
  HAVING count(DISTINCT escola_id) = 1
) x
WHERE c.id = x.curso_id AND c.escola_id IS NULL;

-- 2) o que sobrou: escola padrão, ou a única escola existente
DO $$
DECLARE
  v_escola uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM cursos WHERE escola_id IS NULL) THEN
    IF EXISTS (SELECT 1 FROM escolas WHERE id = '00000000-0000-0000-0000-000000000001') THEN
      v_escola := '00000000-0000-0000-0000-000000000001';
    ELSIF (SELECT count(*) FROM escolas) = 1 THEN
      SELECT id INTO v_escola FROM escolas LIMIT 1;
    END IF;
    IF v_escola IS NOT NULL THEN
      UPDATE cursos SET escola_id = v_escola WHERE escola_id IS NULL;
    END IF;
  END IF;
END $$;

-- 3) remove UNIQUE(sigla) e UNIQUE(nome), descobertos no catálogo (o nome da restrição não é presumido)
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'cursos'::regclass
      AND c.contype = 'u'
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
             FROM unnest(c.conkey) k
             JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) IN (ARRAY['sigla'], ARRAY['nome'])
  LOOP
    EXECUTE format('ALTER TABLE cursos DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- Índices únicos simples (sem constraint associada), se existirem.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT i.indexname
    FROM pg_indexes i
    WHERE i.schemaname = current_schema()
      AND i.tablename = 'cursos'
      AND i.indexdef ~* '^CREATE UNIQUE INDEX \S+ ON \S+ USING btree \((sigla|nome)\)$'
  LOOP
    EXECUTE format('DROP INDEX %I', r.indexname);
  END LOOP;
END $$;

-- 4) unicidade por escola
CREATE UNIQUE INDEX IF NOT EXISTS uq_cursos_escola_sigla ON cursos (escola_id, sigla);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cursos_escola_nome ON cursos (escola_id, nome);

COMMIT;
