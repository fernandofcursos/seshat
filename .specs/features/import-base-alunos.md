# Feature: Importar Base de Alunos (JSON v1)

> Design: `docs/superpowers/specs/2026-11-22-importar-base-alunos-json-design.md`
> Origem do JSON: automação `importar_base_dados_alunos_seshat` (repositório `automacao_etsm`), contrato versão 1.
> Reimportar o semestre do zero (limpar o que foi importado e importar de novo): [Limpar a importação de alunos e professores](limpar-importacao-alunos.md), com roteiro e `pg_dump` antes.

## Endpoint

`POST /api/import/alunos-seshat` — `requireAuth` → `requirePermissao("import:execute")` → `requireTenant`.

- Corpo: o JSON v1 inteiro (`versao`, `turmas[]`, `estudantes[]`; demais campos ignorados).
- `versao` ≠ 1 ou estrutura inválida → 400. Sem `escolaId` no token → 400 "Contexto de escola não definido."
- Tudo é gravado no tenant ativo (`escola_id` = `req.escolaId`, RLS via `withTenant`).

## Regras

- **Nunca apaga. `null` (ou texto vazio) não sobrescreve. Valor não-nulo substitui. Listas são aditivas.**
- **Turmas** (antes dos alunos; só as usadas por algum aluno): busca por sigla sem diferenciar maiúsculas no tenant. Duas ou mais → erro "sigla ambígua". Não existe → cria (curso por sigla/nome ou novo; turno por nome ou novo). Existe → não muda sigla/curso/descrição; preenche módulo só se vazio; acrescenta o turno.
- **Módulo:** `1..6` → `I..VI`; `Único` + período "bimestre"/"semestre"/"anual" → `Bimestre`/`Semestre`/`Anual`; `Único` sem período → vazio.
- **Alunos:** upsert por `(escola_id, chave_importacao)`. Novo exige ao menos uma turma válida; `registro = BG-<id_banco_geral>` (sufixo `-2`, `-3`… se em uso; sem ID, `BG-<8 hex de sha256(chave)>`); `turma_id` = primeira turma válida. Existente: `turma_id` e `registro` não mudam. Turmas vão para `estudante_turmas` (aditivo). CPF criptografado (AES-256-CBC) + `cpf_hash`.
- **Responsáveis (contato):** upsert por `(escola_id, sha256(chave))`. `cpf:<11 dígitos>` é compartilhado entre irmãos; `aluno:<chave>|<parentesco>` vale só para aquele aluno. Vínculo `responsavel_estudantes` com parentesco e legal. E-mail igual ao de um usuário do tenant → liga `usuario_id`; com usuário, deriva `responsaveis_estudantes` (portal). A importação não cria usuários.
- **Cadastro de usuário (`POST /api/usuarios`):** se o e-mail bater com um responsável-contato sem usuário no tenant, liga e deriva os vínculos do portal.
- Erros são por aluno/turma e não abortam a importação; mensagens identificam o aluno pelo nome, nunca por CPF, telefone ou chave.

## Resposta

```json
{ "estudantes": {"criados":0,"atualizados":0}, "responsaveis": {"criados":0,"atualizados":0},
  "turmas": {"criadas":0,"existentes":0}, "cursos": {"criados":0}, "turnos": {"criados":0},
  "erros": [], "imported": 0 }
```

Auditoria: um registro por tabela (`estudantes`, `responsaveis`, `turmas`) com as contagens; nunca dados pessoais.

## Ficha do aluno

`GET /api/estudantes/:id` devolve também `nomeMae`, `filiacao2`, `sexo`, `cpf` (mascarado), `telefones`, `anee`, `dataMatricula`, `idBancoGeral`, `turmas` e `contatos`.

## Banco

`scripts/migrate-importar-base-alunos.sql` (idempotente): colunas novas em `estudantes`, tabelas `estudante_turmas`, `responsaveis`, `responsavel_estudantes` (com RLS), `turmas.sigla varchar(150)`, módulos novos, `cursos.sigla varchar(30)`.

## Casos de Teste

| Caso | Teste |
|---|---|
| Regras puras (mescla, telefones, módulo, registro, CPF, contrato) | `artifacts/api-server/src/tests/importar-base-alunos-regras.test.ts` |
| Upsert, null não sobrescreve, listas aditivas, irmãos, responsável sem CPF, turmas existentes/ambíguas, registro em uso, ligação de usuário | `artifacts/api-server/src/tests/importar-base-alunos.test.ts` |
| Guards, tenant, versão, auditoria sem dados sensíveis | `artifacts/api-server/src/tests/importar-base-alunos-rota.test.ts` |
| Schema e migração | `artifacts/api-server/src/tests/importar-base-alunos-schema.test.ts` |
| `withTenant` usa `set_config` (SET não aceita parâmetro) | `artifacts/api-server/src/tests/tenant.test.ts` |
| JSON real (opcional, local) | `artifacts/api-server/src/tests/importar-base-alunos-real.test.ts` com `JSON_REAL=<arquivo>` |

## Verificação em Postgres real

`artifacts/api-server/src/scripts/e2e-importar-base-alunos.ts` importa um JSON duas vezes num banco de desenvolvimento e imprime só contagens e tempos. Com o JSON real (1.904 alunos) num Postgres 16 local: 31 s na primeira rodada, 17 s na segunda, 0 erros. O nginx tem `proxy_read_timeout 600s` só para esta rota.
