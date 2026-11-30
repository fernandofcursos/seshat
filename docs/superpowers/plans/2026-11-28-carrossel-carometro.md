# Carrossel do carômetro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modo "Carrossel" em tela cheia nos 7 carômetros (estudantes + 6 de equipe): uma pessoa por vez, foto grande, identificação abaixo, avanço manual ou automático com tempo livre; no de estudantes, ocorrências por tipo do semestre letivo atual e link para o modal de ocorrências.

**Architecture:** Funções puras em `lib/carrossel-carometro.ts` (montagem dos itens, semestre atual, contagem de ocorrências). Componente `components/carrossel-carometro.tsx` (sobreposição `fixed inset-0`, tela cheia da página inteira, navegação, automático) com um slot `extra` por slide. `pages/seshat.tsx` e `pages/seshat-grupo.tsx` ganham o botão e montam os itens com os dados que já carregaram.

**Tech Stack:** React 19, TypeScript, Tailwind, shadcn/ui, TanStack Query, vitest + Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-carrossel-carometro-design.md`

## Global Constraints

- A grade atual dos carômetros não muda; o carrossel só abre pelo botão "Carrossel".
- O carrossel **nunca** mostra selo de menor, e-mail ou código de acesso. Ocorrências só no carômetro de estudantes e só com `useHasPermission("ocorrencias:view")`.
- Ocorrências: somente o semestre letivo atual, por `dataOcorrencia` (inclusivo); o modal "Ver ocorrências" continua com o histórico completo.
- Tempo do automático: campo numérico livre em segundos, padrão **5**, mínimo **1**; lembrado em `localStorage` na chave `seshat:carrossel:segundos` (leitura/escrita em try/catch).
- Tela cheia na **página inteira** (`document.documentElement.requestFullscreen()`), não no contêiner — assim modais, listas de seleção e toasts do Radix (portais no `body`) continuam visíveis. Recusa do navegador é ignorada (a sobreposição já cobre a janela).
- Camada da sobreposição: `z-[45]` (acima do dock `z-40`, abaixo de Dialog/Select `z-50` e Toast `z-[100]`).
- Deslizar no toque por eventos de ponteiro próprios (limiar 50 px) — **não** usar Embla (decisão do plano: o índice precisa ser único e controlado por teclado/automático; Embla em jsdom exige polyfills).
- Fundo escuro com tokens: a sobreposição recebe a classe `dark` (o `index.css` define as variáveis escuras em `.dark`) + `bg-background text-foreground`; **sem** cores neutras fixas (`bg-white`, `bg-black`, `text-gray-*`… — teste `src/test/cores-fixas.test.ts`).
- Textos em português. Testes: `cd artifacts/seshat && pnpm exec vitest run <arquivo>`; suíte: `pnpm exec vitest run`; typecheck: `pnpm run typecheck`.

## Review Focus

- Lista de 1 item: setas e automático não quebram (fica no mesmo item) e o contador mostra "1 / 1".
- Lista que muda enquanto o carrossel está aberto (filtro/refetch reduz a lista) → índice é limitado ao último item, sem tela vazia.
- Esc nativo do navegador sai da tela cheia sem disparar `keydown` → o carrossel fecha pelo `fullscreenchange`.
- Campo de tempo apagado ou com "0"/"abc" → mantém o último valor válido (≥ 1) e o automático não dispara em loop.
- Foto que falha ao carregar (`onError`) → mostra as iniciais, como sem foto.

---

### Task 1: Funções puras (`lib/carrossel-carometro.ts`)

**Files:**
- Create: `artifacts/seshat/src/lib/carrossel-carometro.ts`
- Test: `artifacts/seshat/src/lib/carrossel-carometro.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ItemCarrossel = { id: string; nome: string; fotoUrl: string | null; linhas: string[] };
  export type SemestreCalendario = { ano: number; semestre: number; inicio: string; fim: string }; // datas "YYYY-MM-DD"
  export type PeriodoLetivo = { rotulo: string; inicio: string; fim: string };                     // rotulo "2026.2"
  export function dataLocalIso(d: Date): string;                                                   // "YYYY-MM-DD" no fuso local
  export function semestreAtual(hoje: Date, semestres: SemestreCalendario[]): PeriodoLetivo;
  export function contarOcorrenciasPorTipo(
    ocorrencias: { tipoDescricao: string | null; dataOcorrencia: string }[], periodo: PeriodoLetivo,
  ): { tipo: string; quantidade: number }[];
  export function textoOcorrencias(contagem: { tipo: string; quantidade: number }[], periodo: PeriodoLetivo): string;
  export function iniciais(nome: string): string;                                                  // "Maria Eduarda Souza" → "MS"
  export type GrupoEstudantes = { turmaSigla: string; turnoNome: string; cursoNome: string;
    estudantes: { id: string; nome: string; fotoUrl: string | null; registro: string }[] };
  export function itensEstudantes(gruposNaOrdemDaGrade: GrupoEstudantes[]): ItemCarrossel[];
  export type UsuarioEquipe = { id: string; nome: string | null; email: string; fotoUrl: string | null;
    roles: { nome: string }[]; cursosCoordenados?: { nome: string }[]; disciplinas?: string[] };
  export function itensEquipe(usuariosNaOrdemDaGrade: UsuarioEquipe[]): ItemCarrossel[];
  ```

- [ ] **Step 1: Write the failing tests**

```ts
const S = (ano: number, semestre: number, inicio: string, fim: string) => ({ ano, semestre, inicio, fim });
const CAL = [S(2026, 1, "2026-02-09", "2026-07-03"), S(2026, 2, "2026-07-27", "2026-12-18")];

describe("semestreAtual", () => {
  it("dentro do semestre do calendário", () => {
    expect(semestreAtual(new Date(2026, 10, 28), CAL)).toEqual({ rotulo: "2026.2", inicio: "2026-07-27", fim: "2026-12-18" });
  });
  it("recesso: último semestre que já terminou", () => {
    expect(semestreAtual(new Date(2026, 6, 15), CAL).rotulo).toBe("2026.1");
  });
  it("sem calendário (ou antes do 1º semestre): jan–jun = 1, jul–dez = 2", () => {
    expect(semestreAtual(new Date(2026, 2, 10), [])).toEqual({ rotulo: "2026.1", inicio: "2026-01-01", fim: "2026-06-30" });
    expect(semestreAtual(new Date(2026, 7, 1), [])).toEqual({ rotulo: "2026.2", inicio: "2026-07-01", fim: "2026-12-31" });
    expect(semestreAtual(new Date(2026, 0, 20), CAL).rotulo).toBe("2026.1"); // antes de 09/02, nada terminou
  });
  it("limites inclusivos", () => {
    expect(semestreAtual(new Date(2026, 6, 27), CAL).rotulo).toBe("2026.2");
    expect(semestreAtual(new Date(2026, 6, 3), CAL).rotulo).toBe("2026.1");
  });
});

describe("contarOcorrenciasPorTipo / textoOcorrencias", () => {
  const P = { rotulo: "2026.2", inicio: "2026-07-27", fim: "2026-12-18" };
  const o = (tipoDescricao: string | null, dataOcorrencia: string) => ({ tipoDescricao, dataOcorrencia });
  it("só o período, por tipo, mais frequente primeiro (empate: alfabética); tipo nulo vira 'Ocorrência'", () => {
    const c = contarOcorrenciasPorTipo([
      o("Atraso", "2026-07-27"), o("Atraso", "2026-12-18"), o("Indisciplina", "2026-09-01"),
      o(null, "2026-10-01"), o("Atraso", "2026-07-26"), o("Elogio", "2026-12-19"),
    ], P);
    expect(c).toEqual([{ tipo: "Atraso", quantidade: 2 }, { tipo: "Indisciplina", quantidade: 1 }, { tipo: "Ocorrência", quantidade: 1 }]);
    expect(textoOcorrencias(c, P)).toBe("Ocorrências em 2026.2: Atraso 2 · Indisciplina 1 · Ocorrência 1");
  });
  it("sem nenhuma no período", () => {
    expect(textoOcorrencias(contarOcorrenciasPorTipo([o("Atraso", "2026-01-10")], P), P)).toBe("Nenhuma ocorrência em 2026.2");
  });
  it("dataOcorrencia com hora também é aceita (compara só a data)", () => {
    expect(contarOcorrenciasPorTipo([o("Atraso", "2026-12-18T23:00:00Z")], P)).toEqual([{ tipo: "Atraso", quantidade: 1 }]);
  });
});

describe("itensEstudantes", () => {
  it("mantém a ordem da grade e monta as linhas", () => {
    const itens = itensEstudantes([
      { turmaSigla: "TDS_A", turnoNome: "Matutino", cursoNome: "TDS", estudantes: [
        { id: "1", nome: "Ana", fotoUrl: null, registro: "BG-1" }, { id: "2", nome: "Bia", fotoUrl: "/f.jpg", registro: "BG-2" }] },
      { turmaSigla: "TDS_B", turnoNome: "Matutino", cursoNome: "TDS", estudantes: [{ id: "3", nome: "Caio", fotoUrl: null, registro: "BG-3" }] },
    ]);
    expect(itens.map((i) => i.id)).toEqual(["1", "2", "3"]);
    expect(itens[0]).toEqual({ id: "1", nome: "Ana", fotoUrl: null, linhas: ["TDS_A · Matutino · TDS", "Registro BG-1"] });
  });
});

describe("itensEquipe", () => {
  it("remove repetidos (1ª ocorrência), usa e-mail sem nome, funções e cursos/disciplinas", () => {
    const itens = itensEquipe([
      { id: "u1", nome: "Rita", email: "r@x", fotoUrl: null, roles: [{ nome: "coordenador" }, { nome: "professor" }],
        cursosCoordenados: [{ nome: "TDS" }, { nome: "TRC" }], disciplinas: ["Lógica"] },
      { id: "u2", nome: null, email: "s@x", fotoUrl: null, roles: [{ nome: "professor" }], disciplinas: ["Redes", "BD"] },
      { id: "u1", nome: "Rita", email: "r@x", fotoUrl: null, roles: [], cursosCoordenados: [] },
    ]);
    expect(itens.map((i) => i.id)).toEqual(["u1", "u2"]);
    expect(itens[0].linhas).toEqual(["coordenador · professor", "Coordena: TDS · TRC"]);
    expect(itens[1]).toMatchObject({ nome: "s@x", linhas: ["professor", "Redes · BD"] });
  });
  it("sem funções nem cursos: sem linhas vazias", () => {
    expect(itensEquipe([{ id: "u", nome: "X", email: "x@x", fotoUrl: null, roles: [] }])[0].linhas).toEqual([]);
  });
});

it("iniciais", () => {
  expect(iniciais("Maria Eduarda Souza")).toBe("MS");
  expect(iniciais("ana")).toBe("A");
  expect(iniciais("")).toBe("?");
});
```

- [ ] **Step 2: Run to verify it fails** — `cd artifacts/seshat && pnpm exec vitest run src/lib/carrossel-carometro.test.ts` → FAIL (módulo inexistente).

- [ ] **Step 3: Implement** — comparação de datas por string `"YYYY-MM-DD"` (`dataOcorrencia.slice(0, 10)`); `semestreAtual`: contém hoje → esse; senão o de maior `fim` < hoje; senão regra jan–jun/jul–dez do ano de `hoje`. `itensEquipe`: linha 2 = `"Coordena: " + cursos` se tiver `cursosCoordenados` não vazio, senão `disciplinas.join(" · ")` se houver.

- [ ] **Step 4: Run to verify it passes** — mesmo comando → PASS.

- [ ] **Step 5: Commit** — `git add artifacts/seshat/src/lib/carrossel-carometro.ts artifacts/seshat/src/lib/carrossel-carometro.test.ts && git commit -m "feat(carometro): funções do carrossel (itens, semestre atual, ocorrências por tipo)"`

### Task 2: Componente `CarrosselCarometro`

**Files:**
- Create: `artifacts/seshat/src/components/carrossel-carometro.tsx`
- Test: `artifacts/seshat/src/components/carrossel-carometro.test.tsx`
- Modify: `artifacts/seshat/src/components/vidro/migracao.ts` — acrescentar `"src/components/carrossel-carometro.tsx"` a `COMPONENTES_COMPARTILHADOS`

**Interfaces:**
- Consumes: `ItemCarrossel`, `iniciais` (Task 1).
- Produces:
  ```ts
  export function CarrosselCarometro(p: {
    itens: ItemCarrossel[]; titulo: string; aberto: boolean; onFechar: () => void;
    indiceInicial?: number;
    extra?: (item: ItemCarrossel) => ReactNode;  // conteúdo abaixo das linhas (ocorrências no de estudantes)
    bloqueado?: boolean;                         // true = há modal por cima: teclas inativas e automático pausado
  }): JSX.Element | null;
  export function BotaoCarrossel(p: { onClick: () => void; desabilitado?: boolean }): JSX.Element; // ícone Presentation + "Carrossel", variant outline size sm
  ```

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()`; `document.documentElement.requestFullscreen = vi.fn(async () => {})`; `document.exitFullscreen = vi.fn(async () => {})`; mock de `localStorage` limpo por teste)

```tsx
const itens = [
  { id: "1", nome: "Ana Lima", fotoUrl: null, linhas: ["TDS_A · Matutino · TDS", "Registro BG-1"] },
  { id: "2", nome: "Bia Reis", fotoUrl: "/b.jpg", linhas: [] },
  { id: "3", nome: "Caio Melo", fotoUrl: null, linhas: [] },
];
const abrir = (p = {}) => render(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto onFechar={vi.fn()} {...p} />);
const tecla = (key: string) => fireEvent.keyDown(document, { key });

it("mostra o atual: nome, linhas, contador; sem foto mostra iniciais", () => {
  abrir();
  expect(screen.getByRole("heading", { name: "Ana Lima" })).toBeInTheDocument();
  expect(screen.getByText("TDS_A · Matutino · TDS")).toBeInTheDocument();
  expect(screen.getByText("1 / 3")).toBeInTheDocument();
  expect(screen.getByText("AL")).toBeInTheDocument();
});
it("setas, PageDown/PageUp navegam e dão a volta", () => {
  abrir();
  tecla("ArrowLeft"); expect(screen.getByText("3 / 3")).toBeInTheDocument();
  tecla("ArrowRight"); tecla("PageDown"); expect(screen.getByText("2 / 3")).toBeInTheDocument();
  tecla("PageUp"); expect(screen.getByText("1 / 3")).toBeInTheDocument();
});
it("Espaço liga o automático; avança a cada N s; navegar reinicia a contagem", () => {
  abrir();
  tecla(" ");
  act(() => vi.advanceTimersByTime(5000)); expect(screen.getByText("2 / 3")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(4000)); tecla("ArrowRight"); // vai p/ 3 e reinicia
  act(() => vi.advanceTimersByTime(4000)); expect(screen.getByText("3 / 3")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1000)); expect(screen.getByText("1 / 3")).toBeInTheDocument();
  tecla(" "); act(() => vi.advanceTimersByTime(10000)); expect(screen.getByText("1 / 3")).toBeInTheDocument();
});
it("tempo livre: aceita 2, ignora 0 e texto, lembra no localStorage", () => {
  abrir();
  const campo = screen.getByLabelText("Segundos por pessoa");
  fireEvent.change(campo, { target: { value: "2" } });
  expect(localStorage.getItem("seshat:carrossel:segundos")).toBe("2");
  fireEvent.change(campo, { target: { value: "0" } }); fireEvent.blur(campo);
  expect((campo as HTMLInputElement).value).toBe("2");
  tecla(" "); act(() => vi.advanceTimersByTime(2000)); expect(screen.getByText("2 / 3")).toBeInTheDocument();
});
it("Esc e ✕ fecham; tela cheia é pedida ao abrir e liberada ao fechar", () => {
  const onFechar = vi.fn();
  abrir({ onFechar });
  expect(document.documentElement.requestFullscreen).toHaveBeenCalled();
  tecla("Escape"); expect(onFechar).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Fechar carrossel" })); expect(onFechar).toHaveBeenCalledTimes(2);
});
it("sair da tela cheia pelo navegador fecha", () => {
  const onFechar = vi.fn();
  abrir({ onFechar });
  Object.defineProperty(document, "fullscreenElement", { value: document.documentElement, configurable: true });
  fireEvent(document, new Event("fullscreenchange"));
  Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
  fireEvent(document, new Event("fullscreenchange"));
  expect(onFechar).toHaveBeenCalled();
});
it("bloqueado: teclas inativas e automático pausa", () => {
  const { rerender } = abrir();
  tecla(" ");
  rerender(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto onFechar={vi.fn()} bloqueado />);
  act(() => vi.advanceTimersByTime(10000)); tecla("ArrowRight");
  expect(screen.getByText("1 / 3")).toBeInTheDocument();
});
it("deslizar: arrastar 80 px para a esquerda avança", () => {
  abrir();
  const palco = screen.getByTestId("carrossel-palco");
  fireEvent.pointerDown(palco, { clientX: 300 }); fireEvent.pointerUp(palco, { clientX: 220 });
  expect(screen.getByText("2 / 3")).toBeInTheDocument();
});
it("lista com 1 item e lista que encolhe", () => {
  const { rerender } = render(<CarrosselCarometro itens={itens} titulo="T" aberto onFechar={vi.fn()} indiceInicial={2} />);
  rerender(<CarrosselCarometro itens={itens.slice(0, 1)} titulo="T" aberto onFechar={vi.fn()} indiceInicial={2} />);
  expect(screen.getByText("1 / 1")).toBeInTheDocument();
  tecla("ArrowRight"); expect(screen.getByRole("heading", { name: "Ana Lima" })).toBeInTheDocument();
});
it("foto com erro vira iniciais; extra é renderizado", () => {
  render(<CarrosselCarometro itens={[itens[1]]} titulo="T" aberto onFechar={vi.fn()} extra={(i) => <p>extra {i.id}</p>} />);
  fireEvent.error(screen.getByRole("img", { name: "Bia Reis" }));
  expect(screen.getByText("BR")).toBeInTheDocument();
  expect(screen.getByText("extra 2")).toBeInTheDocument();
});
it("fechado não renderiza", () => {
  render(<CarrosselCarometro itens={itens} titulo="T" aberto={false} onFechar={vi.fn()} />);
  expect(screen.queryByText("1 / 3")).toBeNull();
});
```

- [ ] **Step 2: Run to verify it fails** → FAIL (módulo inexistente).

- [ ] **Step 3: Implement**
  - Sobreposição `fixed inset-0 z-[45]` com `role="dialog" aria-modal="true" aria-label={titulo}`; topo: título, "n / total", botão ▶/⏸ (`aria-label` "Iniciar automático"/"Pausar automático"), campo `type="number" min=1` com `<label>` "Segundos por pessoa", botão ✕ `aria-label="Fechar carrossel"`.
  - Palco (`data-testid="carrossel-palco"`): setas ‹ › (`aria-label` "Anterior"/"Próximo"), foto 3x4 com `h-[60vh] aspect-[3/4] object-cover` (iniciais grandes sem foto ou `onError`), nome em `<h2>` grande (`text-5xl`), linhas em `text-2xl`, depois `extra?.(item)`. Nome atual numa `<div aria-live="polite" className="sr-only">`.
  - Índice: `useState(indiceInicial ?? 0)`, limitado a `itens.length - 1` a cada render; navegação circular.
  - Teclado: `keydown` em `document` enquanto `aberto && !bloqueado`: ArrowRight/PageDown → próximo, ArrowLeft/PageUp → anterior, " " → alterna automático (ignorar quando o foco está no campo de segundos), Escape → `onFechar`.
  - Automático: `setTimeout(segundos*1000)` recriado quando índice/automático/segundos mudam; `bloqueado` → `setAutomatico(false)`.
  - Tela cheia: ao abrir, `document.documentElement.requestFullscreen?.().catch(() => {})`; ao fechar/desmontar, `if (document.fullscreenElement) document.exitFullscreen().catch(() => {})`; `fullscreenchange`: se já esteve em tela cheia e `document.fullscreenElement` virou null → `onFechar()`.
  - Pré-carrega a foto do próximo com `new Image().src`.
  - `prefers-reduced-motion`: sem transição (`motion-safe:` nas classes de animação).
  - Foco: ao abrir, foco no botão ✕; ao fechar, devolve ao elemento que tinha foco.

- [ ] **Step 4: Run tests + cores-fixas** — `pnpm exec vitest run src/components/carrossel-carometro.test.tsx src/test/cores-fixas.test.ts` → PASS.

- [ ] **Step 5: Commit** — `git add artifacts/seshat/src/components/carrossel-carometro.tsx artifacts/seshat/src/components/carrossel-carometro.test.tsx artifacts/seshat/src/components/vidro/migracao.ts && git commit -m "feat(carometro): componente de carrossel em tela cheia"`

### Task 3: Carômetro de estudantes — botão, itens e ocorrências

**Files:**
- Modify: `artifacts/seshat/src/pages/seshat.tsx` (cabeçalho ~linha 695-730; exportar `EstudanteModal`)
- Create: `artifacts/seshat/src/pages/carometro/ocorrencias-slide.tsx`
- Test: `artifacts/seshat/src/pages/carometro/ocorrencias-slide.test.tsx`, `artifacts/seshat/src/pages/seshat-carrossel.test.tsx`

**Interfaces:**
- Consumes: `CarrosselCarometro`, `BotaoCarrossel` (Task 2); `itensEstudantes`, `semestreAtual`, `contarOcorrenciasPorTipo`, `textoOcorrencias` (Task 1).
- Produces: `export function OcorrenciasSlide(p: { estudanteId: string; proximoId?: string; onVer: () => void }): JSX.Element`.

- [ ] **Step 1: Write the failing tests**

`ocorrencias-slide.test.tsx` (mock de `fetch`; `vi.setSystemTime(new Date(2026, 10, 28))`; render com `QueryClientProvider`):
```tsx
it("busca as ocorrências do estudante e o calendário, mostra a contagem do semestre", async () => {
  // /api/calendario/semestres?ano=2026 → [{ano:2026,semestre:2,inicio:"2026-07-27",fim:"2026-12-18"}]
  // /api/ocorrencias?estudanteId=e1 → [{tipoDescricao:"Atraso",dataOcorrencia:"2026-09-01"}, {tipoDescricao:"Atraso",dataOcorrencia:"2026-03-01"}]
  render(<OcorrenciasSlide estudanteId="e1" onVer={vi.fn()} />);
  expect(await screen.findByText("Ocorrências em 2026.2: Atraso 1")).toBeInTheDocument();
});
it("'Ver ocorrências' chama onVer", async () => { /* clica no botão "Ver ocorrências" → onVer chamado */ });
it("erro na busca de ocorrências: linha omitida, botão continua", async () => { /* fetch 500 → sem texto de contagem; botão presente */ });
it("calendário indisponível usa jan–jun/jul–dez", async () => { /* semestres → 500; ocorrência em 2026-08-01 conta em "2026.2" */ });
it("pré-carrega o próximo estudante", async () => { /* proximoId="e2" → fetch chamado com /api/ocorrencias?estudanteId=e2 */ });
```
`seshat-carrossel.test.tsx` (mock de `useGetCarometro` com 2 turmas e 3 estudantes; `useHasPermission` controlável):
```tsx
it("botão Carrossel abre com os estudantes na ordem da grade", async () => { /* clicar "Carrossel" → heading do 1º estudante e "1 / 3" */ });
it("sem ocorrencias:view: nem contagem nem 'Ver ocorrências'", async () => { /* permissão falsa → queryByText(/Ocorrências em|Nenhuma ocorrência/) null; sem botão Ver ocorrências; fetch de /api/ocorrencias não chamado */ });
it("'Ver ocorrências' abre o modal do estudante atual e bloqueia o carrossel", async () => { /* com permissão: clicar → diálogo de ocorrências com o nome; ArrowRight não muda "1 / 3" enquanto aberto; fechar o modal → ArrowRight vai a "2 / 3" */ });
it("lista vazia: botão Carrossel desabilitado", () => { /* carometro sem grupos → botão disabled */ });
```

- [ ] **Step 2: Run to verify they fail** — `pnpm exec vitest run src/pages/carometro/ocorrencias-slide.test.tsx src/pages/seshat-carrossel.test.tsx` → FAIL.

- [ ] **Step 3: Implement**
  - `OcorrenciasSlide`: `useQuery({ queryKey: ["ocorrencias","estudante",estudanteId], queryFn: fetch(`${BASE}/api/ocorrencias?estudanteId=${id}`) })` — **mesma chave** do `EstudanteModal` (seshat.tsx ~253) para o cache ser compartilhado e a invalidação do modal atualizar a contagem; `useQuery({ queryKey: ["calendario-semestres", ano], queryFn: fetch(`${BASE}/api/calendario/semestres?ano=${ano}`) })` (falha → `[]`); `queryClient.prefetchQuery` para `proximoId`; texto com `textoOcorrencias`; carregando → "Carregando ocorrências…" discreto; botão `variant="outline"` "Ver ocorrências" (sempre, mesmo sem contagem). Texto ≥ `text-xl`.
  - `seshat.tsx`: `BotaoCarrossel` no cabeçalho ao lado dos filtros (desabilitado sem estudantes); montar `GrupoEstudantes[]` percorrendo `turnoNomes → cursoNomes → turmaGroups` exatamente como a grade; `titulo` = sigla da turma filtrada ou "Carômetro — Estudantes"; `const podeVerOcorrencias = useHasPermission("ocorrencias:view")`; `extra` = `OcorrenciasSlide` só se `podeVerOcorrencias`, com `onVer` → `setSelectedEstudante(<EstudanteCard do item atual>)` (manter um `Map<id, EstudanteCard>` montado junto dos itens); `bloqueado={!!selectedEstudante}`. O `EstudanteModal` já renderizado pela página aparece por cima (Dialog `z-50` > carrossel `z-[45]`). Ao fechar o carrossel, a grade volta como estava.

- [ ] **Step 4: Run tests + typecheck** — os dois arquivos + `pnpm run typecheck` → PASS.

- [ ] **Step 5: Commit** — `git add artifacts/seshat/src/pages/seshat.tsx artifacts/seshat/src/pages/carometro artifacts/seshat/src/pages/seshat-carrossel.test.tsx && git commit -m "feat(carometro): carrossel de estudantes com ocorrências do semestre"`

### Task 4: Carômetros de equipe + verificação no navegador

**Files:**
- Modify: `artifacts/seshat/src/pages/seshat-grupo.tsx` (`CarometroGrupoPage`, ~linha 238)
- Test: `artifacts/seshat/src/pages/seshat-grupo-carrossel.test.tsx`

**Interfaces:**
- Consumes: `CarrosselCarometro`, `BotaoCarrossel` (Task 2); `itensEquipe` (Task 1).

- [ ] **Step 1: Write the failing test** (mock de `fetch` do `endpoint` devolvendo 3 usuários, um deles repetido em dois turnos/cursos; `showDisciplinas` true)

```tsx
it("botão Carrossel abre sem repetidos, com funções e disciplinas", async () => {
  render(<CarometroCorpoDocente />);
  fireEvent.click(await screen.findByRole("button", { name: /Carrossel/ }));
  expect(screen.getByText("1 / 2")).toBeInTheDocument();
  expect(screen.getByText("professor")).toBeInTheDocument();
  expect(screen.queryByText(/Ocorrências/)).toBeNull();
});
it("lista vazia: botão desabilitado", async () => { /* endpoint → [] → botão disabled */ });
```

- [ ] **Step 2: Run to verify it fails** — `pnpm exec vitest run src/pages/seshat-grupo-carrossel.test.tsx` → FAIL.

- [ ] **Step 3: Implement** — `BotaoCarrossel` ao lado do `<h1>`; itens = `itensEquipe` sobre os usuários **na ordem em que aparecem na grade** (percorrer `turnoGroups → cursos → usuarios`; no caso sem turno, `usuarios`), com `disciplinas` só quando `showDisciplinas` (mesma regra do `UserPhotoCard`: disciplinas das ofertas daquele curso/turno — aqui, todas as ofertas do usuário, sem repetir, `disciplinaNome`); `titulo` = `titulo` da página.

- [ ] **Step 4: Full suite + typecheck** — `pnpm exec vitest run && pnpm run typecheck` → todos PASS.

- [ ] **Step 5: Verificação no navegador (Playwright, Chromium)** — subir `VITE_PORT=5173 pnpm -C artifacts/seshat run dev` (restaurar `artifacts/seshat/dev-dist/sw.js` depois), interceptar `**/api/**`: `/api/auth/me` → usuário com `permissions: ["*","ocorrencias:view","ocorrencias:create","carometro:view"]`; `/api/carometro*` → 1 grupo com 3 estudantes; `/api/ocorrencias?estudanteId=*` → 2 ocorrências do semestre; `/api/calendario/semestres*` → semestre que contém hoje; endpoint do corpo docente → 2 usuários; demais → `[]`. Checar: (1) `/carometro` → "Carrossel" → foto grande e "1 / 3"; (2) seta → "2 / 3"; (3) linha "Ocorrências em …"; (4) "Ver ocorrências" → diálogo visível por cima (screenshot); (5) Esc fecha; (6) `/carometro/corpo-docente` → "Carrossel" → "1 / 2". Screenshots no scratchpad.

- [ ] **Step 6: Commit** — `git add artifacts/seshat/src/pages/seshat-grupo.tsx artifacts/seshat/src/pages/seshat-grupo-carrossel.test.tsx && git commit -m "feat(carometro): carrossel nos carômetros de equipe"`
