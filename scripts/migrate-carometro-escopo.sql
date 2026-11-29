-- =============================================================================
-- Carômetro: estudante e pai/responsável não acessam
-- Spec: docs/superpowers/specs/2026-11-29-carometro-escopo-por-papel-design.md
--
-- Idempotente:
--   psql $DATABASE_URL -f scripts/migrate-carometro-escopo.sql
--
-- Retira carometro:view dos papéis estudante e pai_responsavel em bancos já semeados.
-- (O servidor também nega o acesso a esses papéis; esta migração tira a permissão de fato.)
-- =============================================================================

BEGIN;

DELETE FROM roles_permissoes rp
USING roles r, permissoes p
WHERE rp.role_id = r.id
  AND rp.permissao_id = p.id
  AND r.nome IN ('estudante', 'pai_responsavel')
  AND p.recurso = 'carometro' AND p.acao = 'view';

COMMIT;
