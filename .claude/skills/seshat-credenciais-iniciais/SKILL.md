# Skill: Credenciais iniciais (Carga de Dados → Enviar e-mails iniciais)

Depois de importar usuários (professores, coordenadores, estudantes, responsáveis…), o administrador envia o
e-mail inicial (código de acesso + senha provisória) **a qualquer tempo**, filtrando por perfil.

Spec: `docs/superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md`

## Princípio (LGPD / ISO 27001)

**Nenhuma senha é guardada.** A importação grava só o hash de uma senha aleatória desconhecida. No envio, o servidor
gera uma senha **nova** (`randomBytes(8)` base64url, 10 caracteres), grava só o hash bcrypt (custo 12) e a manda por
e-mail. Ela existe em memória apenas até o `sendMail`. Reenviar invalida o e-mail anterior.

**Falhou, volta como estava:** se o e-mail não sai (erro do provedor ou captura local, que não entrega), o hash
anterior é restaurado (só se a senha ainda for a gerada pelo envio). Quem já tinha uma senha válida por outro caminho
não a perde por uma falha transitória. Em desenvolvimento sem Resend/SMTP (captura local) todo envio conta como falha.

## Fila

Usuários da escola do token com `primeiro_acesso = true`, não excluídos e com e-mail real (fictício
`@sem-email.invalid` fica de fora). Não há coluna de "pendente": o estado `primeiro_acesso` é a fila. Quem já definiu
a própria senha **nunca** é alterado (`UPDATE ... WHERE primeiro_acesso = true`).

## Banco

`envios_credenciais_iniciais` (`id`, `escola_id`, `usuario_id`, `enviado_por`, `status` `enviado|falhou`,
`erro_codigo`, `criado_em`) — só ids e resultado, com RLS por escola. Migração (aplicar à mão, como as demais):

```bash
psql $DATABASE_URL -f scripts/migrate-envio-credenciais-iniciais.sql
```

Cria também a permissão `credenciais:enviar` e a concede a quem já tem `import:execute`.

## API (`routes/credenciais-iniciais.ts`)

Todas exigem `credenciais:enviar` + tenant (a escola vem sempre do token).

| Rota | Função |
|---|---|
| `GET /api/credenciais-iniciais?perfil=&status=&busca=&pagina=&porPagina=` | Lista pendentes: nome, perfis, e-mail **mascarado**, código de acesso, status, último envio, e `perfis` disponíveis. `porPagina` máx. 100 |
| `POST /api/credenciais-iniciais/enviar` `{ usuarioIds: uuid[≤500] }` ou `{ perfil, somenteNaoEnviados? }` | Gera senha, grava hash, envia, registra. Devolve `{ enviados, ignorados, restantes, falhas[{usuarioId, motivo}] }` |

`motivo` é um código fixo: `email_invalido` (e-mail ilegível/fictício: a senha **não** é trocada) ou `envio_falhou`.
Limite de 500 por chamada, com pausa de 200 ms entre e-mails; `restantes` diz quantos faltam.

## Código

- `lib/credenciais-iniciais.ts` — serviço (`enviarCredenciais`, `mascararEmail`, `gerarSenhaProvisoria`), com repositório injetável.
- `lib/credenciais-iniciais-repositorio.ts` — Drizzle. Fila e paginação em memória (o e-mail é cifrado).
- Front: `pages/carga-dados/enviar-emails.tsx` ("Selecionar todos do filtro" = todos os pendentes **não enviados do perfil**; fica desabilitado com busca/status ativos); menu Manutenção → Carga de Dados → **Importar dados** / **Enviar e-mails iniciais**.

## Auditoria

Uma entrada por chamada (`tabela: envios_credenciais_iniciais`) só com contagens. Nunca senha, e-mail ou nome.

## Remetente

Fixo `Seshat <noreply@seshat.app.br>` (ver `seshat-mailer`).
