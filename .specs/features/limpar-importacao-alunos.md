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
4. Turmas cujas siglas estão nos JSONs de alunos informados (comparação com `lower(trim())`) e que ficaram sem estudante, mais as cascatas (`turma_turnos`, `estudante_turmas`, `matriculas`).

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

`artifacts/api-server/src/scripts/limpar-importacao-alunos.ts`, com `DATABASE_URL` apontando para o banco desejado:

```
DATABASE_URL=... npx tsx src/scripts/limpar-importacao-alunos.ts \
  --escola <uuid> --json <alunos.json> [--json <outro.json>] --ano 2026 --semestre 2 \
  [--executar --confirmar <código>]
```

- `--escola`, ao menos um `--json` (JSON v1 de alunos; as siglas vêm de `turmas[]`), `--ano` e `--semestre` (1 ou 2) são obrigatórios.
- **Padrão: simula.** Não grava nada. Imprime um objeto JSON com `contagens`, `bloqueios`, `turmasMantidas`, `cursosSemTurma` e `codigo`.
- **`--executar --confirmar <código>`** apaga. O código é `sha256(JSON.stringify(contagens ordenadas)).slice(0, 8)`, mostrado na simulação. Na execução as contagens são recalculadas **dentro da transação**; se mudaram desde a simulação, o código não confere e nada é apagado.
- A auditoria (um evento, só contagens) é gravada na mesma transação: se falhar, a limpeza inteira é desfeita.
- Códigos de saída: `0` ok; `2` bloqueada (há bloqueios); `3` código não confere (simule de novo); `1` argumento inválido ou outro erro.

`Contagens` inclui, além de vínculos e horários do professor, estudantes, turmas e vínculos de responsáveis, os campos `vinculosOutrosSemestres` e `horariosOutrosSemestres`: o que cairia em cascata ao apagar a turma, em outros semestres.

## Roteiro (spec seção 11.2)

0. **Decisão.** A pessoa responsável decide explicitamente rodar contra produção. Sem isso, nada abaixo é executado lá.
1. **Backup:** `pg_dump` do banco do Seshat, guardado fora do git. Confira que o arquivo existe e tem tamanho razoável.
2. **Alunos:** gerar o JSON na automação de alunos (n8n "Gerar") e **conferir a planilha** com a secretaria.
3. **Professores:** antes de importar, o de/para de células da automação de professores precisa usar as **novas siglas de turma**, no formato `"<pasta> (<semestre>)"`. Gerar o JSON e conferir.
4. **Simular** a limpeza e conferir as contagens, `turmasMantidas` e `cursosSemTurma`. Se houver bloqueios, resolver à mão e simular de novo.
5. **Executar**, **fora do horário de aula**, e **seguidos, sem intervalo**: a limpeza (`--executar --confirmar`), a importação de **alunos** (`POST /api/import/alunos-seshat`) e, logo depois, a de **professores** (`POST /api/import/professores-seshat`). Entre a limpeza e a importação de professores o professor fica sem vínculos, e o Seshat cai na regra antiga do carômetro (todas as turmas do curso no turno da disciplina).
6. **Conferir por amostragem:** uma turma técnica, uma FIC, uma de Libras e um professor de cada.

Efeito nos professores: conta, senha, `servidores` e `usuario_disciplinas` não mudam; a importação de professores reconhece o mesmo servidor e reaproveita a conta.

## Importação de alunos: ano e semestre da turma

A importação de alunos grava `turmas.ano` e `turmas.semestre` a partir do JSON. No contrato v1, `semestre` aceita 1..2 e `ano` 2000..2100, ambos opcionais; fora da faixa o JSON é recusado.

## Limitação conhecida

A comparação de siglas usa `lower(trim())` no Postgres. Com collation `C`, uma letra acentuada **maiúscula** pode não casar com a minúscula. O efeito é seguro: a turma não entra na lista de alvos e é **mantida**, nunca apagada por engano.

## Casos de Teste

| Caso | Teste |
|---|---|
| Regras (siglas com espaço/caixa, turma com aluno manual, código divergente, responsável com conta, escola) | `artifacts/api-server/src/tests/limpar-importacao-alunos.test.ts` |
| Repositório Drizzle e cenários em Postgres (bloqueios, escopo por escola, auditoria na transação) | `artifacts/api-server/src/tests/limpar-importacao-alunos-drizzle.test.ts` |
| Esquema: toda FK para `estudantes`/`turmas` tem tratamento | `artifacts/api-server/src/tests/limpar-importacao-alunos-esquema.test.ts` |
| CLI: argumentos, simulação, execução, códigos de saída | `artifacts/api-server/src/tests/limpar-importacao-alunos-cli.test.ts` |
