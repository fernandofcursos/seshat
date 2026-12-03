# Feature: Limpar a importação de alunos e professores (script)

> Design: `docs/superpowers/specs/2026-12-02-alunos-seshat-pelos-diarios-design.md`, seção 11 (repositório `automacao_etsm`).
> Serve à reimportação do semestre: apaga o que `POST /api/import/alunos-seshat` e `POST /api/import/professores-seshat` gravaram, para importar de novo a partir dos diários.

## Segurança primeiro

- **Nada roda contra o banco de produção sem decisão explícita da pessoa responsável.** Este documento descreve o procedimento; não o autoriza.
- A exclusão é de verdade (`DELETE`), nunca por `deletado_em`, e não tem volta. Por isso o `pg_dump` vem antes de tudo.
- Saída do script e auditoria têm só contagens (e nomes de cursos): nunca nome de pessoa, CPF ou e-mail.

## O que apaga

Por escola (`escola_id`), numa única transação, nesta ordem:

1. `servidor_vinculos` e `horarios_aulas` com `servidor_id` preenchido, do `--ano`/`--semestre` informados (o que a importação de professores gravou).
2. `estudantes` com `chave_importacao` preenchida, mais as cascatas (`estudante_turmas`, `responsavel_estudantes` e o que mais depender deles).
3. `responsaveis` (contatos) que ficaram sem estudante e com `usuario_id` nulo.
4. Turmas cujas siglas estão nos JSONs de alunos informados (comparação com `lower(trim())`) e que ficaram sem estudante, mais as cascatas: `turma_turnos` e os vínculos e horários de professor da turma em **outros** semestres (contados em `vinculosOutrosSemestres` e `horariosOutrosSemestres`). `estudante_turmas` não é cascata da turma (a FK é `RESTRICT`; os vínculos dos alunos importados já saíram no passo 2) e `matriculas` **bloqueia** em vez de cair em cascata.

Turma da lista que ainda tem aluno manual (sem `chave_importacao`) **não é apagada**: entra em `turmasMantidas` e não bloqueia o resto.

## O que nunca apaga

`cursos`, `turnos`, `disciplinas`, `disciplina_ofertas`, `usuario_disciplinas`, `servidores`, `servidor_jornada`, `usuarios`, `avisos` e turmas que não estão na lista. Cursos que ficarem sem turma só são listados em `cursosSemTurma`; a secretaria decide à mão se os desativa.

## Quando para sem apagar

Se houver qualquer registro abaixo ligado aos alvos, a simulação lista os bloqueios e a execução é recusada. São 13 tipos (`TIPOS_BLOQUEIO`):

| Tipo | O que é |
|---|---|
| `ocorrencias`, `cartoesSaida`, `atestados`, `requerimentos`, `carteiras` | registros ligados a aluno alvo |
| `matriculas` | matrícula ligada a aluno ou turma alvo |
| `avisoDaTurma` | aviso com `turma_id` de turma alvo (senão virava "para todos") |
| `horarioManual` | `horarios_aulas` com `servidor_id` nulo em turma alvo (a cascata da turma os perderia) |
| `responsavelComConta` | responsável com `usuario_id` |
| `fotoDoAluno`, `contaDoAluno` | estudante com `foto_id` ou `usuario_id` |
| `vinculoPortal` | `responsaveis_estudantes` (vínculo do portal, pode ser feito à mão) de aluno alvo |
| `necessidadesEspeciais` | `estudante_necessidades_especiais` (dado de saúde registrado à mão) de aluno alvo |

Resolver um bloqueio é decisão manual: o script não contorna nenhum.

## Uso do script

`artifacts/api-server/src/scripts/limpar-importacao-alunos.ts`, rodado de dentro de `artifacts/api-server`, com `DATABASE_URL` apontando para o banco desejado (em produção, use o [comando em produção](#comando-em-produção)):

```
DATABASE_URL=... npx tsx src/scripts/limpar-importacao-alunos.ts \
  --escola <uuid> --json <alunos.json> [--json <outro.json>] --ano 2026 --semestre 2 \
  [--executar --confirmar <código>]
```

- `--escola`, ao menos um `--json` (JSON v1 de alunos; as siglas vêm de `turmas[]`), `--ano` e `--semestre` (1 ou 2) são obrigatórios.
- **Quais JSONs passar em `--json`:** os JSONs de alunos **já importados** no Seshat, isto é, as execuções antigas, de antes do fluxo novo, em `dados/importar_base_dados_alunos_seshat/saida/<run_id>/importacao_alunos_seshat_<run_id>.json` da automação. Passe todos os que foram de fato importados, e só eles. **Não** use o JSON gerado no passo 2 do roteiro: o que precisa sair são as turmas antigas, com as siglas antigas; o JSON novo deixaria essas turmas para trás e ainda poderia atingir uma turma manual vazia com sigla igual.
- **Padrão: simula.** Não grava nada. Imprime um objeto JSON com `"modo":"simulacao"`, `contagens`, `bloqueios`, `turmasMantidas`, `cursosSemTurma` e `codigo`.
- **`--executar --confirmar <código>`** apaga e imprime o mesmo objeto com `"modo":"execucao"`. O código, mostrado na simulação, é
  `sha256(JSON.stringify({ ano, contagens, escolaId, semestre, siglas })).slice(0, 8)`, com as chaves de `contagens` ordenadas, `escolaId` em minúsculas e `siglas` normalizadas (`trim` + minúsculas), sem repetição e ordenadas. Ele amarra as contagens **e** os parâmetros: o código de uma simulação não serve para outra escola, outro ano/semestre ou outra lista de JSONs.
- Na execução a transação roda em `REPEATABLE READ` e as contagens são recalculadas **dentro dela**; se mudaram desde a simulação, o código não confere e nada é apagado. Depois, a quantidade de linhas de cada `DELETE` direto (vínculos e horários do professor, estudantes, responsáveis, turmas) é comparada com a contagem da mesma transação; se divergir, a execução falha com "contagem divergiu durante a execução; nada foi apagado" e tudo é desfeito.
- A auditoria (um evento, só contagens) é gravada na mesma transação: se falhar, a limpeza inteira é desfeita.
- Códigos de saída: `0` ok; `2` bloqueada (há bloqueios); `3` código não confere (simule de novo); `1` argumento inválido ou outro erro.

`Contagens` tem 10 campos:

| Campo | O que conta |
|---|---|
| `vinculosProfessor`, `horariosProfessor` | `servidor_vinculos` e `horarios_aulas` com `servidor_id` no `--ano`/`--semestre` (passo 1) |
| `estudantes` | estudantes com `chave_importacao` (passo 2) |
| `estudanteTurmas`, `responsavelVinculos` | `estudante_turmas` e `responsavel_estudantes` desses estudantes (cascata do passo 2) |
| `responsaveis` | contatos apagados (passo 3) |
| `turmas` | turmas apagadas (passo 4) |
| `turmaTurnos` | `turma_turnos` dessas turmas (cascata do passo 4) |
| `vinculosOutrosSemestres`, `horariosOutrosSemestres` | vínculos e horários de professor dessas turmas em outros semestres (cascata do passo 4) |

## Roteiro (spec seção 11.2)

0. **Decisão.** A pessoa responsável decide explicitamente rodar contra produção. Sem isso, nada abaixo é executado lá.
1. **Backup:** `pg_dump` do banco do Seshat, guardado fora do git. Confira que o arquivo existe e tem tamanho razoável.
2. **Alunos:** gerar o JSON na automação de alunos (n8n "Gerar") e **conferir a planilha** com a secretaria.
3. **Professores:** antes de importar, o de/para de células da automação de professores precisa usar as **novas siglas de turma**, no formato `"<pasta> (<semestre>)"`. Gerar o JSON e conferir.

### Conferência prévia (somente leitura)

Entre os passos 3 e 4, no banco de produção, só com `SELECT` (cada consulta devolve contagens ou nomes de restrição, nunca dado pessoal). Pelo mesmo padrão do deploy, numa transação somente leitura:

```bash
C="docker compose -f docker-compose.aws.yml --env-file .env.aws"
$C exec -T db psql -U postgres -d seshat -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
-- cole aqui a consulta (a) ou (b)
ROLLBACK;
SQL
```

**(a) `escola_id` nulo ou diferente da escola do estudante/turma/responsável ligado.** A limpeza seleciona os alvos por `escola_id`, mas conta as cascatas pela ligação com eles; uma linha com escola errada ou nula pode ficar de fora ou entrar onde não deveria. Esperado: tudo `0`.

```sql
SELECT 'estudante_turmas' AS tabela,
       count(*) FILTER (WHERE v.escola_id IS NULL) AS sem_escola,
       count(*) FILTER (WHERE v.escola_id <> es.escola_id OR v.escola_id <> tu.escola_id) AS escola_divergente
  FROM estudante_turmas v
  JOIN estudantes es ON es.id = v.estudante_id
  JOIN turmas tu ON tu.id = v.turma_id
UNION ALL
SELECT 'responsavel_estudantes',
       count(*) FILTER (WHERE v.escola_id IS NULL),
       count(*) FILTER (WHERE v.escola_id <> es.escola_id OR v.escola_id <> rp.escola_id)
  FROM responsavel_estudantes v
  JOIN estudantes es ON es.id = v.estudante_id
  JOIN responsaveis rp ON rp.id = v.responsavel_id
UNION ALL
SELECT 'responsaveis',
       count(*) FILTER (WHERE rp.escola_id IS NULL),
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM responsavel_estudantes v JOIN estudantes es ON es.id = v.estudante_id
                                      WHERE v.responsavel_id = rp.id AND es.escola_id <> rp.escola_id))
  FROM responsaveis rp
UNION ALL
SELECT 'servidor_vinculos',
       count(*) FILTER (WHERE sv.escola_id IS NULL),
       count(*) FILTER (WHERE sv.escola_id <> tu.escola_id)
  FROM servidor_vinculos sv
  JOIN turmas tu ON tu.id = sv.turma_id
UNION ALL
SELECT 'horarios_aulas',
       count(*) FILTER (WHERE h.escola_id IS NULL),
       count(*) FILTER (WHERE h.escola_id <> tu.escola_id)
  FROM horarios_aulas h
  JOIN turmas tu ON tu.id = h.turma_id;
```

**(b) Toda FK que aponta para `estudantes`, `turmas` ou `responsaveis` no banco de produção**, para comparar com `TRATAMENTO_FK` (`artifacts/api-server/src/lib/limpar-importacao-alunos/repositorio-drizzle.ts`). Esperado: cada linha com destino `estudantes` ou `turmas` aparece em `TRATAMENTO_FK` como `<tabela>.<coluna>`, e para `responsaveis` só há `responsavel_estudantes.responsavel_id` (`CASCADE`). Qualquer FK a mais (por exemplo, criada à mão ou por migração fora do Drizzle) ou com `ao_apagar` diferente do esquema: **parar** e decidir o tratamento antes de seguir.

```sql
SELECT c.conrelid::regclass AS tabela,
       (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
          FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS colunas,
       c.confrelid::regclass AS destino,
       c.conname AS restricao,
       CASE c.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
                          WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END AS ao_apagar
  FROM pg_constraint c
 WHERE c.contype = 'f'
   AND c.confrelid IN ('public.estudantes'::regclass, 'public.turmas'::regclass, 'public.responsaveis'::regclass)
 ORDER BY 3, 1, 2;
```

4. **Simular** a limpeza passando em `--json` os JSONs de alunos **já importados** (as execuções antigas em `dados/importar_base_dados_alunos_seshat/saida/<run_id>/`), **não** o JSON gerado no passo 2: o que deve sair são as turmas antigas, e o JSON novo as deixaria para trás e poderia atingir uma turma manual vazia com sigla igual. Conferir as contagens, `turmasMantidas` e `cursosSemTurma`, e que a saída tem `"modo":"simulacao"`. Se houver bloqueios, resolver à mão e simular de novo. Comando em [Comando em produção](#comando-em-produção).
5. **Executar**, **fora do horário de aula**, e **seguidos, sem intervalo**: a limpeza (`--executar --confirmar`, com os **mesmos** `--escola`, `--json`, `--ano` e `--semestre` da simulação; confira que a saída tem `"modo":"execucao"`), a importação de **alunos** (`POST /api/import/alunos-seshat`) e, logo depois, a de **professores** (`POST /api/import/professores-seshat`). Entre a limpeza e a importação de professores o professor fica sem vínculos, e o Seshat cai na regra antiga do carômetro (todas as turmas do curso no turno da disciplina).
6. **Conferir por amostragem:** uma turma técnica, uma FIC, uma de Libras e um professor de cada.

Efeito nos professores: conta, senha, `servidores` e `usuario_disciplinas` não mudam; a importação de professores reconhece o mesmo servidor e reaproveita a conta.

## Comando em produção

Mesmo padrão de `docs/deploy-producao.md` (passo 6): na EC2, dentro de `~/seshat`, com a imagem do `api-server` construída a partir de um commit que já tem este script (`$C build api-server` depois do `git pull`). O comando roda num container descartável do serviço `api-server`, que recebe `DATABASE_URL` do `.env.aws` (pelo `env_file` do serviço) e alcança o banco pelo nome `db` da rede do compose. Nada de credencial na linha de comando.

1. Copie os JSONs **já importados** (ver "Quais JSONs passar") para uma pasta fora do repositório na EC2, por exemplo `~/limpeza-importacao/json/`, com `chmod 700` na pasta: eles têm dados pessoais. Apague a pasta ao terminar.
2. A pasta entra no container **só para leitura** (`-v ...:/limpeza:ro`); o script roda em `/app/artifacts/api-server` (`-w`). Troque `<uuid-da-escola>` e `<run_id>` pelos valores reais.

Simular:

```bash
C="docker compose -f docker-compose.aws.yml --env-file .env.aws"
$C run --rm --no-deps -T -v "$HOME/limpeza-importacao/json:/limpeza:ro" -w /app/artifacts/api-server \
  api-server pnpm exec tsx src/scripts/limpar-importacao-alunos.ts \
  --escola <uuid-da-escola> \
  --json /limpeza/importacao_alunos_seshat_<run_id>.json \
  --ano 2026 --semestre 2
```

Executar (mesmos argumentos, mais o código mostrado na simulação):

```bash
$C run --rm --no-deps -T -v "$HOME/limpeza-importacao/json:/limpeza:ro" -w /app/artifacts/api-server \
  api-server pnpm exec tsx src/scripts/limpar-importacao-alunos.ts \
  --escola <uuid-da-escola> \
  --json /limpeza/importacao_alunos_seshat_<run_id>.json \
  --ano 2026 --semestre 2 \
  --executar --confirmar <código-da-simulação>
echo "saída: $?"
```

Repita `--json` para cada JSON importado. Confira que a saída da execução tem `"modo":"execucao"` e que o código de saída é `0`. Qualquer outro resultado (sem `"modo":"execucao"`, ou saída `1`, `2` ou `3`): leia a mensagem em stderr e **simule de novo** antes de qualquer outra tentativa; a nova simulação mostra o que ainda existe.

## Importação de alunos: ano e semestre da turma

A importação de alunos grava `turmas.ano` e `turmas.semestre` a partir do JSON. No contrato v1, `semestre` aceita 1..2 e `ano` 2000..2100, ambos opcionais; fora da faixa o JSON é recusado.

## Limitação conhecida

A comparação de siglas usa `lower(trim())` no Postgres. Com collation `C`, uma letra acentuada **maiúscula** pode não casar com a minúscula. O efeito é seguro: a turma não entra na lista de alvos e é **mantida**, nunca apagada por engano.

## Casos de Teste

| Caso | Teste |
|---|---|
| Regras (siglas com espaço/caixa, turma com aluno manual, código divergente, código amarrado a escola/ano/semestre/siglas, contagem que diverge durante a execução, responsável com conta, escola) | `artifacts/api-server/src/tests/limpar-importacao-alunos.test.ts` |
| Repositório Drizzle e cenários em Postgres (bloqueios, escopo por escola, auditoria na transação, REPEATABLE READ, rowCount de cada DELETE conferido com rollback) | `artifacts/api-server/src/tests/limpar-importacao-alunos-drizzle.test.ts` |
| Esquema: toda FK para `estudantes`/`turmas` tem tratamento | `artifacts/api-server/src/tests/limpar-importacao-alunos-esquema.test.ts` |
| CLI: argumentos, simulação, execução, códigos de saída, guarda de execução direta (link simbólico) | `artifacts/api-server/src/tests/limpar-importacao-alunos-cli.test.ts` |
