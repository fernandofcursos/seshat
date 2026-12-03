# Feature: Importar Professores e Grade (JSON v1)

> Design: `docs/superpowers/specs/2026-11-24-importar-professores-seshat-design.md`
> Origem do JSON: automação `importar_professores_seshat` (repositório `automacao_etsm`), contrato versão 1 (seção 7 do design dela).
> Reimportar o semestre do zero (limpar o que foi importado e importar de novo): [Limpar a importação de alunos e professores](limpar-importacao-alunos.md), com roteiro e `pg_dump` antes.

## Endpoint

`POST /api/import/professores-seshat` — `requireAuth` → `requirePermissao("import:execute")` → `requireTenant`.

- Corpo: o JSON v1 inteiro (`versao`, `ano`, `semestre`, `servidores[]`, `disciplinas[]`, `vinculos[]`, `aulas[]`, `jornada[]`).
- `versao` ≠ 1 ou estrutura inválida → 400 "JSON fora do contrato v1: …". Sem `escolaId` no token → 400 "Contexto de escola não definido."
- Tudo é gravado no tenant ativo (`escola_id` = `req.escolaId`, RLS via `withTenant`).
- **Pré-requisito:** a base de alunos importada (`POST /api/import/alunos-seshat`) — as turmas são procuradas pela sigla; roles `professor` e `coordenador` cadastradas.

## Regras

- **Disciplinas:** por nome normalizado (sem acento, maiúsculas, espaços colapsados) entre as do tenant e as sem escola. Nova → sigla pelas iniciais (sem palavras de ligação; palavra única → 3 letras; sufixo `2`, `3`… se ocupada; até 20 caracteres) e código de modulação `A DEFINIR`. Nome já usado por outra escola → erro.
- **Servidores:** upsert por `sha256(chave)` no tenant. Sem achar e com e-mail: une ao **único** cadastro sem e-mail de mesmo `nome:<nome normalizado>` (dois ou mais → não une, avisa). `null` não sobrescreve; `perfis`, `funcoes`, `abas` aditivos. E-mail só cifrado + hash.
- **Coordenadores → cursos:** `servidores[].cursos` (siglas, opcional) liga o usuário do coordenador a `coordenador_cursos` pela sigla do curso (sem diferenciar maiúsculas). Só acrescenta. Sigla não encontrada → erro do servidor; sem usuário ou sem o perfil `coordenador` → ignorado.
- **Usuários:** com e-mail, liga ao usuário do tenant de mesmo `email_hash` ou cria (senha temporária aleatória, `primeiro_acesso`). E-mail de usuário de outra escola → erro, servidor gravado sem usuário. Perfis: `professor` → role `professor`, `coordenador` → role `coordenador`, `outro` → nenhum; role ausente → erro e usuário não criado. Roles só são acrescentadas.
- **Grade** (por servidor, numa transação): `grade_completa: false` → nada muda. `true` → resolve turmas (sigla sem diferenciar maiúsculas), turnos, disciplinas e ofertas (disciplina × curso da turma × turno, criada se faltar); se algo falhar, a grade fica como está (erro). Senão apaga `servidor_vinculos`, `horarios_aulas` (do servidor) e `servidor_jornada` do ano/semestre e grava os do JSON; garante `usuario_disciplinas` (nunca remove). Outros servidores e semestres não são tocados.
- Itens idênticos repetidos no JSON entram uma vez. Itens de servidor fora de `servidores[]` → erro.
- Mensagens identificam o servidor pelo nome — nunca e-mail ou chave. Erros do banco viram "erro ao gravar".

## Resposta

```json
{ "servidores": {"criados":0,"atualizados":0,"unidos":0}, "usuarios": {"criados":0,"ligados":0},
  "disciplinas": {"criadas":0,"existentes":0}, "ofertas": {"criadas":0},
  "grade": {"substituidas":0,"mantidas":0,"vinculos":0,"aulas":0,"jornada":0},
  "erros": [], "imported": 0 }
```

Auditoria: um registro por tabela (`servidores`, `disciplinas`, `horarios_aulas`) só com contagens.

## Banco

`scripts/migrate-importar-professores-seshat.sql` (idempotente, PostgreSQL ≥ 15): tabelas `servidores`, `servidor_vinculos`, `servidor_jornada` (com RLS); `horarios_aulas.servidor_id` e `uq_slot_turma` com o professor (`NULLS NOT DISTINCT`, então horários sem professor seguem um por turma/dia/hora); `escola_id` em `disciplinas`, `disciplina_ofertas`, `usuario_disciplinas`, `horarios_aulas`, `usuarios_roles` quando faltar.

## Casos de Teste

| Caso | Teste |
|---|---|
| Normalização, sigla, hashes, listas, contrato | `artifacts/api-server/src/tests/importar-professores-seshat-regras.test.ts` |
| Usuários e perfis, união `nome:`→`email:`, outra escola, idempotência, substituição/manutenção da grade, aula dupla, disciplinas, privacidade | `artifacts/api-server/src/tests/importar-professores-seshat.test.ts` |
| Guards, tenant, versão, auditoria sem e-mail, 500 genérico | `artifacts/api-server/src/tests/importar-professores-seshat-rota.test.ts` |
| Schema e migração | `artifacts/api-server/src/tests/importar-professores-seshat-schema.test.ts` |

## Verificação em Postgres real

`artifacts/api-server/src/scripts/e2e-importar-professores-seshat.ts` importa um JSON duas vezes num banco de desenvolvimento e imprime só contagens por tabela.
