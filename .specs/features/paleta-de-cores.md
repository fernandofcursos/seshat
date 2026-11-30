# Feature: Paleta de cores por pessoa

> Status: implementado ✅
> Design: `docs/superpowers/specs/2026-11-30-paleta-de-cores-design.md`

## Objetivo

Cada pessoa escolhe uma paleta de cores de destaque; a escolha fica na conta e volta em qualquer aparelho. O tema abre sempre **escuro** (ignora `prefers-color-scheme`); só o modo claro da acessibilidade (`a11y-light`) leva ao claro.

---

## Comportamento

- Menu do usuário → item **"Paleta de cores"** abre o dialog `SeletorPaleta` com amostras (nome em texto, atual com `aria-pressed`, alvo ≥ 44px, teclado).
- Escolher aplica na hora (otimista) e grava via `PUT /api/auth/me/paleta`; se falhar, volta à anterior e mostra toast. "Oceano (padrão)" grava `null`.
- A paleta vale para a **pessoa**, não para o papel: `POST /api/auth/switch-role` não devolve `paleta` e o cliente preserva a atual.
- A paleta **só** muda `--vd-aurora-1..4`, `--vd-destaque` e `--primary`. Não muda fundo, texto, claro/escuro nem cores com significado (status, grupos, dock).
- Alto contraste (`html.a11y-high-contrast`) e modo claro da acessibilidade vencem a paleta: os blocos de CSS têm `:not(.a11y-high-contrast)` e o `a11y-light` usa o par claro de cada paleta.

## Ids

`floresta`, `por-do-sol`, `violeta`, `rosa`, `grafite`; sem id (`null`) = **Oceano**, padrão (valores de `vidro.css`).

## Dados e API

- `usuarios.paleta` `varchar(20)` nulo. `GET /api/auth/me` devolve `paleta`; `PUT /api/auth/me/paleta` (ver `auth.md`).
- Lista de ids duplicada em `artifacts/seshat/src/lib/paleta-ids.ts` e `artifacts/api-server/src/lib/paletas.ts`; o teste `api-server/src/tests/paletas-paridade.test.ts` garante a igualdade.

## Espelho em `localStorage` (sem piscar)

- Chave `seshat:paleta` = `{ usuarioId, paleta }` (`lib/paleta-vidro.ts`: `lerEspelho`, `gravarEspelho`, `limparEspelho`). Gravado quando `/me` chega e a cada escolha.
- O script inline `#paleta-boot` em `index.html` aplica `data-vd-paleta` do espelho antes da primeira pintura. O app revalida após `/me`: se o servidor divergir, o servidor vence e o espelho é reescrito.
- Falha de `localStorage` (modo privado) nunca quebra nada.

## Logout e sessão

- Logout, `401` e falha ao carregar `/me` removem `data-vd-paleta` e apagam o espelho: a tela de login volta ao padrão.
- **Limite aceito**: se o navegador for fechado sem sair, o espelho permanece e a tela de login mostra a última paleta até o próximo `/me`. Não vaza dado, só a cor.

## Limites

- Só destaques mudam (ver acima). Contraste exigido: 4.5:1 texto e 3:1 elementos sobre a **pior superfície** do vidro, nos temas escuro e claro; verificado por `artifacts/seshat/src/styles/paletas.test.ts`.
- Não há CSP no SPA hoje. Se for adicionada, o script inline `#paleta-boot` (e o do VLibras) precisará de hash ou nonce.

## Como adicionar uma paleta

1. `artifacts/seshat/src/styles/paletas.css`: dois blocos `html[data-vd-area="vidro"]:not(.a11y-high-contrast)[data-vd-paleta="<id>"][data-vd-tema="escuro"|"claro"]` definindo `--vd-aurora-1..4`, `--vd-destaque`, `--primary`.
2. Adicionar o id a `PALETA_IDS` em `artifacts/seshat/src/lib/paleta-ids.ts` **e** em `artifacts/api-server/src/lib/paletas.ts`.
3. Adicionar a entrada em `PALETAS` (`artifacts/seshat/src/lib/paleta-vidro.ts`: id, nome, amostra).
4. Adicionar o id aos dois enums de `lib/api-spec/openapi.yaml` (`AuthMe.paleta` e `UpdatePaletaInput.paleta`) e rodar `pnpm --filter @workspace/api-spec run codegen` (o passo final `typecheck:libs` falhar é problema conhecido e pré-existente).
5. Rodar `paletas.test.ts` (contraste) e `paletas-paridade.test.ts` (cobre front x API e os enums do openapi); ambos devem passar.

## Arquivos-chave

| Arquivo | Responsabilidade |
|---|---|
| `artifacts/seshat/src/lib/paleta-ids.ts`, `paleta-vidro.ts` | Ids, `PALETAS`, `aplicarPaleta`, espelho |
| `artifacts/seshat/src/styles/paletas.css` | Cores por paleta × tema |
| `artifacts/seshat/src/contexts/auth.tsx` | Aplica/limpa a paleta; `escolherPaleta(id)` |
| `artifacts/seshat/index.html` | Script `#paleta-boot` |
| `artifacts/seshat/src/components/vidro/menu-usuario.tsx` | Item "Paleta de cores" + `SeletorPaleta` |
| `artifacts/api-server/src/routes/auth.ts` | `GET /me`, `PUT /me/paleta` |
