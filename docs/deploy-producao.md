# Roteiro de atualização em produção

Produção: EC2 com docker-compose (`docker-compose.aws.yml`), Cloudflare Named Tunnel e systemd, em
`https://seshat.app.br`. Todos os comandos abaixo rodam **na EC2** (sessão SSM), nunca no Mac.

Esta atualização leva a `main` até o commit `c7ee0b8` (PRs #114 a #119).

## O que muda

| PR | Mudança | Exige no servidor |
|---|---|---|
| #114 | Carga de Dados: envio de e-mails iniciais sem guardar senha | `scripts/migrate-envio-credenciais-iniciais.sql` |
| #115 | Carômetro: escopo por papel | `scripts/migrate-carometro-escopo.sql` |
| #116 a #118 | Correções do Sonar | nada |
| #119 | Paleta de cores por perfil e abertura em modo escuro | `scripts/migrate-paleta.sql` (coluna `usuarios.paleta`) |
| — | Mensagem "Seu cartão expirou. Solicite novo cartão, caso necessário." nos portais do estudante e do responsável | nada |

Sem a migração da paleta, o login e o `GET /api/auth/me` falham. Aplique **antes** de subir os containers novos.

## Antes de começar (uma vez)

1. **Revogar a senha de app do Gmail** da conta `noreplay.seshat.etsm@gmail.com`. Ela está no histórico do git
   (commit `53a64bb` só a ocultou no arquivo atual). Revogar no Google é o que resolve.
2. **Resend:** criar uma chave com permissão "Sending access" restrita ao domínio `seshat.app.br`
   (resend.com → API Keys). Conferir que o domínio está verificado (SPF e DKIM no DNS do Cloudflare).
3. **Descobrir onde está o banco.** O `docker-compose.aws.yml` fala em RDS; o chat de implantação fala em
   container PostgreSQL. Veja o `DATABASE_URL` em `.env.aws` e use o mesmo nos comandos `psql` abaixo.

## Passo a passo

### 1. Backup

```bash
cd ~/seshat
set -a; source .env.aws; set +a
pg_dump "$DATABASE_URL" -Fc -f ~/seshat-backup-$(date +%Y%m%d-%H%M).dump
ls -lh ~/seshat-backup-*.dump
```

Se o banco for um container e o `pg_dump` não existir no host, rode-o dentro do container do banco.

### 2. Atualizar o código

```bash
cd ~/seshat
git fetch origin main
git log --oneline HEAD..origin/main | head -20
git pull origin main
```

### 3. Ajustar o `.env.aws`

```bash
nano .env.aws
```

- Incluir `RESEND_API_KEY=re_...` (modo recomendado: HTTPS/443, prioridade sobre o SMTP).
- Remover `RESEND_FROM` e `SMTP_FROM`. Foram removidas e são ignoradas; o remetente é fixo:
  `Seshat <noreply@seshat.app.br>`.
- Se mantiver SMTP como reserva, o servidor precisa aceitar esse remetente. Não reutilize a senha do Gmail revogada.
- Manter `FRONTEND_URL=https://seshat.app.br`.

### 4. Migrações (idempotentes, nesta ordem)

```bash
psql "$DATABASE_URL" -f scripts/migrate-envio-credenciais-iniciais.sql
psql "$DATABASE_URL" -f scripts/migrate-carometro-escopo.sql
psql "$DATABASE_URL" -f scripts/migrate-paleta.sql
```

Conferir:

```bash
psql "$DATABASE_URL" -c "\d usuarios" | grep paleta
psql "$DATABASE_URL" -c "SELECT recurso, acao FROM permissoes WHERE recurso = 'credenciais'"
psql "$DATABASE_URL" -c "SELECT count(*) FROM envios_credenciais_iniciais"
```

### 5. Subir a versão nova

```bash
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
docker compose -f docker-compose.aws.yml --env-file .env.aws ps
docker compose -f docker-compose.aws.yml --env-file .env.aws logs --tail=50 api-server
```

O `frontend` só sobe quando o healthcheck do `api-server` passa.

### 6. Verificação

- [ ] `curl -s https://seshat.app.br/api/healthz` responde OK.
- [ ] Login funciona e abre em **modo escuro**.
- [ ] Menu do usuário → **Paleta de cores**: escolher outra, sair, entrar de novo e conferir que a escolha voltou.
- [ ] Carômetro: um perfil de **estudante** e um de **responsável** não conseguem acessar; coordenação e gestão continuam acessando.
- [ ] Portais do estudante e do responsável → Cartão de Liberação → Diário: com um cartão de hoje já fora da janela de ±5 min,
      aparece "Seu cartão expirou. Solicite novo cartão, caso necessário."
- [ ] Manutenção → Carga de Dados → **Enviar e-mails iniciais** aparece para quem tinha `import:execute`.
- [ ] Página `mailer-diagnostico`: modo **Resend** ativo (não "captura local").
- [ ] Rota `mailer-test`: enviar um e-mail real para um endereço seu e receber na caixa de entrada.

### 7. Envio dos e-mails iniciais

1. Enviar primeiro para **um perfil pequeno** (ex.: equipe gestora) e confirmar o recebimento.
2. Depois seguir perfil por perfil. O limite é de 500 por chamada, com pausa de 200 ms entre e-mails; a tela mostra quantos restam.
3. Cada envio gera uma senha provisória nova e invalida a anterior. Quem já definiu a própria senha nunca é alterado.
4. Falhas voltam ao estado anterior (a senha antiga é restaurada). Códigos de falha: `email_invalido` e `envio_falhou`.
   Com captura local (sem Resend) todo envio conta como falha — por isso confira o item de diagnóstico acima antes.

## Rollback

```bash
cd ~/seshat
git log --oneline -8                  # anote o commit anterior ao pull
git checkout <commit-anterior>
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
```

As migrações são aditivas (tabela e coluna novas) e o código antigo as ignora, então não precisam ser desfeitas.
Só a `migrate-carometro-escopo.sql` remove permissões (estudante e responsável perdem `carometro:view`); para reverter,
restaure do backup do passo 1 ou reconceda a permissão à mão.

## Riscos conhecidos

- **Flash de carregamento:** quem usa "Modo claro" na acessibilidade vê escuro e depois claro a cada carga.
- **Oceano claro:** o realce `#0e7490` marca 4,12:1 de contraste no pior caso, abaixo dos 4,5 exigidos para texto.
- **Seletor de paleta:** o diálogo foi testado só de forma automatizada, sem clique real no navegador.
  Se algo estiver estranho, o passo de verificação da paleta é o primeiro a olhar.
