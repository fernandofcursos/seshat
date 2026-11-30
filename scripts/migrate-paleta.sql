-- =============================================================================
-- Paleta de cores por usuário (PR #119)
-- Spec: .specs/features/paleta-de-cores.md
--
-- Idempotente:
--   psql $DATABASE_URL -f scripts/migrate-paleta.sql
--
-- Coluna nula = paleta padrão (Oceano). Sem ela o login e o GET /api/auth/me falham.
-- =============================================================================

BEGIN;

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS paleta varchar(20);

COMMIT;
