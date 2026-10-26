-- Migration: role administrador_escola + permissão admin-escolas:manage para super_admin
-- Idempotente

-- Role administrador_escola (admin de uma escola específica)
INSERT INTO roles (nome, descricao)
VALUES ('administrador_escola', 'Administrador de escola — gerencia usuários, roles e configurações da escola')
ON CONFLICT (nome) DO NOTHING;

-- Permissões do administrador_escola (igual a gestao + usuarios:manage + roles:manage)
INSERT INTO roles_permissoes (role_id, permissao_id)
SELECT r.id, p.id FROM roles r, permissoes p
WHERE r.nome = 'administrador_escola'
  AND p.recurso || ':' || p.acao IN (
    'usuarios:manage',
    'roles:manage',
    'estudantes:manage',
    'estudantes:view',
    'carometro:view',
    'cursos:manage',
    'turmas:manage',
    'turnos:manage',
    'disciplinas:manage',
    'ocorrencias:create',
    'ocorrencias:view',
    'ocorrencias:manage',
    'avisos:manage',
    'import:execute',
    'horarios:manage',
    'calendario:manage',
    'requerimentos:manage'
  )
ON CONFLICT DO NOTHING;
