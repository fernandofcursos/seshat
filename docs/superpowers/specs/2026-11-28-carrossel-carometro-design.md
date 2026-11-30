# Carrossel do carômetro (modo projeção) — design

- **Data:** 2026-11-28
- **Tamanho:** médio (um componente novo usado em 7 telas)

## Intenção

Coordenação, supervisão e direção vão **projetar** o carômetro na escola (reuniões com a equipe: conselho de classe,
reunião pedagógica, familiarização com os rostos). A grade atual tem fotos 3x4 pequenas (até 10 por linha) e nome em
10 px — ilegível num projetor. O carrossel mostra **uma pessoa por vez**, foto grande e identificação logo abaixo,
legível do fundo da sala.

## Objetivos

- Nova opção **"Carrossel"** em todos os carômetros; a grade atual **permanece** como está (é o padrão).
- Carômetros: Estudantes (`/carometro`, `pages/seshat.tsx`) e os de equipe em `pages/seshat-grupo.tsx`
  (Equipe Gestora, Administração, Equipe Pedagógica, Corpo Docente, Apoio Operacional, Usuários Vinculados).
- **Avanço manual por padrão** + botão **▶ automático** que passa sozinho até pausar.
- **Tempo do automático livre e ajustável** (o usuário digita os segundos; padrão 5 s; mínimo 1 s).
- Tela cheia (Fullscreen API) com fundo escuro; foto 3x4 grande (~60% da altura da tela); identificação abaixo.
- **Situação disciplinar do aluno (pedido do usuário):** no slide do estudante, a **quantidade de ocorrências por tipo**
  e um link **"Ver ocorrências"** que abre o modal de ocorrências existente (pop-up) por cima do carrossel.
- **Quem vê:** o botão Carrossel aparece para quem já vê aquele carômetro (sem nova permissão). A linha de ocorrências e
  o link só aparecem para quem tem `ocorrencias:view` (a equipe); estudante/responsável vê só foto e identificação.

## Não-objetivos

- Abrir o carrossel em uma segunda janela/rota própria (tela estendida) — pode vir depois sobre o mesmo componente.
- Carômetro "Usuários" (`/seshat-usuarios`), fora do menu.
- Mudar a grade, o modal de ocorrências, filtros ou APIs.

## Anti-objetivos

- Projetar dados sensíveis além do pedido: o carrossel **não** mostra selo de menor, e-mail ou código de acesso; ocorrências
  só para quem tem `ocorrencias:view`.
- Tirar o usuário do fluxo atual: o carrossel nunca abre sozinho; Esc ou ✕ volta para a grade no mesmo ponto.

## Abordagens

1. **Componente compartilhado `CarrosselCarometro` em tela cheia (escolhida).** Recebe uma lista simples e cuida da
   tela cheia, navegação e automático; cada carômetro monta a lista com os dados que já carregou. Menos código, um só
   lugar para manter.
2. Página própria do carrossel (`/carometro/carrossel?...`) que busca os dados sozinha — permite projetar numa segunda
   janela, mas exige uma versão por carômetro, filtros pela URL e nova busca de dados. Descartada por ora: o uso comum é
   espelhar a tela do notebook.

## Desenho

### Componente `CarrosselCarometro` (`artifacts/seshat/src/components/carrossel-carometro.tsx`)

```ts
type ItemCarrossel = { id: string; nome: string; fotoUrl: string | null; linhas: string[] };
// props: { itens: ItemCarrossel[]; titulo: string; aberto: boolean; onFechar: () => void; indiceInicial?: number }
```

```
┌────────────────────────────────────────────────────────────┐
│  <titulo> · 12 / 40      ▶ automático  [ 5 ] s        ✕    │
│                    ┌──────────────┐                        │
│        ‹           │     FOTO     │           ›            │
│                    │  3x4 grande  │                        │
│                    └──────────────┘                        │
│                 MARIA EDUARDA SOUZA                        │  ← nome grande
│          linhas[0]  (ex.: turma · turno · curso)           │
│          linhas[1]  (ex.: Registro BG-12345)               │
│ Ocorrências em 2026.2: Atraso 3 · Indisciplina 1 [Ver ocorr.] │  ← só estudantes, só com ocorrencias:view
└────────────────────────────────────────────────────────────┘
```

- Abre em tela cheia (`requestFullscreen` no contêiner; se o navegador recusar, ocupa a janela inteira com
  `fixed inset-0` mesmo assim). Sair da tela cheia pelo navegador (Esc nativo) também fecha o carrossel.
- Sem foto: iniciais grandes no lugar da foto.
- Navegação: setas na tela; teclado ← → (e PageUp/PageDown, que é o que passadores de slides enviam); deslizar no toque
  (base: `components/ui/carousel.tsx`, Embla — já no projeto). **Espaço** liga/desliga o automático; **Esc** fecha.
  Navegação circular (depois do último volta ao primeiro).
- Automático: troca a cada N segundos (campo numérico livre, padrão 5, mínimo 1); qualquer navegação manual reinicia a
  contagem; pausa ao fechar. O valor escolhido é lembrado no navegador (localStorage, com try/catch).
- Pré-carrega a foto seguinte para a troca não piscar.
- Lista vazia: botão "Carrossel" desabilitado.
- Acessibilidade: foco preso no carrossel enquanto aberto; o nome do slide atual em região `aria-live="polite"`;
  respeita `prefers-reduced-motion` (troca sem animação).
- Cores por tokens de tema / tela escura própria — sem cores neutras fixas (teste `cores-fixas`); registrar o componente
  em `COMPONENTES_COMPARTILHADOS` de `components/vidro/migracao.ts` se for o caso desse teste.

### Estudantes (`pages/seshat.tsx`)

- Botão **"Carrossel"** no cabeçalho, junto dos filtros.
- Itens = estudantes **dos filtros atuais**, na ordem da grade (turno → curso → turma → como já ordenado).
- Identificação: `linhas = ["<turmaSigla> · <turnoNome> · <cursoNome>", "Registro <registro>"]`.
- Título: a turma filtrada, se houver; senão "Carômetro — Estudantes".
- **Ocorrências por tipo** (só com `ocorrencias:view`): ao exibir um slide, busca `GET /api/ocorrencias?estudanteId=<id>`
  (mesma rota e mesma `queryKey` `["ocorrencias","estudante",id]` do modal, via TanStack Query — cache compartilhado) e
  pré-carrega o próximo. Agrupa por `tipoDescricao` (nulo → "Ocorrência"), ordem por quantidade decrescente; mostra
  "Tipo N · Tipo N"; sem nenhuma → "Nenhuma ocorrência"; carregando → indicador discreto; erro → linha omitida.
  Período: **somente o semestre letivo atual** (decisão do usuário), filtrando por `dataOcorrencia` dentro de
  [início, fim] do semestre. O semestre vem do calendário pedagógico (`GET /api/calendario/semestres?ano=<ano>`,
  tabela `calendario_semestres`): o que contém hoje; se hoje estiver entre semestres (recesso), o último que já
  terminou; se o calendário não tiver o ano cadastrado, a regra já usada nos portais (jan–jun = 1, jul–dez = 2,
  com o semestre indo do primeiro ao último dia desses meses). A linha indica o período: "Ocorrências em 2026.2:
  Atraso 3 · Indisciplina 1" / "Nenhuma ocorrência em 2026.2". O modal aberto por "Ver ocorrências" continua mostrando
  o histórico completo, como hoje.
- **"Ver ocorrências"** abre o `EstudanteModal` existente por cima do carrossel; ao fechar, volta ao mesmo slide e as
  contagens se atualizam (invalidação já feita pelo modal). O automático pausa enquanto o modal está aberto e não
  retoma sozinho. Teclas do carrossel (setas, Espaço, Esc) não agem com o modal aberto (Esc fecha só o modal).
- **Tela cheia + modal:** em tela cheia só o elemento em tela cheia é exibido; o modal (Radix Dialog, que usa portal no
  `body`) deve ser renderizado **dentro** do contêiner do carrossel (prop `container` do Portal) — senão fica invisível
  na projeção. O componente expõe um slot/render-prop para conteúdo extra do slide (`extra?: (item) => ReactNode`) e
  o contêiner para portais; o carômetro de estudantes usa isso para a linha de ocorrências e o modal.

### Equipe (`pages/seshat-grupo.tsx`, `CarometroGrupoPage`)

- Botão **"Carrossel"** ao lado do título.
- Itens = usuários **sem repetição** (a mesma pessoa pode aparecer em vários turnos/cursos), na ordem em que
  aparecem na grade; nome = `nome ?? e-mail` (mesma regra do cartão).
- Identificação: `linhas[0]` = funções (nomes das roles, separados por " · "); `linhas[1]` = cursos coordenados
  (para coordenador) ou disciplinas (quando o carômetro mostra disciplinas), separados por " · ".
- Título: o título do carômetro (ex.: "Corpo Docente").

### Testes

- Componente: renderiza item atual (nome, linhas, contador "n / total"); → ← e PageDown/PageUp navegam e dão a volta;
  Espaço liga/desliga o automático; automático avança após N s (fake timers) e reinicia ao navegar; Esc/✕ chama
  `onFechar`; sem foto mostra iniciais; campo de tempo aceita valor livre e rejeita < 1.
- Montagem das listas (funções puras): estudantes respeitam a ordem/filtros; equipe remove repetidos e monta as linhas.
- Ocorrências: semestre atual (dentro do calendário, recesso → último encerrado, sem calendário → jan–jun/jul–dez) e
  filtro por `dataOcorrencia` nos limites inclusivos; agrupamento por tipo (contagem, ordem, tipo nulo); linha oculta sem `ocorrencias:view`; "Ver ocorrências"
  abre o modal dentro do contêiner do carrossel e pausa o automático; teclas do carrossel inativas com o modal aberto.
- Verificação no navegador (Playwright): abrir o carrossel em Estudantes e em Corpo Docente, navegar e sair; em tela
  cheia, abrir "Ver ocorrências" e confirmar que o modal aparece.

## Para o construtor

Tamanhos exatos de fonte/foto, ícones, animação de troca, posição dos controles, nomes de funções auxiliares.
