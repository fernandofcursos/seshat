# Relatório de cobertura na importação — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** As importações JSON de alunos e de professores devolvem e mostram a porcentagem de cobertura e os erros agrupados por motivo, sem nomes de pessoas, para medir a meta de carga inicial (> 98%).

**Architecture:** Uma função pura no api-server (`lib/cobertura-importacao.ts`) calcula indicadores e motivos a partir do resultado da importação e do contrato; as duas rotas acrescentam `cobertura` à resposta (aditivo). No front, um componente comum (`ResumoCobertura`) mostra os indicadores, a tabela de motivos e o botão "Copiar resumo"; a lista nominal de erros fica num `<details>` recolhido.

**Tech Stack:** TypeScript, Express, zod, vitest + supertest (api-server); React, vitest + Testing Library (seshat).

**Spec:** `docs/superpowers/specs/2026-11-27-cobertura-carga-inicial-design.md`

## Global Constraints

- Meta: **superior a 98%** (estritamente maior). Constante `META_COBERTURA = 98`.
- O resumo agrupado (`cobertura.motivos` e o texto copiado) nunca contém nome, CPF, telefone, e-mail ou chave de aluno/servidor/responsável.
- Campos novos são aditivos: a resposta atual das rotas não muda.
- Mensagens e textos em português; a tela usa os componentes existentes (`@/components/ui/*`, `lucide-react`).

## Review Focus

- JSON com zero itens no denominador (ex.: nenhum servidor com `grade_completa`) → percentual `null`, exibido como "—", sem divisão por zero, não conta como meta atingida.
- 97,95% não pode aparecer como "98,0%" nem passar: percentual arredondado **para baixo** a 1 casa; a meta compara inteiros (`gravados * 100 > 98 * total`).
- Nome de pessoa com aspas ou `:` dentro (`Aluno "Ana "Nina" Souza": …`) → o prefixo inteiro some do motivo.
- Exatamente 98% (ex.: 49/50) → **não** atingida.
- Clipboard indisponível (HTTP sem TLS em dev) → o botão não quebra a tela; mostra toast de falha.

---

### Task 1: Cálculo de cobertura no api-server

**Files:**
- Create: `artifacts/api-server/src/lib/cobertura-importacao.ts`
- Test: `artifacts/api-server/src/tests/cobertura-importacao.test.ts`

**Interfaces:**
- Consumes: `ResultadoImportacao` (`lib/importar-base-alunos/importar.ts`), `ContratoV1` (`lib/importar-base-alunos/contrato.ts`), `ResultadoImportacaoProfessores` (`lib/importar-professores-seshat/importar.ts`), `ContratoProfessoresV1` (`lib/importar-professores-seshat/contrato.ts`).
- Produces:
  ```ts
  export const META_COBERTURA = 98;
  export type Indicador = { rotulo: string; gravados: number; total: number; percentual: number | null; atingiu: boolean };
  export type MotivoErro = { motivo: string; quantidade: number };
  export type Cobertura = { meta: number; indicadores: Indicador[]; motivos: MotivoErro[] };
  export function indicador(rotulo: string, gravados: number, total: number): Indicador;
  export function motivoDoErro(erro: string): string;
  export function agruparErros(erros: string[]): MotivoErro[];
  export function coberturaAlunos(r: ResultadoImportacao, c: ContratoV1): Cobertura;
  export function coberturaProfessores(r: ResultadoImportacaoProfessores, c: ContratoProfessoresV1): Cobertura;
  ```

- [ ] **Step 1: Write the failing tests**

```ts
describe("indicador", () => {
  it("arredonda para baixo e exige mais que 98%", () => {
    expect(indicador("Alunos", 1959, 2000)).toMatchObject({ percentual: 97.9, atingiu: false }); // 97,95
    expect(indicador("Alunos", 49, 50)).toMatchObject({ percentual: 98, atingiu: false });
    expect(indicador("Alunos", 99, 100)).toMatchObject({ percentual: 99, atingiu: true });
  });
  it("total zero → percentual null e não atingiu", () => {
    expect(indicador("Grades", 0, 0)).toEqual({ rotulo: "Grades", gravados: 0, total: 0, percentual: null, atingiu: false });
  });
});

describe("motivoDoErro / agruparErros", () => {
  it("tira o prefixo com o nome da pessoa", () => {
    expect(motivoDoErro('Aluno "Fulano de Tal": turma "TDS_A" não encontrada')).toBe('turma "TDS_A" não encontrada');
    expect(motivoDoErro('Servidor "Ana "Nina" Souza": grade não gravada — erro ao gravar')).toBe("grade não gravada — erro ao gravar");
  });
  it("mantém prefixos que não são pessoas", () => {
    expect(motivoDoErro('Turma "T1": curso não informado')).toBe('Turma "T1": curso não informado');
    expect(motivoDoErro('Disciplina "Química": erro ao gravar')).toBe('Disciplina "Química": erro ao gravar');
  });
  it("agrupa, conta e ordena por quantidade decrescente (empate: ordem alfabética)", () => {
    expect(agruparErros([
      'Aluno "A": turma "X" não encontrada', 'Aluno "B": nenhuma turma válida', 'Aluno "C": turma "X" não encontrada',
    ])).toEqual([{ motivo: 'turma "X" não encontrada', quantidade: 2 }, { motivo: "nenhuma turma válida", quantidade: 1 }]);
  });
  it("nenhum nome sobra no agrupamento", () => {
    const m = agruparErros(['Aluno "Maria Secreta": turma "X" não encontrada', 'Servidor "João Secreto": perfil outro não cadastrado no Seshat; usuário não criado']);
    expect(JSON.stringify(m)).not.toMatch(/Secret/);
  });
});

describe("coberturaAlunos", () => {
  it("gravados = criados + atualizados sobre alunos no JSON", () => {
    // c: contrato com 3 estudantes; r: estudantes {criados: 2, atualizados: 0}, erros: ['Aluno "Z": nenhuma turma válida']
    expect(coberturaAlunos(r, c)).toEqual({ meta: 98, indicadores: [indicador("Alunos", 2, 3)], motivos: [{ motivo: "nenhuma turma válida", quantidade: 1 }] });
  });
});

describe("coberturaProfessores", () => {
  it("servidores únicos por chave e grades sobre servidores com grade_completa", () => {
    // contrato: servidores s1 (grade_completa), s1 repetido, s2 (grade_completa), s3 (sem grade)
    // r: servidores {criados: 2, atualizados: 0, unidos: 0}, grade {substituidas: 1, ...}
    expect(coberturaProfessores(r, c).indicadores).toEqual([indicador("Servidores", 2, 3), indicador("Grades", 1, 2)]);
  });
});
```
(Monte `r` e `c` como objetos literais tipados; os campos não usados recebem zero/listas vazias.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd artifacts/api-server && pnpm vitest run src/tests/cobertura-importacao.test.ts`
Expected: FAIL — módulo `../lib/cobertura-importacao.js` não encontrado.

- [ ] **Step 3: Implement `lib/cobertura-importacao.ts`**

- `indicador`: `percentual = total ? Math.floor((gravados * 1000) / total) / 10 : null`; `atingiu = total > 0 && gravados * 100 > META_COBERTURA * total`.
- `motivoDoErro`: `erro.replace(/^(?:Aluno|Servidor) "[\s\S]*?": /, "")` — o lazy para no primeiro `": `, que em `Ana "Nina" Souza": …` vem depois de `Souza"` (`Nina" ` não é seguido de `:`).
- `agruparErros`: `Map<string, number>`, ordenação `b.quantidade - a.quantidade || a.motivo.localeCompare(b.motivo, "pt-BR")`.
- `coberturaProfessores`: total de servidores = `new Set(c.servidores.map(s => s.chave)).size`; total de grades = servidores únicos (primeira ocorrência por chave, como `semRepetidos` em `importar.ts`) com `grade_completa`; gravados = `r.servidores.criados + r.servidores.atualizados` e `r.grade.substituidas`.

- [ ] **Step 4: Run to verify it passes**

Run: `cd artifacts/api-server && pnpm vitest run src/tests/cobertura-importacao.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add artifacts/api-server/src/lib/cobertura-importacao.ts artifacts/api-server/src/tests/cobertura-importacao.test.ts
git commit -m "feat(api): cálculo de cobertura e erros por motivo das importações JSON"
```

### Task 2: Rotas devolvem `cobertura`

**Files:**
- Modify: `artifacts/api-server/src/routes/import.ts` (rotas `/alunos-seshat` e `/professores-seshat`, ~linhas 416-472)
- Test: `artifacts/api-server/src/tests/importar-base-alunos-rota.test.ts`, `artifacts/api-server/src/tests/importar-professores-seshat-rota.test.ts`

**Interfaces:**
- Consumes: `coberturaAlunos`, `coberturaProfessores` (Task 1).
- Produces: resposta 200 = `{ ...resultado, cobertura: Cobertura }`.

- [ ] **Step 1: Write the failing tests** — em cada arquivo de rota, um caso novo:

```ts
it("200 devolve cobertura além do resultado", async () => {
  // usa o corpo/RESULTADO já definidos no arquivo (alunos: 1 estudante no corpo, RESULTADO com 3 gravados)
  const res = await request(app).post("/api/import/alunos-seshat").set(cookieComPermissaoETenant).send(corpo());
  expect(res.status).toBe(200);
  expect(res.body.estudantes).toEqual(RESULTADO.estudantes);
  expect(res.body.cobertura.meta).toBe(98);
  expect(res.body.cobertura.indicadores[0]).toMatchObject({ rotulo: "Alunos", total: 1 });
  expect(Array.isArray(res.body.cobertura.motivos)).toBe(true);
});
```
(Professores: mesmo formato, `rotulo: "Servidores"` e um segundo indicador `"Grades"`. Reaproveite o helper de cookie/tenant que os casos 200 existentes já usam.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd artifacts/api-server && pnpm vitest run src/tests/importar-base-alunos-rota.test.ts src/tests/importar-professores-seshat-rota.test.ts`
Expected: FAIL — `res.body.cobertura` undefined.

- [ ] **Step 3: Implement** — nas duas rotas, trocar `res.json(resultado)` por `res.json({ ...resultado, cobertura: coberturaAlunos(resultado, parsed.data) })` / `coberturaProfessores(...)`. A auditoria não muda.

- [ ] **Step 4: Run all api-server tests and typecheck**

Run: `cd artifacts/api-server && pnpm vitest run && pnpm tsc --noEmit -p .`
Expected: PASS, 0 erros de tipo.

- [ ] **Step 5: Commit**

```bash
git add artifacts/api-server/src/routes/import.ts artifacts/api-server/src/tests/importar-*-rota.test.ts
git commit -m "feat(api): rotas de importação JSON devolvem cobertura"
```

### Task 3: Bloco "Cobertura" na tela Importar

**Files:**
- Create: `artifacts/seshat/src/pages/importar/cobertura.ts` (tipos + `textoResumo`)
- Create: `artifacts/seshat/src/pages/importar/cobertura.test.ts`
- Modify: `artifacts/seshat/src/pages/importar/importacao-json.tsx` (novo `ResumoCobertura`; `ListaErros` dentro de `<details>`)
- Modify: `artifacts/seshat/src/pages/importar/base-alunos-card.tsx`, `professores-seshat-card.tsx` (tipo `ResultadoImportacao` ganha `cobertura: Cobertura`; renderizar `<ResumoCobertura>` antes de `<ListaErros>`)

**Interfaces:**
- Consumes: formato `Cobertura` da resposta (Task 2) — redeclarar no front os mesmos tipos `Indicador`, `MotivoErro`, `Cobertura`.
- Produces:
  ```ts
  export function formatarPercentual(p: number | null): string; // 98.7 → "98,7%", null → "—"
  export function textoResumo(titulo: string, c: Cobertura): string;
  export function ResumoCobertura({ titulo, cobertura }: { titulo: string; cobertura: Cobertura }): JSX.Element;
  ```

- [ ] **Step 1: Write the failing test** (`cobertura.test.ts`)

```ts
it("textoResumo monta o texto copiado", () => {
  const c = { meta: 98, indicadores: [
    { rotulo: "Alunos", gravados: 1234, total: 1250, percentual: 98.7, atingiu: true },
    { rotulo: "Grades", gravados: 0, total: 0, percentual: null, atingiu: false },
  ], motivos: [{ motivo: 'turma "X" não encontrada', quantidade: 16 }] };
  expect(textoResumo("Base de alunos", c)).toBe(
    "Importação: Base de alunos\n" +
    "Alunos: 1234/1250 (98,7%) — meta > 98%: atingida\n" +
    "Grades: 0/0 (—) — meta > 98%: não atingida\n" +
    "Motivos:\n" +
    '- 16 × turma "X" não encontrada',
  );
});
it("sem motivos → 'Motivos: nenhum'", () => {
  expect(textoResumo("T", { meta: 98, indicadores: [], motivos: [] })).toBe("Importação: T\nMotivos: nenhum");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd artifacts/seshat && pnpm vitest run src/pages/importar/cobertura.test.ts`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Implement `cobertura.ts`, `ResumoCobertura` e os ajustes dos cards**

- `formatarPercentual`: sempre 1 casa, vírgula decimal: `p.toFixed(1).replace(".", ",") + "%"` (`99` → `"99,0%"`); `null` → `"—"`.
- `ResumoCobertura`: título "Cobertura"; uma linha por indicador com `CheckCircle2` verde (`text-green-600`) se `atingiu`, senão `AlertCircle` vermelho (`text-destructive`), texto `Alunos: 1234 de 1250 (98,7%)`; tabela compacta motivo × quantidade (até `max-h-48` com rolagem); botão `variant="outline" size="sm"` "Copiar resumo" que chama `navigator.clipboard.writeText(textoResumo(...))` dentro de `try/catch` e mostra toast "Resumo copiado" ou "Não foi possível copiar — selecione o texto manualmente".
- `ListaErros`: envolver em `<details>`; `<summary>` = `"{n} erro(s) — ver lista com nomes"`.
- Cards: `titulo` = `"Base de alunos"` e `"Professores e grade"`.

- [ ] **Step 4: Run tests, typecheck and look at it**

Run: `cd artifacts/seshat && pnpm vitest run && pnpm tsc --noEmit -p .`
Expected: PASS, 0 erros de tipo. Depois abra a tela Importar no dev, importe um JSON pequeno de teste e confira o bloco (verde/vermelho, copiar, lista recolhida).

- [ ] **Step 5: Commit**

```bash
git add artifacts/seshat/src/pages/importar/
git commit -m "feat(importar): bloco de cobertura com resumo copiável nas importações JSON"
```
