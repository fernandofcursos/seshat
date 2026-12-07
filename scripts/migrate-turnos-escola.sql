-- =============================================================================
-- turnos passam a pertencer a uma escola
--
-- Idempotente:
--   psql $DATABASE_URL -v ON_ERROR_STOP=1 -f scripts/migrate-turnos-escola.sql
--
-- - adiciona turnos.escola_id (NOT NULL, FK escolas, DEFAULT escola_id_da_sessao())
-- - backfill: escola padrão 00000000-0000-0000-0000-000000000001 ou, se não existir, a única escola;
--   com várias escolas e sem a padrão, aborta (ERRCODE 23502) sem alterar nada
-- - UNIQUE(nome) vira UNIQUE(escola_id, nome)
-- - RLS tenant_isolation (ENABLE + FORCE)
--
-- Rodar ANTES de `pnpm --filter db push` (o push usa o mesmo nome de FK e índice e não conflita).
-- Rodar depois de migrate-multi-tenant.sql e migrate-escola-id-padrao.sql
-- (usa a função escola_id_da_sessao()).
-- =============================================================================

BEGIN;

ALTER TABLE turnos ADD COLUMN IF NOT EXISTS escola_id uuid;

DO $$
DECLARE
  v_escola uuid;
  v_total  integer;
BEGIN
  IF EXISTS (SELECT 1 FROM turnos WHERE escola_id IS NULL) THEN
    IF EXISTS (SELECT 1 FROM escolas WHERE id = '00000000-0000-0000-0000-000000000001') THEN
      v_escola := '00000000-0000-0000-0000-000000000001';
    ELSE
      SELECT count(*) INTO v_total FROM escolas;
      IF v_total = 1 THEN
        SELECT id INTO v_escola FROM escolas LIMIT 1;
      ELSE
        RAISE EXCEPTION 'turnos: não foi possível definir a escola dos turnos existentes (% escolas e nenhuma padrão 00000000-0000-0000-0000-000000000001)', v_total
          USING ERRCODE = '23502';
      END IF;
    END IF;
    UPDATE turnos SET escola_id = v_escola WHERE escola_id IS NULL;
  END IF;
END $$;

ALTER TABLE turnos ALTER COLUMN escola_id SET NOT NULL;
ALTER TABLE turnos ALTER COLUMN escola_id SET DEFAULT escola_id_da_sessao();

-- FK para escolas: procura qualquer FK de turnos.escola_id -> escolas(id), seja qual for o nome
-- (o drizzle-kit usa turnos_escola_id_escolas_id_fk), para não duplicar.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'turnos'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'escolas'::regclass
      AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'turnos'::regclass AND attname = 'escola_id')]
  ) THEN
    ALTER TABLE turnos ADD CONSTRAINT turnos_escola_id_escolas_id_fk
      FOREIGN KEY (escola_id) REFERENCES escolas(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- Remove a restrição UNIQUE(nome) existente, descoberta no catálogo (o nome não é presumido).
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'turnos'::regclass
      AND c.contype = 'u'
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
             FROM unnest(c.conkey) k
             JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) = ARRAY['nome']
  LOOP
    EXECUTE format('ALTER TABLE turnos DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- Índice único simples em nome (sem constraint associada), se existir.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT i.indexname
    FROM pg_indexes i
    WHERE i.schemaname = current_schema()
      AND i.tablename = 'turnos'
      AND i.indexdef ~* '^CREATE UNIQUE INDEX \S+ ON \S+ USING btree \(nome\)$'
  LOOP
    EXECUTE format('DROP INDEX %I', r.indexname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_turnos_escola_nome ON turnos (escola_id, nome);

-- disciplina_ofertas legadas sem escola_id herdam a escola do turno (idempotente).
-- disciplina_ofertas tem RLS: se o papel que migra estiver sujeito a ela, o UPDATE não veria as linhas
-- com escola_id NULL. A flag vale só nesta transação (is_local = true).
SELECT set_config('app.is_super_admin','true',true);
UPDATE disciplina_ofertas o SET escola_id = t.escola_id FROM turnos t WHERE o.turno_id = t.id AND o.escola_id IS NULL;

ALTER TABLE turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON turnos;
CREATE POLICY tenant_isolation ON turnos
  USING (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  )
  WITH CHECK (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

COMMIT;
