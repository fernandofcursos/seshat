-- =============================================================================
-- Seed dos módulos para instalação nova (permissões, papéis, tipos padrão)
--
-- Idempotente:
--   psql $DATABASE_URL -v ON_ERROR_STOP=1 -f scripts/seed-modulos.sql
--
-- Por que existe: os migrate-*.sql antigos semeiam permissões e tipos, mas foram escritos para atualizar
-- bancos já existentes e falham num banco criado do zero (drizzle push + seed-admin). Este script reúne,
-- só com os papéis que existem hoje, o que o código exige:
--   - permissões de Almoxarifado, Avisos, Calendário, Carteiras (QR), EEAA, Horários, Sala de Recursos e SOE;
--   - o papel `almoxarifado`;
--   - o tipo de ocorrência `saida-antecipada` (a leitura de QR Code falha sem ele);
--   - os tipos padrão de avisos e informes da escola ETSM;
--   - credenciais:enviar para quem já importa dados.
--
-- Ordem: depois de seed-admin e de migrate-multi-tenant / migrate-admin-escola.
-- Papéis antigos (gestao, coordenacao) viraram equipe_gestora e coordenador.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Permissões
-- ---------------------------------------------------------------------------
INSERT INTO permissoes (recurso, acao, descricao) VALUES
  ('almoxarifado', 'manage',     'Gerenciar o almoxarifado (estoque e solicitações)'),
  ('almoxarifado', 'solicitar',  'Solicitar itens ao almoxarifado'),
  ('avisos',       'manage',     'Gerenciar avisos e informes'),
  ('calendario',   'manage',     'Gerenciar o calendário escolar'),
  ('carteiras',    'verificar',  'Ler QR Code de carteiras e cartões (portaria)'),
  ('eeaa',         'manage',     'EEAA: gestão completa (planos, laudos)'),
  ('eeaa',         'view',       'EEAA: acompanhamento (leitura)'),
  ('eeaa',         'self',       'EEAA: ver o próprio plano (estudante e responsável)'),
  ('horarios',     'manage',     'Gerenciar o quadro de horários'),
  ('sala_recursos','manage',     'Sala de Recursos: gestão completa'),
  ('sala_recursos','view',       'Sala de Recursos: leitura de todos os dados'),
  ('sala_recursos','professor',  'Sala de Recursos: adequações dos próprios alunos (professor regente)'),
  ('sala_recursos','self',       'Sala de Recursos: ver o plano do próprio filho ou estudante'),
  ('soe',          'manage',     'SOE: gestão completa'),
  ('soe',          'view',       'SOE: leitura sem campos criptografados'),
  ('soe',          'encaminhar', 'SOE: encaminhar e acompanhar atendimentos'),
  ('soe',          'self',       'SOE: ver os próprios atendimentos')
ON CONFLICT (recurso, acao) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Papéis que faltam
-- ---------------------------------------------------------------------------
INSERT INTO roles (nome, descricao)
VALUES ('almoxarifado', 'Almoxarifado — controle total do portal de estoque')
ON CONFLICT (nome) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Concessões (só papéis existentes; nomes inexistentes simplesmente não casam)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _concessoes (papel text, recurso text, acao text) ON COMMIT DROP;
INSERT INTO _concessoes (papel, recurso, acao) VALUES
  -- Almoxarifado
  ('almoxarifado',          'almoxarifado', 'manage'),
  ('professor',             'almoxarifado', 'solicitar'),
  ('secretaria',            'almoxarifado', 'solicitar'),
  ('equipe_gestora',        'almoxarifado', 'solicitar'),
  ('coordenador',           'almoxarifado', 'solicitar'),
  -- Avisos e informes
  ('aee',                   'avisos', 'manage'),
  ('equipe_gestora',        'avisos', 'manage'),
  ('secretaria',            'avisos', 'manage'),
  ('soe',                   'avisos', 'manage'),
  ('supervisao_pedagogica', 'avisos', 'manage'),
  ('coordenador',           'avisos', 'manage'),
  -- Leitura de QR Code (portaria)
  ('portaria',              'carteiras', 'verificar'),
  ('coordenador',           'carteiras', 'verificar'),
  ('equipe_gestora',        'carteiras', 'verificar'),
  ('secretaria',            'carteiras', 'verificar'),
  -- SOE
  ('soe',                   'soe', 'manage'),
  ('coordenador',           'soe', 'view'),
  ('supervisao_pedagogica', 'soe', 'view'),
  ('equipe_gestora',        'soe', 'view'),
  ('professor',             'soe', 'encaminhar'),
  ('estudante',             'soe', 'self'),
  ('pai_responsavel',       'soe', 'self'),
  -- EEAA
  ('aee',                   'eeaa', 'manage'),
  ('aee',                   'eeaa', 'view'),
  ('coordenador',           'eeaa', 'view'),
  ('supervisao_pedagogica', 'eeaa', 'view'),
  ('equipe_gestora',        'eeaa', 'view'),
  ('estudante',             'eeaa', 'self'),
  ('pai_responsavel',       'eeaa', 'self'),
  -- Sala de Recursos
  ('aee',                   'sala_recursos', 'manage'),
  ('equipe_gestora',        'sala_recursos', 'manage'),
  ('supervisao_pedagogica', 'sala_recursos', 'view'),
  ('coordenador',           'sala_recursos', 'view'),
  ('professor',             'sala_recursos', 'professor'),
  ('estudante',             'sala_recursos', 'self'),
  ('pai_responsavel',       'sala_recursos', 'self');

INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id
FROM _concessoes c
JOIN roles r      ON r.nome = c.papel
JOIN permissoes p ON p.recurso = c.recurso AND p.acao = c.acao
ON CONFLICT DO NOTHING;

-- O administrador (acesso total) e o administrador_escola recebem tudo que existe hoje / os módulos de gestão.
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissoes p
WHERE r.nome = 'administrador'
ON CONFLICT DO NOTHING;

INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissoes p
WHERE r.nome = 'administrador_escola'
  AND p.recurso || ':' || p.acao IN ('avisos:manage', 'calendario:manage', 'horarios:manage', 'carteiras:verificar')
ON CONFLICT DO NOTHING;

-- credenciais:enviar para todo papel que já importa dados (a migração original rodou antes de alguns papéis existirem)
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT rp.role_id, nova.id
FROM roles_permissoes rp
JOIN permissoes imp  ON imp.id = rp.permissao_id AND imp.recurso = 'import' AND imp.acao = 'execute'
JOIN permissoes nova ON nova.recurso = 'credenciais' AND nova.acao = 'enviar'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Tipo de ocorrência usado pela leitura de QR Code (cartões de saída antecipada)
-- ---------------------------------------------------------------------------
INSERT INTO tipos_ocorrencias (escola_id, descricao, status, slug)
SELECT e.id, 'Saída Antecipada', 'ativo', 'saida-antecipada'
FROM escolas e
WHERE e.sigla = 'ETSM'
ON CONFLICT (descricao) DO UPDATE SET slug = 'saida-antecipada'
WHERE tipos_ocorrencias.slug IS NULL;

-- ---------------------------------------------------------------------------
-- 5. Tipos padrão de avisos e informes (escola ETSM)
-- ---------------------------------------------------------------------------
INSERT INTO tipos_avisos_informes (escola_id, nome, descricao, categoria, eh_cardapio, perfis_destino)
SELECT e.id, t.nome, t.descricao, t.categoria, t.eh_cardapio, t.perfis
FROM escolas e
CROSS JOIN (VALUES
  ('Aviso Geral',   'Aviso geral para toda a comunidade escolar',    'aviso',   false, ARRAY['todos']),
  ('Informe Geral', 'Informe geral para toda a comunidade escolar',  'informe', false, ARRAY['todos']),
  ('Cardápio',      'Cardápio semanal da cantina/refeitório',        'aviso',   true,  ARRAY['estudante','professor','coordenador','pai_responsavel','equipe_gestora']),
  ('Comunicado',    'Comunicado para pais e responsáveis',           'aviso',   false, ARRAY['pai_responsavel']),
  ('Circular',      'Circular interna da equipe escolar',            'informe', false, ARRAY['professor','coordenador','equipe_gestora'])
) AS t(nome, descricao, categoria, eh_cardapio, perfis)
WHERE e.sigla = 'ETSM'
ON CONFLICT (nome) DO NOTHING;

COMMIT;
