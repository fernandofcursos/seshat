-- =============================================================================
-- Envio de credenciais iniciais após a carga de dados
-- Spec: docs/superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md
--
-- Idempotente:
--   psql $DATABASE_URL -f scripts/migrate-envio-credenciais-iniciais.sql
--
-- Guarda só ids e resultado de cada envio. Nenhuma senha, nenhum e-mail.
-- Cria a permissão credenciais:enviar e a concede a quem já tem import:execute.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS envios_credenciais_iniciais (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id   uuid REFERENCES escolas(id) ON DELETE RESTRICT,
  usuario_id  uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  enviado_por uuid,
  status      text NOT NULL CHECK (status IN ('enviado', 'falhou')),
  erro_codigo text,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_envios_cred_usuario
  ON envios_credenciais_iniciais (usuario_id, criado_em DESC);

-- ---------------------------------------------------------------------------
-- RLS: mesma política de migrate-multi-tenant.sql
-- ---------------------------------------------------------------------------
ALTER TABLE envios_credenciais_iniciais ENABLE ROW LEVEL SECURITY;
ALTER TABLE envios_credenciais_iniciais FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON envios_credenciais_iniciais;
CREATE POLICY tenant_isolation ON envios_credenciais_iniciais
  USING (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  )
  WITH CHECK (
    escola_id = current_setting('app.current_escola_id', true)::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

-- ---------------------------------------------------------------------------
-- Permissão credenciais:enviar, concedida a quem já tem import:execute
-- ---------------------------------------------------------------------------
INSERT INTO permissoes (recurso, acao)
  VALUES ('credenciais', 'enviar')
  ON CONFLICT (recurso, acao) DO NOTHING;

INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT DISTINCT rp.role_id, nova.id
FROM roles_permissoes rp
JOIN permissoes p ON p.id = rp.permissao_id AND p.recurso = 'import' AND p.acao = 'execute'
CROSS JOIN (SELECT id FROM permissoes WHERE recurso = 'credenciais' AND acao = 'enviar') nova
ON CONFLICT DO NOTHING;

COMMIT;
