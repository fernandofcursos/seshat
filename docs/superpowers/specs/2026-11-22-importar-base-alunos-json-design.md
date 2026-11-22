# Importar Base de Alunos (JSON v1) — Design

- **Data:** 2026-11-22
- **Status:** aguardando aprovação
- **Branch:** `feat/importar-base-alunos-json`
- **Origem do JSON:** automação `importar_base_dados_alunos_seshat` (repositório `automacao_etsm`), contrato versão 1 — seções 5, 6, 11 e 12 do design dela.

## 1. Intenção

A secretaria gera, a partir do Banco Geral, um JSON com alunos, responsáveis e turmas. O Seshat precisa importar esse JSON no tenant (escola) ativo, sem duplicar alunos em importações repetidas e sem perder dados que já estão no Seshat. Hoje o Seshat só importa nome, registro e turma (`POST /api/import/estudantes`).

### Metas
- Ficha do aluno com os campos do Banco Geral: filiação 1 (`nome_mae`), filiação 2, sexo, CPF (criptografado), telefones, ANEE, data de matrícula, ID do Banco Geral.
- Responsável como **contato do aluno** (nome, CPF criptografado, telefones, e-mail opcional), com `usuario_id` opcional; vínculo responsável–aluno com parentesco e "legal".
- Importação do JSON inteiro por uma rota nova e um card na tela Importar, com contagens, erros por aluno e auditoria.
- Turmas, cursos e turnos que faltam são criados no tenant; os que já existem (importados ou cadastrados à mão) são reaproveitados.

### Não-metas
- Casar com alunos que já estão no Seshat sem chave — a base atual é só de teste (decisão do usuário).
- Criar contas de usuário para responsáveis na importação.
- Usar a matrícula (`Lista_assin`) como identificador.
- Mudar a importação CSV de estudantes existente.

### Anti-metas
- Um aluno virar dois por causa da chave.
- A importação apagar algo ou sobrescrever valor existente com vazio.
- CPF em texto puro no banco, em logs ou na auditoria.
- Quebrar o portal do responsável (`responsaveis_estudantes`) ou telas que usam `estudantes.turma_id`.
- Dados de um tenant aparecerem em outro.

## 2. Decisões do usuário

- Alunos hoje no Seshat são de teste: identidade é só a `chave` do JSON.
- A importação usa o **tenant ativo** (`req.escolaId` do JWT) e vincula alunos, turmas, responsáveis etc. a ele.
- Turmas, turnos e módulos podem já existir (importados ou manuais): reaproveitar; criar o que falta.
- Sigla da turma = a do JSON; coluna `turmas.sigla` passa a `varchar(150)`.
- Módulo: `1`→`I`, `2`→`II` … `6`→`VI`; para "Único" criar as opções **Bimestre**, **Semestre** e **Anual**.
- Abordagem: rota nova dedicada + card novo (opção 1).

## 3. Abordagens consideradas

1. **Rota nova `POST /api/import/alunos-seshat` + card "6. Importar Base de Alunos (JSON)"** — escolhida. Regras puras (sem banco) separadas da gravação, testáveis a fundo; cada aluno em sua própria transação.
2. **Estender `POST /api/import/estudantes`** — descartada: aquela rota é por linhas de planilha com chave `registro`; misturar as duas regras quebraria o comportamento atual.

## 4. Banco de dados

Migração SQL em `scripts/migrate-importar-base-alunos.sql` (idempotente, `IF NOT EXISTS`) + schemas Drizzle atualizados. As três tabelas novas têm `escola_id` e recebem a mesma política RLS `tenant_isolation` de `migrate-multi-tenant.sql` (ENABLE + FORCE). `cursos.escola_id` já existe no banco (migração multi-tenant) e passa a constar no schema Drizzle.

### 4.1 `estudantes` (colunas novas, todas opcionais)
| Coluna | Tipo | Observação |
|---|---|---|
| `chave_importacao` | text | chave do JSON; índice único parcial `(escola_id, chave_importacao) WHERE chave_importacao IS NOT NULL AND deletado_em IS NULL` |
| `id_banco_geral` | text | não é único (há IDs repetidos no Banco) |
| `nome_mae` | text | Filiação 1 |
| `filiacao_2` | text | |
| `sexo` | text | valor como vem ("Feminino"/"Masculino") |
| `cpf_encrypted` | text | AES-256-CBC (`criptografarEmail`/`descriptografarEmail` de `lib/crypto.ts`) |
| `cpf_hash` | char(64) | SHA-256 dos 11 dígitos, para busca futura |
| `telefones` | text[] | como vêm, aditivo |
| `anee` | text | "NÃO", "SIM"… como vem |
| `data_matricula` | date | |

### 4.2 `estudante_turmas` (nova)
`id`, `escola_id`, `estudante_id` (cascade), `turma_id` (restrict), `criado_em`; único `(estudante_id, turma_id)`. `estudantes.turma_id` continua obrigatório e é a **turma principal** (a primeira válida do JSON na criação; nunca trocada pela importação). A turma principal também é gravada em `estudante_turmas`.

### 4.3 `responsaveis` (nova — contato)
`id`, `escola_id`, `chave_hash` char(64) (SHA-256 da `chave` do JSON — a chave `cpf:…` contém o CPF), `nome`, `cpf_encrypted`, `cpf_hash`, `telefones` text[], `email_encrypted`, `email_hash`, `usuario_id` (→ usuarios, set null, único), `criado_em`, `atualizado_em`, `deletado_em`. Único `(escola_id, chave_hash)`.

### 4.4 `responsavel_estudantes` (nova — vínculo do contato)
`id`, `escola_id`, `responsavel_id` (cascade), `estudante_id` (cascade), `parentesco` text, `legal` boolean default true, `criado_em`, `atualizado_em`; único `(responsavel_id, estudante_id)`.

### 4.5 `responsaveis_estudantes` (existente — usuário–aluno, portal)
Sem mudança de estrutura. Passa a ser **derivada**: quando um `responsaveis` tem `usuario_id`, para cada vínculo dele em `responsavel_estudantes` existe a linha `(usuario_id, estudante_id)` (insert `ON CONFLICT DO NOTHING`). Nunca removida pela importação.

### 4.6 Turmas e cursos
- `turmas.sigla` → `varchar(150)`.
- `turmas.modulo` → `varchar(10)`; check passa a `I…VI, Bimestre, Semestre, Anual`; `MODULOS` e o select da tela de turmas ganham as três opções.
- `cursos.sigla` → `varchar(30)` (Zod `max(30)`): siglas como `Cuidador_Infantil` (17) não cabem em 4. *(Chamada do builder.)*

## 5. Contrato aceito

Corpo = o JSON v1 inteiro (limite atual do Express: 10 MB; o JSON real tem ~1,5 MB). Validação Zod: `versao === 1` (senão 400), `turmas[]`, `estudantes[]` com os campos da seção 6 do design da automação; campos desconhecidos ignorados. Sem tenant → 400 "Contexto de escola não definido." Permissão `import:execute`.

## 6. Regras da importação

Gerais: **nunca apaga; `null` não sobrescreve; listas aditivas** (acrescenta itens novos, compara telefones pelos dígitos e e-mails sem diferenciar maiúsculas); texto vazio é tratado como `null`. Um valor não-nulo do JSON substitui o valor atual.

### 6.1 Turmas (passo 1, antes dos alunos)
Para cada item de `turmas[]` usado por algum aluno:
- **Turno:** por `nome` sem diferenciar maiúsculas; cria se não existir (tabela global).
- **Curso:** procura no tenant por `sigla` = `sigla_curso` ou `nome` = `curso` (sem diferenciar maiúsculas); cria com `sigla = sigla_curso`, `nome = curso` se não existir. Se a sigla ou o nome já existirem em outro curso do tenant, usa esse curso; se a criação violar a unicidade global (curso de outra escola), erro da turma "curso já existe em outra escola".
- **Turma:** por `sigla` sem diferenciar maiúsculas no tenant. Mais de uma → erro da turma ("sigla ambígua"). Não existe → cria com `sigla`, `descricao = sigla`, `curso_id`, `modulo` (regra abaixo), `turma_turnos` com o turno. Existe → não muda sigla, curso nem descrição; preenche `modulo` só se vazio; acrescenta o turno em `turma_turnos` se faltar.
- **Módulo:** `"1".."6"` → `I..VI`; `"Único"` com `periodo` contendo "bimestre" → `Bimestre`, contendo "semestre" → `Semestre`, contendo "anual"/"ano" → `Anual`; `"Único"` sem período → `null` (a completar na tela). *(Chamada do builder para o sem-período.)*
- Turma que falhar vira erro no retorno; os alunos dela recebem erro dessa turma.

### 6.2 Alunos
Cada aluno numa transação `withTenant(req.escolaId)` (RLS ativo); erro em um não aborta os outros.
- Procura por `(escola_id, chave_importacao)`.
- **Novo:** precisa de ao menos uma turma válida (senão erro do aluno, não cria). `registro = "BG-" + id_banco_geral` (sem ID: `"BG-" + 8 primeiros hex do SHA-256 da chave`); se já existir, sufixo `-2`, `-3`…. Como `registro` é único no sistema todo e o RLS esconde outros tenants, a violação de unicidade (23505) no insert também leva ao próximo sufixo (até 20 tentativas, depois erro do aluno). `turma_id` = primeira turma válida da lista.
- **Existente:** campos não-nulos do JSON substituem; nulos não mexem. `turma_id` e `registro` não mudam.
- Campos: `nome`, `data_nascimento`, `sexo`, `nome_mae` ← `filiacao_1`, `filiacao_2`, `cpf` (criptografa; hash dos dígitos), `anee`, `data_matricula`, `id_banco_geral`, `telefones` (união).
- `email` do aluno → `estudante_emails` tipo `proprio`, acrescentado se não houver igual.
- `turmas` → `estudante_turmas` (aditivo). Turma inválida → erro "turma X" no retorno, o aluno segue com as válidas.

### 6.3 Responsáveis
Para cada item de `responsaveis` do aluno:
- Procura `responsaveis` por `(escola_id, sha256(chave))`. Novo → cria. Existente → campos não-nulos substituem (`nome`, `cpf`, `email`), `telefones` em união.
- `cpf:` → compartilhado entre irmãos naturalmente (mesma chave). `aluno:<chave>|<parentesco>` → só daquele aluno (a chave contém a do aluno).
- Vínculo `responsavel_estudantes (responsavel, aluno)`: cria ou atualiza `parentesco`/`legal` se não-nulos.
- E-mail informado e `usuario_id` vazio: se existir usuário do tenant com o mesmo `email_hash`, liga `usuario_id`. A importação **não cria usuário**.
- Com `usuario_id`: garante as linhas em `responsaveis_estudantes` (4.5).
- **Fluxo de usuário existente:** ao criar um usuário em `POST /api/usuarios`, se o e-mail bater com o `email_hash` de um `responsaveis` sem usuário no tenant, liga e deriva os vínculos. *(Chamada do builder: é o "vira usuário quando tiver e-mail".)*

### 6.4 Resposta e auditoria
```json
{
  "estudantes": { "criados": 0, "atualizados": 0 },
  "responsaveis": { "criados": 0, "atualizados": 0 },
  "turmas": { "criadas": 0, "existentes": 0 },
  "cursos": { "criados": 0 }, "turnos": { "criados": 0 },
  "erros": ["Aluno \"Nome\": turma \"X\" não encontrada/ambígua", "..."],
  "imported": 0
}
```
`imported` = criados + atualizados (compatível com o card atual). Auditoria: um `registrarAuditoria` por tabela tocada (`estudantes`, `responsaveis`, `turmas`), como as importações atuais, com as contagens em `dadosDepois`; **nunca** CPF, telefones ou chaves.

## 7. Ficha do aluno e telas

- `GET /api/estudantes/:id` passa a devolver `nomeMae`, `filiacao2`, `sexo`, `cpf` **mascarado** (`***.***.*89-01`), `telefones`, `anee`, `dataMatricula`, `idBancoGeral`, `turmas` (sigla de cada `estudante_turmas`) e `contatos` (responsáveis-contato: nome, parentesco, legal, telefones, se tem usuário). OpenAPI + Orval atualizados. *(Chamada do builder: CPF completo não aparece na tela nesta entrega.)*
- `pages/estudantes/detail.tsx`: card "Dados do Banco Geral" e card "Contatos / Responsáveis" (somente leitura).
- `pages/importar/index.tsx`: card "6. Importar Base de Alunos (JSON)" — escolhe o `.json`, mostra contagem de alunos/turmas lidas, envia, mostra o resultado e a lista de erros.
- `pages/turmas`: select de módulo com Bimestre/Semestre/Anual.

## 8. Arquitetura do código

```
lib/db/src/schema/estudantes.ts              colunas novas
lib/db/src/schema/estudante-turmas.ts        nova
lib/db/src/schema/responsaveis.ts            responsaveis + responsavel_estudantes
lib/db/src/schema/turmas.ts, cursos.ts       tamanhos e módulos
scripts/migrate-importar-base-alunos.sql     DDL idempotente
artifacts/api-server/src/lib/importar-base-alunos/
  contrato.ts      Zod do JSON v1
  regras.ts        funções puras: mesclar campos (null não sobrescreve), unir listas,
                   mapear módulo, gerar registro, hash de chave
  repositorio.ts   interface com as operações de leitura/gravação (buscar aluno por chave,
                   inserir/atualizar aluno, turmas, responsáveis, vínculos…)
  repositorio-drizzle.ts  implementação real (Drizzle, withTenant)
  importar.ts      orquestra turmas → alunos → responsáveis sobre a interface
artifacts/api-server/src/routes/import.ts    POST /alunos-seshat
.specs/features/import-base-alunos.md        spec + casos de teste
.claude/skills/seshat-import-estudantes      seção nova sobre o JSON
```

## 9. Testes (Vitest, `artifacts/api-server/src/tests/`)

- `importar-base-alunos-regras.test.ts` (puro): `null` não sobrescreve; não-nulo substitui; texto vazio = null; telefones aditivos sem repetir (comparação por dígitos); módulo 1–6, Único+bimestre, Único sem período; registro `BG-` com sufixo; hash da chave estável.
- `importar-base-alunos.test.ts` (`importar.ts` sobre um repositório em memória que implementa a mesma interface — os testes existentes simulam o Drizzle por cadeia de chamadas, o que não serve para provar upsert; mais um teste de rota com supertest para 401/403/400 e formato da resposta): 401/403/400 (sem tenant, versão ≠ 1); cria e depois atualiza o mesmo aluno (upsert, sem duplicar); segunda importação com campos `null` mantém valores; turmas aditivas (aluno com 2 turmas, reimportação com 1 não remove); **irmãos com o mesmo `cpf:` → um responsável, dois vínculos**; **responsável `aluno:` não é compartilhado** (dois alunos com mesmo nome de mãe sem CPF → dois responsáveis); turma inexistente criada; sigla ambígua vira erro só daquele aluno e os outros importam; CPF gravado criptografado; usuário existente com o mesmo e-mail é ligado e `responsaveis_estudantes` derivado.
- Teste local opcional com o JSON real (fora do repositório, só contagens impressas).

## 10. Deixado para o construtor
- Nome exato dos componentes React e textos dos cards.
- Organização interna de `importar.ts` e do repositório.
