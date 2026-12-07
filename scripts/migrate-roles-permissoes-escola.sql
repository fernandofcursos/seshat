-- =============================================================================
-- roles_permissoes_escola: ajustes de permissões de roles por escola
--
-- Idempotente:
--   psql $DATABASE_URL -v ON_ERROR_STOP=1 -f scripts/migrate-roles-permissoes-escola.sql
--
-- A base global continua em roles_permissoes. Cada escola guarda aqui apenas ajustes sobre essa base:
--   efeito = 'conceder' -> a escola acrescenta a permissão à role
--   efeito = 'revogar'  -> a escola retira da role uma permissão da base
-- Permissões efetivas de uma role na escola = (base UNION conceder) MINUS revogar.
--
-- Rodar ANTES de `pnpm --filter db push` (o push usa os mesmos nomes de FK/CHECK e não conflita).
-- Rodar depois de migrate-multi-tenant.sql e migrate-escola-id-padrao.sql
-- (usa a função escola_id_da_sessao()).
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS roles_permissoes_escola (
  escola_id    uuid NOT NULL DEFAULT escola_id_da_sessao() REFERENCES escolas(id) ON DELETE RESTRICT,
  role_id      uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permissao_id uuid NOT NULL REFERENCES permissoes(id) ON DELETE CASCADE,
  efeito       text NOT NULL CHECK (efeito IN ('conceder', 'revogar')),
  criado_por   uuid,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (escola_id, role_id, permissao_id)
);

CREATE INDEX IF NOT EXISTS idx_roles_permissoes_escola_role ON roles_permissoes_escola(escola_id, role_id);

ALTER TABLE roles_permissoes_escola ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles_permissoes_escola FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON roles_permissoes_escola;
CREATE POLICY tenant_isolation ON roles_permissoes_escola
  USING (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  )
  WITH CHECK (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

COMMIT;
