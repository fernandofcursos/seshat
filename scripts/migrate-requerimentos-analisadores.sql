-- Cria tabela de analisadores por tipo de requerimento
CREATE TABLE IF NOT EXISTS requerimento_tipo_analisadores (
  tipo_id   uuid        NOT NULL REFERENCES requerimento_tipos(id) ON DELETE CASCADE,
  role_nome varchar(50) NOT NULL,
  PRIMARY KEY (tipo_id, role_nome)
);

-- Seed: tipo "Geral" pode ser analisado por secretaria e supervisao_pedagogica
INSERT INTO requerimento_tipo_analisadores (tipo_id, role_nome)
SELECT rt.id, roles.nome
FROM requerimento_tipos rt
CROSS JOIN (VALUES ('secretaria'), ('supervisao_pedagogica')) AS roles(nome)
WHERE rt.nome = 'Geral'
ON CONFLICT DO NOTHING;
