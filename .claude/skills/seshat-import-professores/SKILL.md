# Skill: Import Professores

Feature de importação em lote de professores no Seshat, com criação de usuários e vínculos de disciplinas.

## Endpoint

`POST /api/import/professores` — permissão `import:execute`

## Template CSV

```csv
nome,email,disciplinaNome,cursoNome,turnoNome
Ana Silva,ana@escola.edu.br,Programação Web,Técnico em Informática,Manhã
```

## Arquivos-chave

- Rota: `artifacts/api-server/src/routes/import.ts` (handler `POST /professores`)
- Frontend: `artifacts/seshat/src/pages/importar/index.tsx` (card "3. Importar Professores")
- Schema usuário: `lib/db/src/schema/usuarios.ts`
- Schema vínculo: `lib/db/src/schema/usuario-disciplinas.ts`
- Referência criação usuário: `artifacts/api-server/src/scripts/seed-admin.ts`
- Spec: `.specs/features/import-professores.md`

## Regras

1. Lookup oferta de disciplina via (disciplinaNome + cursoNome + turnoNome)
2. Lookup usuário por `emailHash` = SHA-256(email.toLowerCase())
3. Se não existe: criar usuário com `nome`, email criptografado AES-256-CBC, `codigoAcesso` aleatório, `primeiroAcesso: true`
4. Garantir role `professor` no usuário (`onConflictDoNothing`)
5. Upsert em `usuario_disciplinas` (usuarioId, disciplinaOfertaId) — `onConflictDoNothing`

## Dependências

- Role `professor` deve existir (criada pelo `seed-admin`)
- Disciplina e oferta (disciplina+curso+turno) devem existir antes

## Casos de Uso Comuns

- Professor já existe mas falta vínculo: o import detecta pelo emailHash e apenas vincula
- Adicionar professor a múltiplas disciplinas: repetir o email em múltiplas linhas com disciplinas diferentes
- Redefinir senha: não é responsabilidade do import — usuário usa `primeiroAcesso` flow

## Importação de professores e grade (JSON v1)

`POST /api/import/professores-seshat` importa o JSON da automação `importar_professores_seshat` (repositório `automacao_etsm`) — servidores, disciplinas, vínculos, aulas e jornada. Spec: `.specs/features/import-professores-seshat.md`; design: `docs/superpowers/specs/2026-11-24-importar-professores-seshat-design.md`.

- Código: `artifacts/api-server/src/lib/importar-professores-seshat/` (`contrato.ts`, `regras.ts`, `repositorio.ts`, `repositorio-drizzle.ts`, `importar.ts`); card `artifacts/seshat/src/pages/importar/professores-seshat-card.tsx`.
- Tabelas: `servidores` (cadastro com ou sem e-mail, `usuario_id` opcional), `servidor_vinculos`, `servidor_jornada`; `horarios_aulas.servidor_id`. Migração `scripts/migrate-importar-professores-seshat.sql`.
- Servidor sem e-mail é só cadastro; quando chega com e-mail, une ao cadastro `nome:` (um só com o mesmo nome normalizado) e vira usuário com perfil `professor`/`coordenador`.
- Grade do semestre substituída só para `grade_completa: true` e só se tudo resolver; `usuario_disciplinas` só cresce.
- Diferente do CSV acima: não exige disciplina nem oferta prévias (cria disciplina com sigla gerada e código `A DEFINIR`, e a oferta da turma).
