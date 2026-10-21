# Import: Planilha de Docentes (.xlsx)

**Data:** 2026-10-20
**Status:** spec aprovada

---

## Visão Geral

Importação unificada a partir de uma planilha `.xlsx` contendo turno, turma, disciplina e e-mail do docente. O sistema pré-processa a planilha, extrai as 4 entidades (cursos, turmas, disciplinas, professores) e executa os imports na ordem correta. O usuário visualiza um preview antes de confirmar.

---

## Formato da Planilha

- Arquivo: `.xlsx`, múltiplas abas (cada aba é processada independentemente com as mesmas regras)
- Tamanho máximo: 5 MB
- Colunas esperadas (case-insensitive, ordem qualquer):

| Coluna | Obrigatória | Descrição |
|---|---|---|
| `TURNO` | Sim | Nome do turno (ex: `Matutino`) |
| `TURMA` | Sim | Sigla da turma com sufixo de período (ex: `APF_MATUTINO (2026.2)`) |
| `DISCIPLINA` | Sim | Nome da disciplina |
| `EMAIL` | Não | E-mail do docente responsável |

**Linha válida:** deve ter valor em Turno, Turma e Disciplina. Email pode ser vazio (disciplina sem professor ainda). Linhas com cabeçalho repetido (ex: linha que contém "TURNO TURMA DISCIPLINA") são ignoradas automaticamente.

---

## Regras de Extração

### Curso
- **Sigla:** texto da coluna Turma antes do primeiro `_`
  - Ex: `APF_MATUTINO (2026.2)` → sigla `APF`
- Deduplicado por `sigla`

### Turma
- **Sigla:** texto da coluna Turma sem o sufixo `(AAAA.S)`
  - Ex: `APF_MATUTINO (2026.2)` → sigla `APF_MATUTINO`
- **Turno:** coluna Turno, valor direto
- **Ano e semestre:** extraídos do sufixo `(AAAA.S)` da coluna Turma
  - Ex: `(2026.2)` → ano `2026`, semestre `2`
  - Se ausente: ano e semestre ficam nulos (permitido pelo schema)
- Deduplicado por `(sigla, turnoNome, ano, semestre)`

### Disciplina
- **Nome:** coluna Disciplina, valor direto
- **Curso:** derivado da sigla extraída da turma (busca por sigla na tabela `cursos`)
- **Turno:** coluna Turno, valor direto
- Deduplicado por `(nome, cursoSigla, turnoNome)`

### Professor
- **Email:** coluna Email — ignorado se vazio
- **Nome:** parte do email antes do `@` com capitalização automática
  - Ex: `meirenascimento262@gmail.com` → `Meirenascimento262` (pode ser corrigido depois)
- **Vinculações:** um mesmo email pode aparecer em múltiplas linhas (múltiplas disciplinas) — o usuário é criado uma única vez e vinculado a todas as disciplinas encontradas
- Deduplicado por `email`

---

## Pipeline de Importação (ordem obrigatória)

```
1. parse xlsx → linhas normalizadas de todas as abas
2. extrair e deduplicar cursos
3. extrair e deduplicar turmas
4. extrair e deduplicar disciplinas
5. extrair e deduplicar professores (agrupados por email)
6. persistir: cursos → turmas → disciplinas → professores
7. retornar relatório consolidado
```

Cada etapa reutiliza a lógica dos endpoints de import existentes internamente. Erros em linhas individuais são registrados no relatório mas não interrompem o pipeline.

---

## API

### Endpoint

```
POST /api/import/planilha-docentes
Content-Type: multipart/form-data
```

**Query params:**
- `?dry=true` — modo preview: processa e valida, mas não persiste nada

**Permissão:** `import:execute`

**Multipart field:** `file` (arquivo `.xlsx`)

### Response

```json
{
  "dry": true,
  "cursos": {
    "novos": 3,
    "existentes": 1,
    "erros": []
  },
  "turmas": {
    "novas": 8,
    "existentes": 2,
    "erros": []
  },
  "disciplinas": {
    "novas": 45,
    "existentes": 12,
    "erros": ["Linha 23 (aba Matutino): disciplina sem curso válido"]
  },
  "professores": {
    "novos": 12,
    "existentes": 5,
    "sem_email": 8,
    "erros": []
  }
}
```

**Erros críticos** (impedem confirmação na UI): arquivo inválido, nenhuma linha válida encontrada, falha de parse.

**Erros de linha** (registrados no relatório, não impedem confirmação): turma sem `_`, ano/semestre inválido, curso não encontrado para a disciplina, email malformado.

---

## Frontend

**Localização:** nova seção na página `/importar` existente (`artifacts/seshat/src/pages/importar/index.tsx`)

**Fluxo:**

1. Card "Planilha de Docentes (.xlsx)" com input de arquivo
2. Ao selecionar arquivo → botão "Analisar"
3. Análise chama `POST ?dry=true`:
   - Loading state no botão
   - Exibe accordion com 4 seções: Cursos / Turmas / Disciplinas / Professores
   - Cada seção mostra: contagem de novos + existentes + lista de erros de linha
4. Botão "Confirmar Importação" habilitado somente se não há erros críticos
5. Ao confirmar → chama `POST` sem dry:
   - Exibe relatório final
   - Toast de sucesso com contagens

---

## Tratamento de Erros

| Situação | Comportamento |
|---|---|
| Arquivo não é `.xlsx` | HTTP 400 com mensagem clara |
| Arquivo > 5 MB | HTTP 400 |
| Nenhuma linha válida encontrada | HTTP 422, `"erros": ["Nenhuma linha válida encontrada"]` |
| Turma sem `_` | Linha ignorada, registrada em `erros` |
| Sufixo `(AAAA.S)` ausente na turma | Ano e semestre ficam nulos |
| Curso não encontrado para disciplina | Disciplina ignorada, registrada em `erros` |
| Email malformado | Professor ignorado, registrada em `erros` |
| Falha parcial em um import de entidade | Continua para a próxima entidade, registra erros |

---

## Dependências Técnicas

- **Biblioteca xlsx:** `xlsx` (SheetJS) — instalar em `artifacts/api-server` se não presente
- **Imports reutilizados internamente:** lógica de `POST /api/import/cursos`, `/turmas`, `/disciplinas`, `/professores` extraída em funções reutilizáveis

---

## Arquivos a criar/modificar

| Arquivo | Ação |
|---|---|
| `artifacts/api-server/src/routes/import-planilha.ts` | Criar — endpoint + pipeline |
| `artifacts/api-server/src/index.ts` | Modificar — registrar rota |
| `artifacts/api-server/src/routes/import.ts` | Modificar — extrair lógica de cada entidade em funções exportáveis |
| `artifacts/seshat/src/pages/importar/index.tsx` | Modificar — adicionar card planilha |
