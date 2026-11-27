# Tela Importar: um card por assunto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar os 8 cards da tela `/importar` por 5 cards por assunto que detectam o formato do arquivo (JSON/XLSX/CSV), com área de arquivo única que funciona por clique, teclado e arrastar-e-soltar.

**Architecture:** `formatos.ts` define o contrato `Formato` e funções puras de leitura/detecção; `area-arquivo.tsx` é a área de arquivo (label nativo + drop); `card-importacao.tsx` é o card genérico (estados vazio → reconhecido/recusado → analisado → resultado); `formatos-*.tsx` declaram os formatos concretos reaproveitando as rotas e os blocos de resultado atuais; `index.tsx` só monta a grade.

**Tech Stack:** React 19, TypeScript, Tailwind, shadcn/ui (`@/components/ui/*`), TanStack Query, vitest + Testing Library (jsdom), Playwright (verificação no navegador).

**Spec:** `docs/superpowers/specs/2026-11-27-importar-cards-por-assunto-design.md`

## Global Constraints

- Nenhuma rota da API muda. Rotas usadas: `importCursos`, `importTurmas`, `importEstudantes` (funções de `@workspace/api-client-react`), `POST /api/import/disciplinas`, `POST /api/import/professores`, `POST /api/import/planilha-docentes` (FormData, `?dry=true` para analisar), `POST /api/import/alunos-seshat`, `POST /api/import/professores-seshat`.
- Nunca importar sem o clique em **Importar** (soltar o arquivo só reconhece).
- JSON v1 do outro assunto é recusado com mensagem que indica o card certo.
- Textos em português; componentes de `@/components/ui/*` e ícones `lucide-react`.
- Área de arquivo: `<label>` envolvendo `<input type="file" class="sr-only">` — **sem** `ref.click()` e sem `display:none` no input.
- Depois de cada `queryClient`-mutating import: `queryClient.invalidateQueries()` (como hoje).
- Comandos de teste: `cd artifacts/seshat && pnpm exec vitest run <arquivo>`; typecheck: `pnpm -C artifacts/seshat run typecheck` (requer `pnpm exec tsc -b lib/api-client-react` uma vez no ambiente).

## Review Focus

- Arquivo `.JSON`/`.XLSX` em maiúsculas → reconhecido (extensão sem diferenciar maiúsculas).
- Trocar de arquivo depois de um resultado → resultado anterior some, estado volta a "reconhecido".
- Soltar **vários** arquivos → usa só o primeiro e avisa "Solte um arquivo por vez" (não quebra).
- Soltar algo que não é arquivo (texto arrastado) → ignorado, sem erro.
- CSV com BOM (`﻿`) no cabeçalho (Excel) → cabeçalho reconhecido; o parse atual não remove o BOM.

---

### Task 1: Contrato de formatos e detecção (`formatos.ts`)

**Files:**
- Create: `artifacts/seshat/src/pages/importar/formatos.ts`
- Test: `artifacts/seshat/src/pages/importar/formatos.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Leitura<L> = { ok: true; dados: L; resumo: string } | { ok: false; erro: string };
  export type Formato<L = any, R = any> = {
    id: string;                 // "json-alunos", "csv-estudantes", "xlsx-docentes"...
    rotulo: string;             // "JSON do Banco Geral"
    extensoes: string[];        // [".json"]
    ler(file: File): Promise<Leitura<L>>;
    analisar?(dados: L): Promise<R>;          // só xlsx (pré-visualização)
    enviar(dados: L): Promise<R>;
    Previa?: (p: { dados: L }) => JSX.Element;
    Resultado: (p: { resultado: R; previa: boolean }) => JSX.Element;
  };
  export function extensaoDe(nome: string): string;                       // "a.JSON" → ".json"; sem ponto → ""
  export function escolherFormato(nome: string, formatos: Formato[]): Formato | { erro: string };
  export function parseCSV(texto: string): Record<string, string>[];      // movido de index.tsx, remove BOM
  export type AssuntoJson = "alunos" | "professores";
  export function lerJsonV1(texto: string, esperado: AssuntoJson):
    Leitura<Record<string, unknown>>;
  export function lerCsv(texto: string, colunasObrigatorias: string[], rotulo: string):
    Leitura<Record<string, string>[]>;
  ```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect } from "vitest";
import { escolherFormato, extensaoDe, lerCsv, lerJsonV1, parseCSV, type Formato } from "./formatos";

const f = (id: string, rotulo: string, extensoes: string[]) => ({ id, rotulo, extensoes }) as Formato;
const FORMATOS = [f("json", "JSON do Banco Geral", [".json"]), f("csv", "CSV", [".csv", ".txt"])];

describe("extensaoDe / escolherFormato", () => {
  it("extensão sem diferenciar maiúsculas", () => {
    expect(extensaoDe("Base.JSON")).toBe(".json");
    expect(extensaoDe("semponto")).toBe("");
  });
  it("escolhe pelo sufixo", () => {
    expect((escolherFormato("a.csv", FORMATOS) as Formato).id).toBe("csv");
    expect((escolherFormato("A.JSON", FORMATOS) as Formato).id).toBe("json");
  });
  it("extensão não aceita lista o que o card aceita", () => {
    expect(escolherFormato("x.pdf", FORMATOS)).toEqual({ erro: "Formato não aceito aqui. Este card aceita: JSON do Banco Geral, CSV" });
  });
});

describe("lerJsonV1", () => {
  it("JSON de alunos no card de alunos", () => {
    const r = lerJsonV1(JSON.stringify({ versao: 1, estudantes: [{}, {}], turmas: [{}] }), "alunos");
    expect(r).toMatchObject({ ok: true, resumo: "2 alunos, 1 turma (versão 1)" });
  });
  it("JSON de professores no card de professores", () => {
    const r = lerJsonV1(JSON.stringify({ versao: 1, ano: 2026, semestre: 2, servidores: [{}], vinculos: [{}, {}], aulas: [] }), "professores");
    expect(r).toMatchObject({ ok: true, resumo: "2026.2 · 1 servidor, 2 vínculos, 0 aulas (versão 1)" });
  });
  it("JSON do outro assunto indica o card certo", () => {
    expect(lerJsonV1(JSON.stringify({ versao: 1, servidores: [] }), "alunos"))
      .toEqual({ ok: false, erro: "Este é o JSON da grade (professores) — use o card Professores" });
    expect(lerJsonV1(JSON.stringify({ versao: 1, estudantes: [] }), "professores"))
      .toEqual({ ok: false, erro: "Este é o JSON do Banco Geral (alunos) — use o card Alunos" });
  });
  it("JSON inválido, versão diferente ou sem lista", () => {
    expect(lerJsonV1("{", "alunos")).toEqual({ ok: false, erro: "Arquivo não é um JSON válido" });
    expect(lerJsonV1(JSON.stringify({ versao: 2, estudantes: [] }), "alunos")).toEqual({ ok: false, erro: "Versão do JSON não suportada (esperada: 1)" });
    expect(lerJsonV1(JSON.stringify({ versao: 1 }), "alunos")).toEqual({ ok: false, erro: "JSON não reconhecido: não é do Banco Geral nem da grade" });
  });
});

describe("parseCSV / lerCsv", () => {
  it("remove BOM do cabeçalho", () => {
    expect(parseCSV("﻿nome,descricao\nA,B")).toEqual([{ nome: "A", descricao: "B" }]);
  });
  it("exige colunas obrigatórias e resume", () => {
    expect(lerCsv("nome\nA\nB", ["nome"], "cursos")).toMatchObject({ ok: true, resumo: "2 linhas de cursos" });
    expect(lerCsv("sigla\nA", ["nome"], "cursos")).toEqual({ ok: false, erro: "CSV sem a coluna obrigatória: nome" });
    expect(lerCsv("", ["nome"], "cursos")).toEqual({ ok: false, erro: "Arquivo vazio ou sem linhas" });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd artifacts/seshat && pnpm exec vitest run src/pages/importar/formatos.test.ts`
Expected: FAIL — `./formatos` não existe.

- [ ] **Step 3: Implement `formatos.ts`**

- `parseCSV`: mesmo algoritmo de `index.tsx:23-31` (ler antes de mover), mais `texto.replace(/^﻿/, "")`.
- `lerJsonV1`: `JSON.parse` em try/catch; `versao !== 1` → erro de versão; tem `estudantes` array → assunto "alunos"; tem `servidores` array → "professores"; nenhum → erro "não reconhecido". Plural simples: `n === 1 ? singular : plural`.
- `escolherFormato`: compara `extensaoDe(nome)` com `extensoes` (já em minúsculas).

- [ ] **Step 4: Run to verify it passes** — mesmo comando. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add artifacts/seshat/src/pages/importar/formatos.ts artifacts/seshat/src/pages/importar/formatos.test.ts
git commit -m "feat(importar): contrato de formatos e detecção de JSON/CSV"
```

### Task 2: Área de arquivo (`area-arquivo.tsx`)

**Files:**
- Create: `artifacts/seshat/src/pages/importar/area-arquivo.tsx`
- Test: `artifacts/seshat/src/pages/importar/area-arquivo.test.tsx`

**Interfaces:**
- Produces: `export function AreaArquivo(p: { aceita: string[]; nome: string | null; onArquivo: (f: File) => void; onAviso?: (msg: string) => void }): JSX.Element`
  - `aceita` vira o `accept` do input (`aceita.join(",")`).

- [ ] **Step 1: Write the failing tests**

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AreaArquivo } from "./area-arquivo";

const arquivo = (nome = "a.json") => new File(["{}"], nome, { type: "application/json" });

describe("AreaArquivo", () => {
  it("input nativo dentro de label, sem display:none", () => {
    const { container } = render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={vi.fn()} />);
    const input = container.querySelector("label input[type=file]") as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.className).toContain("sr-only");
    expect(input.accept).toBe(".json");
  });
  it("escolher pelo input chama onArquivo", () => {
    const onArquivo = vi.fn();
    const { container } = render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const input = container.querySelector("input[type=file]")!;
    fireEvent.change(input, { target: { files: [arquivo()] } });
    expect(onArquivo).toHaveBeenCalledWith(expect.objectContaining({ name: "a.json" }));
  });
  it("soltar arquivo chama onArquivo; dragover realça", () => {
    const onArquivo = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.dragOver(zona, { dataTransfer: { files: [arquivo()], types: ["Files"] } });
    expect(zona.dataset.arrastando).toBe("true");
    fireEvent.drop(zona, { dataTransfer: { files: [arquivo()], types: ["Files"] } });
    expect(onArquivo).toHaveBeenCalledTimes(1);
    expect(zona.dataset.arrastando).toBe("false");
  });
  it("vários arquivos: usa o primeiro e avisa", () => {
    const onArquivo = vi.fn(); const onAviso = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} onAviso={onAviso} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.drop(zona, { dataTransfer: { files: [arquivo("1.json"), arquivo("2.json")], types: ["Files"] } });
    expect(onArquivo).toHaveBeenCalledWith(expect.objectContaining({ name: "1.json" }));
    expect(onAviso).toHaveBeenCalledWith("Solte um arquivo por vez — usei o primeiro");
  });
  it("soltar sem arquivo é ignorado", () => {
    const onArquivo = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.drop(zona, { dataTransfer: { files: [], types: ["text/plain"] } });
    expect(onArquivo).not.toHaveBeenCalled();
  });
  it("mostra o nome do arquivo escolhido", () => {
    render(<AreaArquivo aceita={[".json"]} nome="base.json" onArquivo={vi.fn()} />);
    expect(screen.getByText("base.json")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `pnpm exec vitest run src/pages/importar/area-arquivo.test.tsx` → FAIL (módulo inexistente).

- [ ] **Step 3: Implement `AreaArquivo`**

`<label data-arrastando={String(arrastando)} className="... border-2 border-dashed ... focus-within:ring-2 data-[arrastando=true]:border-primary data-[arrastando=true]:bg-primary/5">`, com `<input type="file" className="sr-only" accept=... onChange>` dentro (o `change` limpa `e.target.value` para permitir reescolher o mesmo arquivo). `onDragOver`/`onDragEnter`: `preventDefault()`, `setArrastando(true)`; `onDragLeave`: `false`; `onDrop`: `preventDefault()`, `false`, pega `dataTransfer.files[0]` se houver; se `files.length > 1` chama `onAviso`. Texto: ícone `Upload`, "Arraste o arquivo aqui ou clique para escolher" e, abaixo, `nome` quando houver.

- [ ] **Step 4: Run to verify it passes** — mesmo comando → PASS.

- [ ] **Step 5: Commit**

```bash
git add artifacts/seshat/src/pages/importar/area-arquivo.tsx artifacts/seshat/src/pages/importar/area-arquivo.test.tsx
git commit -m "feat(importar): área de arquivo com label nativo e arrastar-e-soltar"
```

### Task 3: Card genérico (`card-importacao.tsx`)

**Files:**
- Create: `artifacts/seshat/src/pages/importar/card-importacao.tsx`
- Test: `artifacts/seshat/src/pages/importar/card-importacao.test.tsx`

**Interfaces:**
- Consumes: `Formato`, `escolherFormato` (Task 1); `AreaArquivo` (Task 2).
- Produces: `export function CardImportacao(p: { titulo: string; descricao: string; formatos: Formato[]; template?: { nome: string; conteudo: string }; destaque?: boolean }): JSX.Element`
  - Estado interno: `{ arquivo: File | null; formato: Formato | null; leitura: Leitura | null; analise: R | null; resultado: R | null }`.

- [ ] **Step 1: Write the failing tests** (mock de `@/hooks/use-toast` como em `resumo-cobertura.test.tsx`; render dentro de `QueryClientProvider`)

```tsx
const formatoJson = (over: Partial<Formato> = {}): Formato => ({
  id: "json", rotulo: "JSON do Banco Geral", extensoes: [".json"],
  ler: vi.fn(async () => ({ ok: true, dados: { x: 1 }, resumo: "2 alunos" })),
  enviar: vi.fn(async () => ({ total: 2 })),
  Resultado: ({ resultado, previa }) => <p>{previa ? "prévia" : "final"} {resultado.total}</p>,
  ...over,
});
const escolher = (container: HTMLElement, nome: string) =>
  fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["{}"], nome)] } });

it("reconhece, importa no clique e mostra o resultado", async () => {
  const f = formatoJson();
  const { container } = renderCard({ formatos: [f] });
  escolher(container, "a.json");
  expect(await screen.findByText(/Reconhecido: JSON do Banco Geral — 2 alunos/)).toBeInTheDocument();
  expect(f.enviar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Importar" }));
  expect(await screen.findByText("final 2")).toBeInTheDocument();
  expect(f.enviar).toHaveBeenCalledWith({ x: 1 });
});
it("extensão não aceita: aviso e botão desabilitado", async () => {
  const { container } = renderCard({ formatos: [formatoJson()] });
  escolher(container, "a.pdf");
  expect(await screen.findByText(/Formato não aceito aqui/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();
});
it("conteúdo recusado: mostra o erro da leitura", async () => {
  const f = formatoJson({ ler: vi.fn(async () => ({ ok: false, erro: "Este é o JSON da grade (professores) — use o card Professores" })) });
  const { container } = renderCard({ formatos: [f] });
  escolher(container, "a.json");
  expect(await screen.findByText(/use o card Professores/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();
});
it("formato com analisar: Analisar antes de Importar", async () => {
  const f = formatoJson({ analisar: vi.fn(async () => ({ total: 9 })) });
  const { container } = renderCard({ formatos: [f] });
  escolher(container, "a.json");
  fireEvent.click(await screen.findByRole("button", { name: "Analisar" }));
  expect(await screen.findByText("prévia 9")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Importar" }));
  expect(await screen.findByText("final 2")).toBeInTheDocument();
});
it("trocar de arquivo limpa o resultado anterior", async () => {
  const { container } = renderCard({ formatos: [formatoJson()] });
  escolher(container, "a.json");
  fireEvent.click(await screen.findByRole("button", { name: "Importar" }));
  await screen.findByText("final 2");
  escolher(container, "b.json");
  await screen.findByText(/Reconhecido/);
  expect(screen.queryByText("final 2")).toBeNull();
});
it("botão Template aparece quando há template", () => {
  renderCard({ formatos: [formatoJson()], template: { nome: "t.csv", conteudo: "a" } });
  expect(screen.getByRole("button", { name: /Template/ })).toBeInTheDocument();
});
```
(`renderCard(props)` = `render(<QueryClientProvider client={new QueryClient()}><CardImportacao titulo="Alunos" descricao="d" {...props} /></QueryClientProvider>)`.)

- [ ] **Step 2: Run to verify it fails** — `pnpm exec vitest run src/pages/importar/card-importacao.test.tsx` → FAIL.

- [ ] **Step 3: Implement `CardImportacao`**

- `Card` (`destaque` → `border-primary/30`), `CardHeader` com título, descrição, linha "Aceita: <rótulos>" e botão Template (`downloadTemplate`, movido de `index.tsx:15-21`).
- `onArquivo(file)`: zera estado; `escolherFormato`; erro → `leitura = { ok:false, erro }`; senão `await formato.ler(file)`.
- Reconhecido: `✓ Reconhecido: {rotulo} — {resumo}` + `formato.Previa?.({dados})`. Recusado: `AlertCircle` + erro (texto `text-destructive`).
- Botões: se `formato.analisar` e sem `analise` → "Analisar"; senão "Importar". Ambos com estado "Analisando…"/"Importando…" via `useMutation`. `Importar` desabilitado sem leitura ok.
- Sucesso de `enviar`: `resultado`, `queryClient.invalidateQueries()`. Erro: toast com `err.message ?? "Erro ao importar"`.
- Mostra `formato.Resultado({ resultado: resultado ?? analise, previa: !resultado })`.

- [ ] **Step 4: Run to verify it passes** → PASS.

- [ ] **Step 5: Commit**

```bash
git add artifacts/seshat/src/pages/importar/card-importacao.tsx artifacts/seshat/src/pages/importar/card-importacao.test.tsx
git commit -m "feat(importar): card genérico que reconhece o formato antes de importar"
```

### Task 4: Formatos concretos dos 5 assuntos

**Files:**
- Create: `artifacts/seshat/src/pages/importar/formatos-json.tsx` (JSON alunos, JSON professores — `Resultado` usa `ResumoCobertura` + `ListaErros` + as linhas de contagem hoje em `base-alunos-card.tsx:50-60` e `professores-seshat-card.tsx:61-80`)
- Create: `artifacts/seshat/src/pages/importar/formato-planilha.tsx` (xlsx docentes — move `EntityResultSection` e o tipo `PlanilhaResult` de `index.tsx:130-156`)
- Create: `artifacts/seshat/src/pages/importar/formatos-csv.tsx` (CSV cursos, disciplinas, turmas, estudantes, professores — mapeamento das linhas igual aos `handleImport*` de `index.tsx:297-375`; `Previa` = tabela das 5 primeiras linhas de `index.tsx:83-100`; `Resultado` = bloco de `index.tsx:102-118`)
- Test: `artifacts/seshat/src/pages/importar/formatos-concretos.test.ts`

**Interfaces:**
- Consumes: `Formato`, `lerJsonV1`, `lerCsv`, `parseCSV` (Task 1).
- Produces:
  ```ts
  export const jsonAlunos: Formato;          // id "json-alunos", rótulo "JSON do Banco Geral", [".json"], POST /api/import/alunos-seshat
  export const jsonProfessores: Formato;     // id "json-professores", rótulo "JSON da grade", [".json"], POST /api/import/professores-seshat
  export const planilhaDocentes: Formato;    // id "xlsx-docentes", rótulo "Planilha de docentes (.xlsx)", [".xlsx"], analisar = ?dry=true
  export const csvCursos, csvDisciplinas, csvTurmas, csvEstudantes, csvProfessores: Formato;  // rótulo "CSV", [".csv", ".txt"]
  export const TEMPLATES: Record<"cursos"|"disciplinas"|"turmas"|"estudantes"|"professores", { nome: string; conteudo: string }>; // conteúdos idênticos aos de index.tsx:390-432
  ```
  Colunas obrigatórias dos CSVs: cursos `["nome"]`; disciplinas `["nome","cursoNome"]`; turmas `["sigla","cursoNome"]`; estudantes `["nome","turmaSigla"]`; professores `["nome","email"]`.

- [ ] **Step 1: Write the failing tests**

```ts
vi.mock("@workspace/api-client-react", () => ({ customFetch: vi.fn(async () => ({ ok: 1 })), importCursos: vi.fn(async () => ({ imported: 1, errors: [] })), importTurmas: vi.fn(), importEstudantes: vi.fn() }));
const arq = (conteudo: string, nome: string) => new File([conteudo], nome);

it("jsonAlunos aceita alunos e recusa professores", async () => {
  expect(await jsonAlunos.ler(arq(JSON.stringify({ versao: 1, estudantes: [{}] }), "a.json"))).toMatchObject({ ok: true });
  expect(await jsonAlunos.ler(arq(JSON.stringify({ versao: 1, servidores: [] }), "a.json"))).toMatchObject({ ok: false, erro: expect.stringMatching(/use o card Professores/) });
});
it("jsonProfessores envia para a rota de professores", async () => {
  const { customFetch } = await import("@workspace/api-client-react");
  const dados = { versao: 1, servidores: [] };
  await jsonProfessores.enviar(dados);
  expect(customFetch).toHaveBeenCalledWith("/api/import/professores-seshat", expect.objectContaining({ method: "POST", body: JSON.stringify(dados) }));
});
it("planilhaDocentes lê o arquivo e analisa com dry=true", async () => {
  const { customFetch } = await import("@workspace/api-client-react");
  const l = await planilhaDocentes.ler(arq("x", "p.xlsx"));
  expect(l).toMatchObject({ ok: true, resumo: "p.xlsx" });
  await planilhaDocentes.analisar!((l as { dados: File }).dados);
  expect(customFetch).toHaveBeenCalledWith("/api/import/planilha-docentes?dry=true", expect.objectContaining({ method: "POST" }));
});
it("csvCursos exige a coluna nome e envia as linhas", async () => {
  const { importCursos } = await import("@workspace/api-client-react");
  expect(await csvCursos.ler(arq("sigla\nX", "c.csv"))).toEqual({ ok: false, erro: "CSV sem a coluna obrigatória: nome" });
  const l = await csvCursos.ler(arq("nome,ativo\nInfo,true", "c.csv"));
  await csvCursos.enviar((l as { dados: unknown }).dados);
  expect(importCursos).toHaveBeenCalledWith({ rows: [{ data: { nome: "Info", descricao: "", turnoNome: "", ativo: "true" } }] });
});
it("templates idênticos aos atuais", () => {
  expect(TEMPLATES.estudantes).toEqual({ nome: "template_estudantes.csv", conteudo: "nome,registro,emailProprio,emailResponsavel,turmaSigla\nJoão Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A" });
});
```

- [ ] **Step 2: Run to verify it fails** — `pnpm exec vitest run src/pages/importar/formatos-concretos.test.ts` → FAIL.

- [ ] **Step 3: Implement os três arquivos**, copiando a lógica citada (ler as linhas de origem antes). Leitura de arquivo: `await file.text()`. Para xlsx, `ler` devolve `{ ok: true, dados: file, resumo: file.name }`; `analisar`/`enviar` montam `FormData` com `file`.

  ⚠️ `importCursos` recebe `{ rows }` diretamente (a versão com hook usava `{ data: { rows } }`) — conferir a assinatura em `lib/api-client-react/src/generated/api.ts:2080`.

- [ ] **Step 4: Run to verify it passes** → PASS.

- [ ] **Step 5: Commit**

```bash
git add artifacts/seshat/src/pages/importar/formatos-json.tsx artifacts/seshat/src/pages/importar/formato-planilha.tsx artifacts/seshat/src/pages/importar/formatos-csv.tsx artifacts/seshat/src/pages/importar/formatos-concretos.test.ts
git commit -m "feat(importar): formatos JSON, planilha e CSV de cada assunto"
```

### Task 5: Página com 5 cards, limpeza e verificação no navegador

**Files:**
- Modify (reescrever): `artifacts/seshat/src/pages/importar/index.tsx`
- Delete: `artifacts/seshat/src/pages/importar/base-alunos-card.tsx`, `artifacts/seshat/src/pages/importar/professores-seshat-card.tsx`
- Modify: `artifacts/seshat/src/pages/importar/importacao-json.tsx` — manter só `ListaErros` e `ResumoCobertura` (remover `useImportacaoJson`, `SeletorArquivoJson`, `AvisoArquivo`, `BotaoImportar` se não usados)
- Test: `artifacts/seshat/src/pages/importar/index.test.tsx`

**Interfaces:**
- Consumes: `CardImportacao` (Task 3); formatos e `TEMPLATES` (Task 4).

- [ ] **Step 1: Write the failing test**

```tsx
it("mostra 5 cards por assunto e nenhum card antigo", () => {
  render(<QueryClientProvider client={new QueryClient()}><ImportarPage /></QueryClientProvider>);
  for (const t of ["Alunos", "Professores", "Cursos", "Disciplinas", "Turmas"]) expect(screen.getByRole("heading", { name: t })).toBeInTheDocument();
  expect(screen.queryByText(/Planilha de Docentes \(\.xlsx\)/)).toBeNull();
  expect(screen.queryByText(/6\. Importar Base de Alunos/)).toBeNull();
  expect(screen.getByText(/Aceita: JSON do Banco Geral, CSV/)).toBeInTheDocument();
  expect(screen.getByText(/Aceita: JSON da grade, Planilha de docentes \(\.xlsx\), CSV/)).toBeInTheDocument();
});
```
(Ajustar `CardTitle` para renderizar heading, se não renderizar: usar `role="heading" aria-level={2}` no título do `CardImportacao`.)

- [ ] **Step 2: Run to verify it fails** → FAIL (página antiga).

- [ ] **Step 3: Reescrever `index.tsx`**: cabeçalho "Importar Dados" + texto "Ordem sugerida: Alunos → Professores. Sem o JSON: Cursos → Disciplinas → Turmas → Alunos → Professores."; grade `md:grid-cols-2` com Alunos (`[jsonAlunos, csvEstudantes]`, template estudantes, destaque) e Professores (`[jsonProfessores, planilhaDocentes, csvProfessores]`, template professores, destaque); grade `md:grid-cols-3` com Cursos, Disciplinas, Turmas (CSV). Apagar os arquivos antigos; limpar `importacao-json.tsx`.

- [ ] **Step 4: Run all frontend tests + typecheck**

Run: `cd artifacts/seshat && pnpm exec vitest run && pnpm run typecheck`
Expected: todos PASS, 0 erros de tipo (atualizar/remover testes que importavam os componentes apagados — `resumo-cobertura.test.tsx` continua válido).

- [ ] **Step 5: Verificação no navegador (Playwright, Chromium)**

Subir `VITE_PORT=5173 pnpm -C artifacts/seshat run dev`, interceptar `**/api/**` (`/api/auth/me` → usuário com `permissions: ["*","import:execute"]`; demais → `[]`) e checar em `/importar`:
1. clique real (mouse) no centro da área do card Alunos dispara `filechooser`;
2. `setInputFiles` com um JSON `{versao:1, estudantes:[{}]}` mostra "Reconhecido: JSON do Banco Geral";
3. `dispatchEvent('drop')` com `DataTransfer` contendo um JSON de professores no card Professores mostra "Reconhecido: JSON da grade";
4. JSON de professores no card Alunos mostra "use o card Professores".
Expected: os 4 itens ok; screenshot em scratchpad para conferência.

- [ ] **Step 6: Commit**

```bash
git add -A artifacts/seshat/src/pages/importar
git commit -m "feat(importar): tela com um card por assunto e formato detectado pelo arquivo"
```
