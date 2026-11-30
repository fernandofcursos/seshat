# Design: Paleta de cores por pessoa + abertura sempre em modo escuro

**Data:** 2026-11-30
**Status:** Aguardando aprovação do responsável
**Tamanho:** mudança pequena (design curto)
**Relacionado:** `2026-11-26-seshat-vidro-dock-design.md` (§5.1 "Tema padrão" é alterado por este documento)

## 1. Intenção

- O Seshat abre em **modo escuro** para quem nunca escolheu nada.
- Cada pessoa pode escolher uma **paleta de cores** numa grade de amostras. Ao selecionar, o visual muda na hora.
- A escolha fica **gravada na conta** e volta quando a pessoa sai e entra de novo, em qualquer aparelho.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Seletor de paleta no menu do usuário (`components/vidro/menu-usuario.tsx`), com amostras; aplica e grava ao clicar.
- Paleta persistida em `usuarios` e devolvida em `GET /api/auth/me`.
- Tema padrão escuro, sem consultar `prefers-color-scheme`.

**Não-objetivos**
- A paleta **não** muda fundo, texto, nem escuro/claro. Só as cores de destaque: as quatro cores da aurora (`--vd-aurora-1..4`), `--vd-destaque` e `--primary` (decisão do responsável: "opção 1").
- Não migrar as preferências de acessibilidade do `localStorage` para a conta (fora do escopo; ver Abordagens, B).
- Não mexer em cores com significado (status de ocorrência, requerimento, cor de grupo, dock por módulo).

**Anti-objetivos (falha mesmo que "funcione")**
- Uma pessoa herdar a paleta de outra em computador compartilhado.
- Piscar a paleta padrão a cada carregamento para quem já escolheu outra.
- Perder contraste: texto/realce abaixo de 4.5:1 (texto) ou 3:1 (elementos) sobre o vidro com qualquer paleta.
- Quebrar o alto contraste ou o "modo claro" do menu de acessibilidade.

## 3. Situação atual

- `tema-vidro.ts` resolve `data-vd-tema`: `a11y-light` → claro; `dark` → escuro; senão `prefers-color-scheme`.
- Cores do vidro em `styles/vidro.css` (`--vd-*`) e `styles/area-vidro.css` (variáveis shadcn por tema).
- Preferências de acessibilidade ficam no `localStorage` (por navegador, não por conta).
- `usuarios` não tem campo de preferência. `GET /api/auth/me` (`api-server/src/routes/auth.ts`) não devolve nada de tema.
- Em `contexts/auth.tsx` ficam login/logout.

## 4. Abordagens

| # | Abordagem | Resultado |
|---|---|---|
| **A** | **Coluna `usuarios.paleta` (texto) + `data-vd-paleta` no `<html>`** | **Escolhida pelo responsável.** Simples, no padrão de `data-vd-tema`. Cada preferência futura pede outra coluna. |
| B | Coluna `preferencias` jsonb | Mais flexível, mais validação agora, sem necessidade hoje. |
| C | Só `localStorage` | Descartada: não é por conta; em computador compartilhado vaza para o próximo perfil. |

## 5. Design

### 5.1 Dados e API
- `usuarios.paleta`: `varchar(20)` nulo. Nulo = paleta padrão.
- Lista de ids permitidos definida **uma vez**, em código compartilhado entre front e API (ex.: `lib/` compartilhado ou constante espelhada com teste que garante igualdade). Servidor rejeita id fora da lista (400).
- `GET /api/auth/me` passa a devolver `paleta` (string ou `null`). Atualizar `openapi.yaml` e regenerar o client (`lib/api-client-react`, `lib/api-zod`).
- Novo endpoint `PUT /api/auth/me/paleta` `{ paleta: string | null }`, `requireAuth`, grava só no usuário autenticado (`req.usuarioId`). Atualiza `atualizadoEm`. Respeita RLS/multi-tenant como o restante de `auth.ts`.
- A paleta pertence à **pessoa (conta)**, não ao papel ativo: trocar de papel (`switch-role`) não troca a paleta. *(Minha decisão: no app, "perfil" também significa papel; o pedido "inclusive quando sair e logar" aponta para a pessoa.)*

### 5.2 Aplicação no front
- Novo `lib/paleta-vidro.ts` (ao lado de `tema-vidro.ts`): lista de paletas (id, nome, amostra), `aplicarPaleta(id | null)` grava/remove `document.documentElement.dataset.vdPaleta`, e hook `usePaleta()` (valor atual + `escolher(id)` com atualização otimista e rollback se o PUT falhar).
- CSS em `styles/paletas.css`: um bloco por paleta, `html[data-vd-area="vidro"]:not(.a11y-high-contrast)[data-vd-paleta="x"][data-vd-tema="escuro"|"claro"] { --vd-aurora-1..4, --vd-destaque, --primary }`. Cada paleta define o par escuro **e** o par claro (o claro continua existindo via acessibilidade). Sem `data-vd-paleta`, vale o que já existe (paleta atual = padrão "Oceano").
- Alto contraste sempre vence (`:not(.a11y-high-contrast)`).
- Paletas iniciais (*decisão minha*, o builder ajusta valores para passar contraste): **Oceano** (atual), **Floresta**, **Pôr do sol**, **Violeta**, **Rosa**, **Grafite**.

### 5.3 Padrão escuro e prioridade
- `resolverTema` muda: remove a consulta ao aparelho. Ordem: `a11y-light` → claro; senão → escuro. (`dark` do menu continua escuro.) Atualizar testes de `tema-vidro.test.ts` e a §5.1 do design do vidro.
- Acessibilidade vence a paleta: alto contraste e "modo claro" continuam valendo por cima; a paleta só pinta destaques.

### 5.4 Sem piscar e sem vazar entre pessoas
- Ao receber `/me`, aplicar `paleta` e espelhar em `localStorage` (chave `seshat:paleta:<usuarioId>`). Um script curto no `index.html` aplica o espelho antes da primeira pintura **somente** se houver uma sessão cujo id bata com a chave.
  - Se isso exigir saber o id antes de `/me`, usar uma única chave `seshat:paleta` com `{ usuarioId, paleta }` e conferir o id quando `/me` chegar; se divergir, o servidor vence e o espelho é reescrito.
- No **logout**, apagar o espelho e remover `data-vd-paleta`; a tela de login volta à paleta padrão.
- Falha ao ler/gravar `localStorage` (modo privado) não pode quebrar nada.

### 5.5 Seletor
- Em `menu-usuario.tsx`: item "Paleta de cores" abre um popover/dialog com grade de amostras (3 por linha no celular), a atual marcada com `aria-pressed`, nome visível em texto (não só cor), navegável por teclado, alvo ≥ 44px.
- Escolher aplica na hora (otimista), grava via PUT; erro mostra toast e volta à anterior. Opção "Padrão" volta ao nulo.

## 6. Restrições
- SDD: atualizar `.specs/features/acessibilidade.md` (tema padrão e precedência) e criar/ajustar spec do menu de usuário; skill `seshat-acessibilidade` e `banco-de-dados` se o ciclo de vida do schema exigir.
- Migração do banco seguindo o fluxo do projeto (ver skill `banco-de-dados`).
- LGPD: o campo não é dado pessoal sensível; nenhuma mudança de consentimento.
- Sem novas dependências.
- TDD (`/sp-test-driven-development`) em todo código novo.

## 7. Deixado para o builder
- Valores finais das cores das 6 paletas, verificados em contraste (4.5:1 texto / 3:1 elementos) nos temas escuro e claro.
- Onde mora a lista compartilhada de ids (front e API) e o teste de igualdade.
- Mecanismo exato do script anti-piscada no `index.html`, desde que cumpra §5.4.
- Layout fino do seletor dentro do menu do usuário.
- Estratégia de teste: unitários (`resolverTema`, `aplicarPaleta`, validação do endpoint), teste de API do PUT/GET, teste do logout limpando o espelho, conferência visual por paleta × tema.
