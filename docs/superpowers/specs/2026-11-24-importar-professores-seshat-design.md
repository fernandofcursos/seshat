# Importar Professores e Grade (JSON v1) — Design

- **Data:** 2026-11-24
- **Status:** aguardando aprovação
- **Branch:** `feat/importar-professores-seshat`
- **Origem do JSON:** automação `importar_professores_seshat` (repositório `automacao_etsm`), contrato versão 1: seção 7 do design `docs/superpowers/specs/2026-11-23-importar-professores-seshat-design.md` daquele repositório; o que o Seshat deve fazer está na seção 11.
- **Irmã:** importação da base de alunos (`docs/superpowers/specs/2026-11-22-importar-base-alunos-json-design.md`, PR #90). Mesmo padrão de código, testes, rota e card.

## 1. Intenção

A coordenação gera, a partir da planilha de horários e do arquivo "E-mails por professores", um JSON com os servidores da escola (professores, coordenadores, outros), as disciplinas, o que cada professor leciona (turma × disciplina) e a grade semanal (aulas e atividades fora de aula: CPIP, coordenação, regência…). O Seshat precisa importar esse JSON no tenant ativo, criar os usuários de quem tem e-mail e montar o quadro de horários das turmas — as mesmas turmas que a importação dos alunos criou.

### Metas
- Cada servidor do JSON vira um **cadastro de servidor** no tenant (com ou sem e-mail). Quem tem e-mail vira também **usuário** com o perfil `professor` e/ou `coordenador`.
- Um servidor que hoje é `nome:X` e depois chega com e-mail é **unido** ao mesmo cadastro (não duplica).
- Disciplinas criadas ou reaproveitadas pelo nome normalizado; sigla e código gerados e editáveis depois.
- Vínculos (servidor × turma × oferta) por ano/semestre; aulas em `horarios_aulas` com o professor; jornada (atividades fora de aula) numa tabela nova.
- Grade do semestre **substituída** para quem tem `grade_completa: true`; intocada para os demais.
- Reimportar o mesmo JSON não duplica nada.
- Rota `POST /api/import/professores-seshat` + card na tela Importar + script e2e.

### Não-metas
- Telas novas para ver jornada ou vínculos por semestre (só a importação e o quadro de horários atual).
- Criar turmas: elas vêm da importação dos alunos, que deve rodar antes.
- Enviar e-mail ou senha aos usuários criados.
- Mudar a importação CSV de professores existente (`POST /api/import/professores`).

### Anti-metas
- Um servidor virar dois (mesmo e-mail, ou e-mail informado depois do `nome:`).
- Uma pendência na automação (ou uma turma não encontrada aqui) apagar aulas que já existem.
- Mexer na grade de servidores ausentes do JSON ou de outro semestre.
- Remover perfis ou vínculos de disciplina cadastrados à mão.
- E-mail em texto puro no banco, em logs, na auditoria ou nas mensagens de erro.
- Dados de um tenant aparecerem em outro.

## 2. Decisões do usuário

- Quem não tem e-mail entra com `email: null` e vira usuário quando o e-mail for informado; ao informar, o cadastro `nome:` é unido (decidido na automação).
- Grade substituída por semestre só para `grade_completa: true`; servidores e disciplinas nunca apagados; `null` não sobrescreve (decidido na automação).
- **Aula dupla** (dois professores na mesma turma, dia e hora — 20 casos no JSON real): `horarios_aulas` ganha o professor (`servidor_id`) e o índice único passa a incluí-lo.
- **Disciplina:** sigla gerada pelas iniciais do nome (com sufixo se já existir) e código de modulação `A DEFINIR`; ambos editáveis na tela de Disciplinas.
- **Entrada:** rota + card na tela Importar + script e2e (como a base de alunos).
- **Coordenadores → cursos:** `servidores[].cursos` (siglas de curso, opcional, vem da automação) → `coordenador_cursos` pela sigla do curso, sem diferenciar maiúsculas; só para quem tem o perfil `coordenador` e usuário. Só acrescenta, nunca remove. Sigla não encontrada → erro do servidor ("curso X não encontrado; coordenação não ligada").

## 3. Abordagens consideradas

1. **Cadastro de servidor próprio (`servidores`) + tabelas de vínculo e jornada por semestre** — escolhida. É o mesmo desenho do responsável-contato da base de alunos: o cadastro existe sem e-mail e ganha `usuario_id` quando houver. A grade fica presa ao servidor, então dá para substituí-la por semestre sem tocar no que outros cadastraram.
2. **Grade presa ao usuário (`usuarios`)** — descartada: 40 dos 106 servidores não têm e-mail, e `usuarios` exige e-mail único; seria preciso inventar e-mails.
3. **Vínculos só em `usuario_disciplinas`** — descartada: a tabela não tem semestre nem turma, então não dá para substituir "os vínculos de 2026.2", e a oferta (disciplina × curso × turno) não diz em qual turma o professor dá aula.

## 4. Banco de dados

Migração SQL idempotente em `scripts/migrate-importar-professores-seshat.sql` (executar depois de `migrate-importar-base-alunos.sql`) + schemas Drizzle em `lib/db/src/schema/servidores.ts` e `horarios.ts`. As tabelas novas têm `escola_id` e a política RLS `tenant_isolation` (ENABLE + FORCE), como na base de alunos.

### 4.1 `servidores` (nova — cadastro do servidor)
| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | |
| `escola_id` | uuid → escolas | RLS |
| `chave_hash` | char(64) not null | SHA-256 da `chave` do JSON (a chave `email:` contém o e-mail). Único `(escola_id, chave_hash)` |
| `nome_hash` | char(64) not null | SHA-256 de `nome:<nome normalizado>` — usado para unir o cadastro sem e-mail quando o e-mail chegar |
| `nome` | text | |
| `email_encrypted` | text | AES-256-CBC (`criptografarEmail`) |
| `email_hash` | char(64) | SHA-256 do e-mail em minúsculas (mesmo hash de `usuarios.email_hash`) |
| `usuario_id` | uuid → usuarios, set null, único | |
| `perfis` | text[] | `professor`, `coordenador`, `outro`; aditivo |
| `funcoes` | text[] | texto livre (`ADM 01`, `COORD. - TDS`); aditivo |
| `abas` | text[] | abas da planilha; aditivo |
| `cargas_texto` | text | |
| `carga_horaria` | smallint | |
| `criado_em`, `atualizado_em`, `deletado_em` | timestamptz | |

Índices: único `(escola_id, chave_hash)`; `(escola_id, nome_hash)`; `(email_hash)`.

### 4.2 `servidor_vinculos` (nova — o que o servidor leciona no semestre)
`id`, `escola_id`, `servidor_id` (→ servidores, cascade), `turma_id` (→ turmas, cascade), `disciplina_oferta_id` (→ disciplina_ofertas, cascade), `ano` integer, `semestre` smallint, `turma_arquivo_emails` text, `criado_em`. Único `(servidor_id, turma_id, disciplina_oferta_id, ano, semestre)`; índice `(servidor_id, ano, semestre)`.

### 4.3 `servidor_jornada` (nova — atividades fora de aula)
`id`, `escola_id`, `servidor_id` (cascade), `ano`, `semestre`, `dia_semana` smallint (1–5), `hora_inicio` time not null, `hora_fim` time (nulo permitido: 13 itens do JSON real não têm fim), `atividade` text not null (`CPIP`, `Coordenação`, `Regência`, `Hospital`…), `texto` text, `criado_em`. Índice `(servidor_id, ano, semestre)`.

### 4.4 `horarios_aulas` (existente)
- Coluna nova `servidor_id uuid` → servidores, `ON DELETE SET NULL`, nula para os horários cadastrados à mão ou pela importação Urania.
- `uq_slot_turma` passa a `(turma_id, dia_semana, hora_inicio, ano, semestre, servidor_id) NULLS NOT DISTINCT`: entre horários sem professor a regra antiga continua igual; com professor, dois professores podem dar aula na mesma turma e hora.
- Índice novo `(servidor_id, ano, semestre)`.
- A tabela não tem `escola_id` (o tenant vem da turma); continua assim.

### 4.5 `escola_id` que já existe no banco e falta no Drizzle
`migrate-multi-tenant.sql` já deu `escola_id NOT NULL` + RLS a `disciplinas`, `disciplina_ofertas`, `usuario_disciplinas`, `horarios_aulas` e `usuarios_roles`, mas o schema Drizzle não declara a coluna (o mesmo caso de `cursos`, resolvido no PR #90). Esta entrega declara `escolaId` (nulo no Drizzle) nessas cinco tabelas, e a migração faz `ADD COLUMN IF NOT EXISTS escola_id` (nulo) para bancos que não passaram pela migração multi-tenant. A importação sempre grava `escola_id` do tenant nessas tabelas. Buscas de disciplina e oferta aceitam `escola_id` do tenant **ou nulo** (registros antigos de antes do multi-tenant). Como `disciplinas.nome` e `sigla` continuam únicos no sistema todo, criar uma disciplina que já existe em outra escola vira erro "disciplina já existe em outra escola" (igual a cursos).

`usuarios`, `roles` e `turnos` são usados como estão.

## 5. Contrato aceito

Corpo = o JSON v1 inteiro (~650 KB no exemplo real; limite do Express 10 MB). Zod em `lib/importar-professores-seshat/contrato.ts`:
- `versao === 1` (senão 400), `ano` inteiro, `semestre` 1 ou 2.
- `servidores[]` (obrigatório): `chave`, `nome` obrigatórios; `email`, `perfis`, `funcoes`, `cursos`, `abas`, `cargas_texto`, `carga_horaria`, `grade_completa` (ausente = `false`).
- `disciplinas[]`: `chave`, `nome`.
- `vinculos[]`: `servidor`, `turma`, `disciplina`, `turno`, `turma_arquivo_emails`.
- `aulas[]`: `servidor`, `turma`, `disciplina`, `dia_semana` (1–5), `hora_inicio`, `hora_fim` (`HH:MM`), `celula`.
- `jornada[]`: `servidor`, `dia_semana`, `hora_inicio`, `hora_fim` (nulo), `atividade`, `texto`.
- Listas `null` = vazias; texto vazio = `null`; campos desconhecidos ignorados.
- Sem tenant → 400; permissão `import:execute`.

## 6. Regras da importação

### 6.1 Normalização
`normalizar(texto)` = a mesma da automação: NFKD, sem marcas de acento, maiúsculas, espaços colapsados. Usada para nome de servidor (`nome:`), nome de disciplina e comparação de turno.

### 6.2 Disciplinas (passo 1)
Para cada `disciplinas[]`:
- Procura entre as disciplinas existentes uma com `normalizar(nome) === chave` (lista carregada uma vez; são poucas). Achou → reaproveita, não muda nada.
- Não achou → cria com `nome` do JSON, `sigla` = iniciais das palavras do nome, sem as palavras de ligação (`de, da, do, das, dos, e, em, para, a, o, as, os, com, na, no`), maiúsculas, sem acento, até 20 caracteres (ex.: "Modelagem de Dados" → `MD`; nome de uma palavra → as 3 primeiras letras). Se a sigla já existir: `MD2`, `MD3`… Código de modulação `A DEFINIR`.
- Erro na criação → erro da disciplina; vínculos e aulas que a usam viram erro do servidor (6.5).

### 6.3 Servidores (passo 2, cada um na sua transação)
- `chave_hash = sha256(chave)`, `nome_hash = sha256("nome:" + normalizar(nome))`, `email_hash = sha256(lower(email))`.
- **Procura:** por `chave_hash`. Não achou e o JSON tem e-mail → procura cadastro **sem e-mail** com o mesmo `nome_hash`; se houver exatamente um, é o mesmo servidor: **união** (passa a ter a chave `email:`, o e-mail e o usuário). Mais de um → não une, cria novo e avisa nos erros ("nome ambíguo para união").
- **Novo:** cria com os campos do JSON.
- **Existente:** campos não-nulos substituem (`nome`, `cargas_texto`, `carga_horaria`, e-mail); `perfis`, `funcoes`, `abas` em união; nunca apaga. O `nome_hash` acompanha o nome atual.
- **Usuário** (só com e-mail):
  - Se o servidor já tem `usuario_id` → só garante os perfis.
  - Senão procura `usuarios` do tenant pelo `email_hash`. Achou → liga (se esse usuário já está ligado a outro servidor, erro "usuário já ligado a outro servidor" e não liga). Não achou, mas o insert viola o `email_hash` único (o usuário é de outra escola e o RLS o esconde) → erro "e-mail já usado em outra escola" (o cadastro do servidor é gravado mesmo assim, sem usuário; insert em savepoint).
  - Não achou → cria o usuário no tenant: `nome`, e-mail criptografado, `email_hash`, `codigo_acesso` aleatório, senha temporária aleatória (bcrypt), `primeiro_acesso = true` — mesmo padrão de `POST /api/import/professores`, mais `escola_id`.
  - **Perfis:** `professor` → role `professor`; `coordenador` → role `coordenador`; `outro` → nenhum (o usuário é criado sem perfil, e o administrador atribui depois; hoje nenhum "outro" tem e-mail). `usuarios_roles` só ganha linhas (`ON CONFLICT DO NOTHING`). Role ausente no banco → erro do servidor ("perfil professor não cadastrado") sem abortar os outros; o usuário não é criado sem perfil.

### 6.4 Turmas e ofertas (resolução, sem gravar turmas)
- **Turma:** por `sigla` sem diferenciar maiúsculas no tenant (`deletado_em` nulo). Nenhuma → "turma X não encontrada (importe a base de alunos antes)"; mais de uma → "turma X ambígua". Cache por sigla.
- **Turno:** por `normalizar(nome)` em `turnos`; não existe → erro (os turnos vêm da importação dos alunos).
- **Oferta:** `(disciplina, curso da turma, turno do vínculo)`; procura e cria se faltar (`ON CONFLICT DO NOTHING` no `uq_disciplina_oferta`, depois lê). Cache por chave.
- **Aula:** usa a oferta do vínculo com o mesmo `(servidor, turma, disciplina)`; sem vínculo correspondente → erro da aula.

### 6.5 Grade (passo 3, por servidor, cada um na sua transação)
Para cada servidor do JSON gravado com sucesso:
- `grade_completa: false` → nada da grade dele é tocado (conta como "mantido").
- `grade_completa: true`:
  1. Resolve todos os vínculos e aulas dele (6.4). **Se algum falhar, a grade dele não é tocada** (conta como "mantido") e os erros vão para a resposta — uma turma ausente aqui equivale a uma pendência na automação.
  2. Apaga `servidor_vinculos`, `horarios_aulas` e `servidor_jornada` com o `servidor_id` dele e o `ano`/`semestre` do JSON.
  3. Insere os vínculos, as aulas (`turma_id`, `disciplina_oferta_id`, `servidor_id`, dia, início, fim, ano, semestre) e a jornada do JSON. Itens idênticos repetidos no JSON entram uma vez (há 7 repetições de jornada no exemplo real).
  4. Se o servidor tem usuário: garante `usuario_disciplinas (usuario, oferta)` para cada vínculo. **Nunca remove** linhas de `usuario_disciplinas` (podem ter sido cadastradas à mão).
- Servidores ausentes do JSON e outros semestres não são tocados.
- Vínculos, aulas e jornada que apontam para uma chave ausente de `servidores[]` → erro.

### 6.6 Resposta e auditoria
```json
{
  "servidores": { "criados": 0, "atualizados": 0, "unidos": 0 },
  "usuarios": { "criados": 0, "ligados": 0 },
  "disciplinas": { "criadas": 0, "existentes": 0 },
  "ofertas": { "criadas": 0 },
  "grade": { "substituidas": 0, "mantidas": 0, "vinculos": 0, "aulas": 0, "jornada": 0 },
  "erros": ["Servidor \"Nome\": turma \"X\" não encontrada", "..."],
  "imported": 0
}
```
`imported` = servidores criados + atualizados. Mensagens identificam o servidor pelo **nome**, nunca pelo e-mail ou pela chave. Erros do banco viram texto genérico (não vazam parâmetros). Auditoria: um `registrarAuditoria` para `servidores`, `disciplinas` e `horarios_aulas`, só com contagens.

## 7. Telas

- `pages/importar/index.tsx`: card "7. Importar Professores e Grade (JSON)", mesmo formato do card da base de alunos: escolhe o `.json`, mostra ano/semestre e quantos servidores, vínculos e aulas foram lidos, envia, mostra o resultado e a lista de erros. Aviso fixo: "Importe a base de alunos antes — as turmas vêm dela."
- Nenhuma outra tela muda. O quadro de horários atual continua mostrando as aulas por turma (agora também as importadas).

## 8. Arquitetura do código

```
lib/db/src/schema/servidores.ts              servidores, servidor_vinculos, servidor_jornada
lib/db/src/schema/horarios.ts                servidor_id + índice único novo
lib/db/src/schema/index.ts                   exporta o novo arquivo
scripts/migrate-importar-professores-seshat.sql   DDL idempotente + RLS
artifacts/api-server/src/lib/importar-professores-seshat/
  contrato.ts            Zod do JSON v1
  regras.ts              puras: normalizar, hashes, sigla da disciplina, mescla/união, dedupe
  repositorio.ts         interface das operações de banco
  repositorio-drizzle.ts implementação (Drizzle + withTenant, savepoints para unicidade)
  importar.ts            orquestra disciplinas → servidores → grade
artifacts/api-server/src/routes/import.ts    POST /professores-seshat
artifacts/api-server/src/scripts/e2e-importar-professores-seshat.ts
artifacts/seshat/src/pages/importar/professores-seshat-card.tsx (+ index.tsx)
lib/api-spec/openapi.yaml                    rota nova
nginx/nginx.conf, nginx.prod.conf            600s também para a rota nova
.specs/features/import-professores-seshat.md + import.md (tabela)
.claude/skills/seshat-import-professores     seção sobre o JSON
```

## 9. Testes (Vitest, `artifacts/api-server/src/tests/`, dados sintéticos)

- `importar-professores-seshat-regras.test.ts` (puro): `normalizar` igual à da automação (acentos, espaços, maiúsculas); sigla por iniciais, palavra única, palavras de ligação, sufixo quando ocupada, limite de 20; mescla (`null` não sobrescreve) e união de listas; dedupe.
- `importar-professores-seshat.test.ts` (`importar.ts` sobre repositório em memória):
  - servidor com e-mail → servidor + usuário + perfil `professor`; coordenador → perfil `coordenador`; `outro` → sem perfil;
  - servidor sem e-mail → só cadastro; reimportado com e-mail → **unido** (um cadastro, usuário criado);
  - dois cadastros sem e-mail com o mesmo nome → não une;
  - usuário já existente no tenant → ligado, não duplicado; em outra escola → erro, servidor gravado;
  - **reimportar o mesmo JSON → mesmas contagens no banco, nada duplicado** (servidores, usuários, disciplinas, ofertas, vínculos, aulas, jornada, usuario_disciplinas);
  - `grade_completa: true` substitui (aula removida do JSON some; outro semestre fica);
  - `grade_completa: false` mantém a grade existente;
  - turma não encontrada → grade daquele servidor mantida, erro, os outros seguem;
  - servidor ausente do JSON → grade intocada;
  - dois professores na mesma turma/dia/hora → duas aulas;
  - disciplina existente com acento/maiúsculas diferentes → reaproveitada; sigla ocupada → sufixo;
  - `usuario_disciplinas` manual não é removida;
  - mensagens de erro não contêm e-mail.
- `importar-professores-seshat-rota.test.ts` (supertest): 401, 403, 400 sem tenant, 400 versão ≠ 1, 200 com o formato da resposta, auditoria sem e-mail.
- `importar-professores-seshat-schema.test.ts`: colunas e índices das tabelas novas no Drizzle.
- **E2E** (`scripts/e2e-importar-professores-seshat.ts`): Postgres de desenvolvimento com o schema aplicado, base de alunos importada antes; importa o JSON duas vezes e imprime só contagens de linhas por tabela (nenhum dado pessoal). Critério: sem erro fatal; contagens iguais após a segunda rodada.

## 10. Chamadas do construtor (para conferir)

- Chave e e-mail do servidor guardados só como hash/cifrado (a chave `email:` contém o e-mail).
- União `nome:` → `email:` só com exatamente um cadastro sem e-mail de nome normalizado idêntico.
- Usuário criado sem envio de e-mail; acesso pelo fluxo de primeiro acesso/recuperação já existente.
- Role ausente não é criada pela importação (roles têm permissões); vira erro.
- Uma falha de resolução (turma/turno/disciplina) num servidor mantém a grade inteira dele, em vez de substituir parcialmente.
- `usuario_disciplinas` só cresce.
- `horarios_aulas.servidor_id` com `ON DELETE SET NULL`; índice único com `NULLS NOT DISTINCT` (PostgreSQL ≥ 15).
- Itens idênticos repetidos no JSON entram uma vez.
- Nome exato dos componentes e textos do card.
