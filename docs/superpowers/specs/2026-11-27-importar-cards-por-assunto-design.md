# Tela Importar: um card por assunto, formato detectado pelo arquivo — design

- **Data:** 2026-11-27
- **Caminho:** arquitetural (reestrutura a tela e cria a camada de formatos)
- **Tela:** `/importar` — `artifacts/seshat/src/pages/importar/`

## Intenção

A tela Importar tem 8 cards, cada um preso a um formato, e está poluída. O usuário quer **um card por assunto**;
ao subir o arquivo, o sistema identifica o formato (JSON, XLSX, CSV) e decide como importar.
Além disso, **escolher arquivo não funciona**: clicar na área não abre o seletor, e arrastar e soltar não faz nada.

## Situação atual

| Card | Formato | Rota |
|---|---|---|
| Planilha de Docentes | `.xlsx` (analisar `?dry=true` → importar) | `POST /api/import/planilha-docentes` (FormData) |
| 1. Cursos | `.csv` | hook `useImportCursos` (api-client) |
| 2. Disciplinas | `.csv` | `useImportDisciplinas` |
| 3. Professores | `.csv` | `useImportProfessores` |
| 4. Turmas | `.csv` | `useImportTurmas` |
| 5. Estudantes | `.csv` | `useImportEstudantes` |
| 6. Base de Alunos | `.json` v1 (Banco Geral) | `POST /api/import/alunos-seshat` |
| 7. Professores e Grade | `.json` v1 (grade) | `POST /api/import/professores-seshat` |

Todas as áreas usam `<input type="file" class="hidden">` + `ref.click()`; nenhuma trata `drop`.

## Objetivos

- 5 cards: **Alunos**, **Professores** (em destaque, no alto) e **Cursos**, **Disciplinas**, **Turmas** (linha menor abaixo).
- Formatos aceitos por card:
  - Alunos: JSON do Banco Geral (v1, `estudantes[]`) · CSV (template de estudantes).
  - Professores: JSON da grade (v1, `servidores[]`) · Planilha `.xlsx` de docentes · CSV (template de professores).
  - Cursos, Disciplinas, Turmas: CSV (templates atuais).
- Área de arquivo única: **clique, teclado (Enter/Espaço) e arrastar-e-soltar**; borda realçada ao arrastar por cima.
- Ao escolher o arquivo, o card **reconhece** o formato pela extensão, **confere o conteúdo** e mostra
  "✓ Reconhecido: <formato> — <contagens>". Importar só no clique do botão.
  - `.xlsx`: mantém o fluxo **Analisar** (pré-visualização) → **Importar**.
  - CSV: mantém a prévia das primeiras linhas.
- Arquivo recusado (extensão não aceita, conteúdo de outro card, vazio, JSON inválido): aviso dizendo o que é e
  **em qual card usar**; botão desabilitado.
- Resultado no próprio card, como hoje (Cobertura + "Copiar resumo" nos JSONs; tabela da planilha; resumo do CSV).
- Botão **Template** em cada card baixa o CSV de exemplo (em Alunos/Professores, refere-se ao formato CSV).
- Texto de topo com a ordem: "Alunos → Professores" (ou, sem o JSON, Cursos → Disciplinas → Turmas → Alunos → Professores).

## Não-objetivos

- Mudar rotas da API ou contratos (JSON v1, CSV, planilha).
- Detecção no servidor; um card único para tudo.
- Mudar o conteúdo dos templates CSV.

## Anti-objetivos

- Importar um arquivo no lugar errado sem o usuário perceber (ex.: JSON de professores no card de Alunos).
- Importar ao soltar o arquivo, sem confirmação.

## Abordagens

1. **Componente genérico com "formatos" plugáveis (escolhida).** Um `CardImportacao` recebe a lista de formatos do assunto;
   cada formato declara extensão, leitura/validação, envio e exibição do resultado. Área de arquivo única corrige o clique e
   o arrastar uma vez para todos.
2. Manter os cards antigos dentro de abas por formato — descartada: o usuário ainda escolhe o formato e o conserto fica em 4 lugares.
3. Detecção no servidor com rota única — descartada: exige mudar a API; xlsx e CSV hoje são lidos no navegador.

## Desenho

### Componentes (`artifacts/seshat/src/pages/importar/`)

- **`area-arquivo.tsx`** — `AreaArquivo({ aceita: string[], nome: string | null, detalhe?: ReactNode, onArquivo(file: File) })`.
  `<label>` envolvendo `<input type="file" class="sr-only">` (o navegador abre o seletor nativamente, sem `ref.click()`);
  `onDragOver`/`onDragLeave`/`onDrop` com `preventDefault`, estado "arrastando" para o realce; o arquivo solto passa pela
  mesma `onArquivo`. Focável e acionável por teclado.
- **`formatos.ts`** — tipos e funções puras:
  - `Formato<L, R>`: `id`, `rotulo` (ex.: "JSON do Banco Geral"), `extensoes` (ex.: `[".json"]`),
    `ler(file): Promise<Leitura<L>>` (`{ ok: true; dados: L; resumo: string }` ou `{ ok: false; erro: string }`),
    `analisar?(dados)` (só xlsx), `enviar(dados): Promise<R>`, `Resultado({ resultado: R })`.
  - `escolherFormato(file, formatos)`: pela extensão (sem diferenciar maiúsculas); nenhum → erro
    "Formato não aceito aqui. Este card aceita: <rótulos>".
  - Detecção de conteúdo cruzado para JSON v1: `estudantes[]` → "JSON do Banco Geral (alunos)"; `servidores[]` → "JSON da grade
    (professores)". JSON do outro assunto → erro "Este é o <rótulo> — use o card <Assunto>".
- **`card-importacao.tsx`** — `CardImportacao({ titulo, descricao, formatos, template?, destaque? })`: estados
  `vazio → reconhecido | recusado → (analisado, só xlsx) → importando → resultado`; trocar de arquivo reinicia.
- **Assuntos:** `card-alunos.tsx`, `card-professores.tsx`, `cards-estrutura.tsx` (Cursos, Disciplinas, Turmas) declaram os formatos,
  reaproveitando a lógica atual (parse CSV, mutações dos hooks, `ResumoCobertura`, `EntityResultSection` da planilha).
- **`index.tsx`** — só o cabeçalho e a grade dos 5 cards. Removidos: `ImportCard`, `PlanilhaDocentesCard`,
  `base-alunos-card.tsx`, `professores-seshat-card.tsx` e o que sobrar sem uso em `importacao-json.tsx`
  (`ResumoCobertura`/`ListaErros` são mantidos, movidos se fizer sentido).

### Conserto do "escolher arquivo"

Antes de trocar o mecanismo, reproduzir no navegador (Playwright) o clique sem efeito e confirmar a causa.
Se a causa for outra (ex.: camada do visual Vidro cobrindo a área, `pointer-events`), corrigir a causa real e registrar.

### Testes

- `formatos.test.ts`: cada formato aceita o arquivo certo; recusa extensão não aceita, arquivo vazio, JSON inválido,
  JSON v1 do outro assunto (mensagem indica o card certo); `escolherFormato` ignora maiúsculas na extensão.
- `area-arquivo.test.tsx`: `change` no input e `drop` de arquivo chamam `onArquivo`; realce durante `dragover`.
- `card-importacao.test.tsx`: arquivo reconhecido → resumo visível → Importar chama `enviar` → resultado; arquivo recusado →
  aviso e botão desabilitado; xlsx passa por Analisar antes de Importar.
- Verificação no navegador: clicar abre o seletor; soltar um arquivo é reconhecido.

## Para o construtor

Textos finos dos avisos, ícones, espaçamento da grade, e onde ficam `ResumoCobertura`/`ListaErros` após a limpeza.
