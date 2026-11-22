# Skill: Import Estudantes

Feature de importação em lote de estudantes no Seshat.

## Endpoint

`POST /api/import/estudantes` — permissão `import:execute`

## Template CSV

```csv
nome,registro,emailProprio,emailResponsavel,turmaSigla
João Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A
```

## Arquivos-chave

- Rota: `artifacts/api-server/src/routes/import.ts` (handler `POST /estudantes`)
- Frontend: `artifacts/seshat/src/pages/importar/index.tsx` (card "5. Importar Estudantes")
- Schema: `lib/db/src/schema/estudantes.ts`
- Spec: `.specs/features/import-estudantes.md`

## Regras

- Upsert por `registro`:
  - Existe → atualiza `nome`, `turmaId`, `observacao`, `atualizadoEm`
  - Não existe → insere novo
- Lookup de turma por `turmaSigla` ou `turma` (case-insensitive)
- Foto existente não é afetada pela importação
- Variantes de campo: `registro`/`Registro`/`Matrícula`/`Matricula`

## Dependências

Turmas devem existir antes de importar estudantes.

## Casos de Uso Comuns

- Atualizar turma de estudante existente: incluir `registro` correto no CSV
- Importar sem email: deixar colunas de email em branco — aceito
- Transferência de turma: basta mudar `turmaSigla` no CSV do mesmo `registro`

## Importação da base de alunos (JSON v1)

Rota separada: `POST /api/import/alunos-seshat` (`import:execute` + tenant obrigatório). Recebe o JSON gerado pela automação `importar_base_dados_alunos_seshat` (repositório `automacao_etsm`). Card "6. Importar Base de Alunos (JSON)" na tela Importar.

- Spec: `.specs/features/import-base-alunos.md`; design: `docs/superpowers/specs/2026-11-22-importar-base-alunos-json-design.md`
- Código: `artifacts/api-server/src/lib/importar-base-alunos/` — `contrato.ts` (Zod), `regras.ts` (puras), `importar.ts` (orquestração), `repositorio.ts` (interface), `repositorio-drizzle.ts` (withTenant)
- Testes: `src/tests/importar-base-alunos*.test.ts` com `tests/helpers/repositorio-memoria.ts`
- Migração: `scripts/migrate-importar-base-alunos.sql`

Regras-chave:
- Upsert do aluno por `(escola_id, chave_importacao)`; **nunca apaga; `null` não sobrescreve; listas aditivas** (`estudante_turmas`, telefones, e-mails).
- Aluno novo: `registro = BG-<id_banco_geral>` (sufixo `-2`… se em uso); `turma_id` = primeira turma válida e nunca é trocada depois.
- Turmas/cursos/turnos que faltam são criados; turma existente é achada por sigla sem diferenciar maiúsculas; sigla ambígua = erro só dos alunos dela.
- CPF sempre criptografado (`criptografarEmail`) + `cpf_hash`; na ficha só sai mascarado.

Armadilha: com RLS, a unicidade global de `estudantes.registro` e `cursos.sigla/nome` pode colidir com outro tenant invisível — o repositório usa savepoint (`tx.transaction`) no insert para tentar o próximo sufixo sem abortar a transação do aluno.
