-- Fix: preencher escola_id nos usuários que têm role administrador_escola
-- mas escola_id NULL (problema que impede o isolamento tenant no JWT)
--
-- Execute via: psql $DATABASE_URL -f scripts/fix-escola-id-usuarios.sql
-- Após rodar, o usuário deve fazer logout + login para receber JWT atualizado.

-- Diagnóstico: mostra usuários com role administrador_escola mas sem escola_id
SELECT u.id, u.nome, u.criado_em, r.nome AS role
FROM usuarios u
JOIN usuarios_roles ur ON ur.usuario_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.nome = 'administrador_escola'
  AND u.escola_id IS NULL
  AND u.deletado_em IS NULL;

-- ATENÇÃO: a query abaixo NÃO corrige automaticamente — é necessário
-- saber de qual escola cada administrador faz parte.
-- Substitua '<UUID_DA_ESCOLA>' e '<UUID_DO_USUARIO>' com os valores corretos.
--
-- Exemplo (descomente e ajuste):
-- UPDATE usuarios
-- SET escola_id = '<UUID_DA_ESCOLA>'
-- WHERE id = '<UUID_DO_USUARIO>'
--   AND escola_id IS NULL;
