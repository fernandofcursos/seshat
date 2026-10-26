-- Corrige: registro em estudantes era globalmente único, causando falha
-- silenciosa ao enturmar estudantes de escolas diferentes com mesmo número.
-- Substitui por unique (registro, escola_id) por escola.

-- Remove constraint global
ALTER TABLE estudantes DROP CONSTRAINT IF EXISTS estudantes_registro_key;

-- Unique por escola (estudantes com escola definida)
CREATE UNIQUE INDEX IF NOT EXISTS uq_estudantes_registro_escola
  ON estudantes(registro, escola_id)
  WHERE escola_id IS NOT NULL;

-- Unique para legados sem escola (mantém compatibilidade)
CREATE UNIQUE INDEX IF NOT EXISTS uq_estudantes_registro_sem_escola
  ON estudantes(registro)
  WHERE escola_id IS NULL;
