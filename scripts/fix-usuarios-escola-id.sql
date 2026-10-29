-- fix-usuarios-escola-id.sql
-- Corrige usuarios.escola_id para staff sem escola vinculada.
-- Idempotente: pode ser re-executado sem efeito colateral.
--
-- PASSO 1: Rodar o SELECT de diagnóstico para ver quais usuários precisam de correção.
-- PASSO 2: Rodar os UPDATEs ajustando a sigla da escola para cada usuário.
--
-- COMO USAR:
--   psql $DATABASE_URL -f scripts/fix-usuarios-escola-id.sql

-- ─── DIAGNÓSTICO ──────────────────────────────────────────────────────────────
-- Mostra escolas disponíveis e seus UUIDs
SELECT id, sigla, nome FROM escolas ORDER BY sigla;

-- Mostra staff sem escola_id (esses são os que precisam ser corrigidos)
SELECT
  u.id         AS usuario_id,
  u.nome,
  string_agg(r.nome, ', ' ORDER BY r.nome) AS roles
FROM usuarios u
JOIN usuarios_roles ur ON ur.usuario_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE u.escola_id IS NULL
  AND u.deletado_em IS NULL
  AND r.nome NOT IN ('estudante', 'responsavel', 'super_admin', 'administrador_escola')
GROUP BY u.id, u.nome
ORDER BY u.nome;

-- ─── CORREÇÃO ─────────────────────────────────────────────────────────────────
-- Para cada usuário sem escola_id, execute o UPDATE abaixo substituindo:
--   '<sigla>'   pela sigla da escola correta (ex: 'ETSM', 'ETG')
--   '<nome>'    pelo nome exato do usuário (ou use u.id diretamente)
--
-- Exemplo:
--   UPDATE usuarios
--   SET escola_id = (SELECT id FROM escolas WHERE sigla = 'ETSM')
--   WHERE nome = 'Coord1ETSM' AND escola_id IS NULL;
--
-- Repita para cada usuário da lista acima.

-- ─── VERIFICAÇÃO FINAL ────────────────────────────────────────────────────────
-- Após os UPDATEs, rode para confirmar que não sobrou nenhum staff sem escola:
SELECT
  COALESCE(e.sigla, '⚠ SEM ESCOLA') AS escola,
  u.nome,
  string_agg(r.nome, ', ' ORDER BY r.nome) AS roles
FROM usuarios u
JOIN usuarios_roles ur ON ur.usuario_id = u.id
JOIN roles r ON r.id = ur.role_id
LEFT JOIN escolas e ON e.id = u.escola_id
WHERE u.deletado_em IS NULL
  AND r.nome NOT IN ('estudante', 'responsavel', 'super_admin', 'administrador_escola')
GROUP BY e.sigla, u.nome
ORDER BY e.sigla NULLS LAST, u.nome;
