# Roteiro de atualização em produção (recriação do zero)

Produção: EC2 com docker-compose (`docker-compose.aws.yml`), banco em container `pgvector/pgvector:pg18` e
Cloudflare Named Tunnel em `https://seshat.app.br`. Todos os comandos rodam **na EC2**, pelo Session Manager do
console AWS (EC2 → Instances → Connect → Session Manager). Nunca no Mac.

Este roteiro **apaga o banco e recria tudo** a partir da `main`. Só vale enquanto não houver dados reais.
Se já existirem dados, pare e peça um roteiro de migração incremental.

A EC2 chegou a este ponto rodando a branch `claude/wonderful-feynman-Klc3C` (base do PR #88), com alterações
locais não commitadas. As que ainda faziam falta (banco em container, polyfill de `DOMMatrix`, volume de uploads)
agora estão no `docker-compose.aws.yml` da `main`; o resto a `main` já incorporou.

## Pré-requisitos (uma vez)

1. Senha de app do Gmail revogada (feito).
2. Resend: domínio `seshat.app.br` **Verified** (SPF e DKIM) e uma API Key com permissão "Sending access"
   restrita a esse domínio. **Não cole a chave em chat, e-mail ou commit.** Ela entra no passo 3, digitada sem eco.
3. Decidir o e-mail do administrador inicial (`ADMIN`), usado no passo 6.

## Passo a passo

### 1. Conferir o ambiente e guardar o que existe

```bash
whoami && cd ~/seshat && git status -sb | head -3
docker exec seshat-db-1 psql -U postgres seshat -c "select count(*) as usuarios from usuarios"
```

```bash
cp .env.aws ~/env.aws.bak
git diff > ~/ec2-local-antes-do-reset.patch
docker exec seshat-db-1 pg_dump -U postgres seshat | gzip > ~/seshat-antes-do-reset.sql.gz
ls -lh ~/env.aws.bak ~/ec2-local-antes-do-reset.patch ~/seshat-antes-do-reset.sql.gz
```

### 2. Parar e apagar o banco antigo (DESTRUTIVO)

Use ainda o compose antigo, para derrubar os containers e o volume do banco:

```bash
docker compose -f docker-compose.aws.yml --env-file .env.aws down -v
docker ps -a --format '{{.Names}}' | grep seshat || echo "nenhum container seshat"
docker volume ls | grep -E 'pgdata' || echo "volume removido"
docker network inspect seshat-aws-net >/dev/null 2>&1 && echo "rede ok" || docker network create seshat-aws-net
```

O cloudflared (systemd) continua rodando e aponta para `localhost:80`; não mexa nele.

### 3. Trazer a `main` e ajustar o `.env.aws`

```bash
git stash push -m "ec2-antes-do-reset"
git fetch origin main
git checkout -B main origin/main
git log --oneline -1
```

Senha nova do banco e variáveis de e-mail. O banco é novo, então a senha pode mudar:

```bash
SENHA=$(openssl rand -hex 24)
sed -i '/^POSTGRES_PASSWORD=/d' .env.aws
sed -i "s#^DATABASE_URL=.*#DATABASE_URL=postgresql://postgres:${SENHA}@db:5432/seshat#" .env.aws
echo "POSTGRES_PASSWORD=${SENHA}" >> .env.aws
unset SENHA
sed -i -E '/^(SMTP_|RESEND_FROM|RESEND_API_KEY=)/d' .env.aws
```

Chave do Resend, digitada sem aparecer na tela:

```bash
read -rsp "Cole a RESEND_API_KEY e tecle Enter: " CHAVE; echo
echo "RESEND_API_KEY=${CHAVE}" >> .env.aws
unset CHAVE
chmod 600 .env.aws
```

Conferir (valores mascarados). Devem existir `DATABASE_URL`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, `ENCRYPTION_KEY`,
`FRONTEND_URL=https://seshat.app.br` e `RESEND_API_KEY`:

```bash
sed -E 's/=(.{3}).*/=\1****/' .env.aws
```

### 4. Construir as imagens e subir só o banco

```bash
docker compose -f docker-compose.aws.yml --env-file .env.aws build
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d db
docker compose -f docker-compose.aws.yml --env-file .env.aws ps db
```

Aguarde `healthy`. Se o build falhar por falta de memória (t3.micro), crie swap e repita:
`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`.

### 5. Criar o schema (Drizzle) e as extensões

Os comandos rodam dentro da imagem do `api-server`, que já tem Node, pnpm e drizzle-kit:

```bash
C="docker compose -f docker-compose.aws.yml --env-file .env.aws"
$C exec -T db psql -U postgres -d seshat -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS unaccent;'
$C run --rm --no-deps -T api-server pnpm --filter @workspace/db run push-force
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) from information_schema.tables where table_schema='public'"
```

O último comando deve imprimir **87**. Não use `scripts/init-schema.sql`: está desatualizado.

### 6. Administrador inicial

```bash
ADMIN="e-mail-do-administrador@exemplo.com"
$C run --rm --no-deps -T api-server pnpm --filter @workspace/api-server run seed-admin "$ADMIN"
```

A saída mostra o **código de acesso e a senha provisória uma única vez**. Anote-os agora; o primeiro login exige
trocar a senha. Não é enviado e-mail nesta etapa.

### 7. Migrações SQL (ordem importa)

Rodam a partir dos arquivos do host, sem copiá-los para dentro do container:

```bash
for f in migrate-multi-tenant migrate-importar-base-alunos migrate-importar-professores-seshat \
         migrate-envio-credenciais-iniciais migrate-carometro-escopo migrate-paleta migrate-admin-escola \
         migrate-requerimentos seed-modulos migrate-escola-id-padrao; do
  echo "== $f"
  $C exec -T db psql -U postgres -d seshat -v ON_ERROR_STOP=1 -q < scripts/$f.sql || { echo "FALHOU: $f"; break; }
done
```

Os dois últimos completam um banco novo: `migrate-requerimentos` semeia os tipos e assuntos de requerimento, e
`seed-modulos` cria as permissões de Almoxarifado, Avisos, Calendário, Horários, Leitura de QR Code, EEAA, Sala de
Recursos e SOE, concede-as aos papéis (o `administrador` recebe todas), cria o tipo de ocorrência `saida-antecipada`
(sem ele a leitura de QR Code dá erro) e os tipos padrão de avisos. Os `migrate-*.sql` antigos que não estão na
lista foram feitos para atualizar bancos já existentes e **falham ou criam tabelas obsoletas** num banco novo: não os rode.

`migrate-escola-id-padrao` **deve ser o último da lista**. A migração multi-tenant torna `escola_id` obrigatório em 55
tabelas, mas parte do código (turma↔turno, e-mails de estudantes, avisos, carteiras, fotos, requerimentos e os
importadores CSV) grava sem informar a escola e falharia com `campo obrigatório vazio em <tabela>.escola_id`. O script
define um valor padrão: a escola da sessão e, sem sessão, a **única** escola cadastrada. Com mais de uma escola e sem
sessão ele **recusa** a gravação, em vez de atribuir à escola errada.

Conferir: escola criada, RLS ativo e permissão de credenciais:

```bash
$C exec -T db psql -U postgres -d seshat -Atc "select sigla from escolas"
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) filter (where relrowsecurity) as com_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r'"
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) from permissoes where recurso='credenciais'"
```

Esperado: `ETSM`, um número de tabelas com RLS maior que zero e `1`.

### 7b. Dar ao administrador acesso à plataforma (menu "Escolas")

O administrador criado no passo 6 tem o papel `administrador`, que **não** vê *Plataforma → Escolas*. Esse menu
só aparece com a permissão `admin-escolas:manage`, que pertence ao papel `super_admin` (criado no passo 7).
Conceda o papel (troque o e-mail pelo do administrador do passo 6):

```bash
$C exec -T db psql -U postgres -d seshat -v ON_ERROR_STOP=1 -q <<'SQL'
INSERT INTO usuarios_roles (usuario_id, role_id, escola_id)
SELECT u.id, r.id, u.escola_id FROM usuarios u, roles r
WHERE u.email_hash = encode(digest(lower('noreplay.seshat.etsm@gmail.com'), 'sha256'), 'hex')
  AND r.nome = 'super_admin'
ON CONFLICT DO NOTHING;
SQL
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) from usuarios_roles ur join roles r on r.id = ur.role_id join usuarios u on u.id = ur.usuario_id where r.nome = 'super_admin' and u.email_hash = encode(digest(lower('noreplay.seshat.etsm@gmail.com'), 'sha256'), 'hex')"
```

Esperado: `1`. A pessoa precisa **sair e entrar de novo** para o menu aparecer. O uso da tela está em
[`docs/importacao-dados.md`](./importacao-dados.md#acessar-a-escola-e-criar-o-administrador-da-escola).

### 7c. Se o "Criar Admin" da escola já falhou com erro 500

Antes da correção de 30/11/2026, a tela *Plataforma → Escolas → Criar Admin* gravava o usuário e depois falhava ao
gravar o papel, deixando um **usuário órfão** (sem papel e sem e-mail enviado). Depois de atualizar o `api-server`
(passo 8), remova o órfão **antes de tentar de novo**, senão a tela só vincula o papel e não gera senha. Confira
primeiro (troque o e-mail pelo que foi digitado na tela):

```bash
$C exec -T db psql -U postgres -d seshat -Atc "select id, primeiro_acesso, (select count(*) from usuarios_roles ur where ur.usuario_id = u.id) as papeis from usuarios u where email_hash = encode(digest(lower('EMAIL_DO_ADMIN_DA_ESCOLA'), 'sha256'), 'hex')"
```

Se aparecer **uma linha com `primeiro_acesso = t` e `papeis = 0`**, é o órfão. Apague-o:

```bash
$C exec -T db psql -U postgres -d seshat -v ON_ERROR_STOP=1 -q -c "delete from usuarios u where email_hash = encode(digest(lower('EMAIL_DO_ADMIN_DA_ESCOLA'), 'sha256'), 'hex') and primeiro_acesso = true and not exists (select 1 from usuarios_roles ur where ur.usuario_id = u.id)"
```

### 8. Subir a aplicação

```bash
$C up -d --build
$C ps
$C logs --tail=40 api-server
curl -s http://localhost/api/healthz
```

### 9. Verificação

- [ ] `https://seshat.app.br/api/healthz` responde OK.
- [ ] Login do administrador com o código e a senha provisória do passo 6, e a troca obrigatória de senha.
- [ ] Depois de sair e entrar de novo, aparece **Plataforma → Escolas** com a escola ETSM (passo 7b).
- [ ] Os menus dos módulos aparecem para o administrador: Almoxarifado, Calendário Escolar, Quadro de Horários, SOE, EEAA e Sala de Recursos.
- [ ] Abre em **modo escuro**; menu do usuário → **Paleta de cores** salva e volta após sair e entrar.
- [ ] Página `mailer-diagnostico`: modo **Resend** ativo (não "captura local").
- [ ] Rota `mailer-test`: e-mail real chega na caixa de entrada.
- [ ] Manutenção → Carga de Dados → **Importar dados** e **Enviar e-mails iniciais** aparecem.
- [ ] Estudante e responsável (quando existirem) não acessam o Carômetro.
- [ ] Portal do estudante/responsável → Cartão de Liberação → Diário: com cartão de hoje fora da janela de ±5 min,
      aparece "Seu cartão expirou. Solicite novo cartão, caso necessário."

### 10. Importar os dados e enviar os e-mails iniciais

O passo a passo completo, para iniciantes (ordem das importações, formatos dos arquivos, conferências e
problemas comuns), está em [`docs/importacao-dados.md`](./importacao-dados.md). O resumo do envio:

Só depois de importar os dados e de o `mailer-test` chegar na caixa de entrada.

1. Enviar primeiro para **um perfil pequeno** (ex.: equipe gestora) e confirmar o recebimento.
2. Seguir perfil por perfil. O limite é de 500 por chamada, com pausa de 200 ms; a tela mostra quantos restam.
3. Cada envio gera uma senha provisória nova e invalida a anterior. Quem já definiu a própria senha nunca é alterado.
4. Em falha, a senha anterior é restaurada. Códigos: `email_invalido` e `envio_falhou`.
   Com captura local (sem Resend) todo envio conta como falha.

## Atualização incremental: isolamento por escola (PRs #134 e #135)

Para um banco que **já tem dados** (não recria nada). Na EC2, o banco é o container `db`: não há `psql` nem
`DATABASE_URL` no host, então use o script, que lê cada `.sql` do host e o entrega ao `psql` do container.

```bash
cd ~/seshat && git pull origin main
bash scripts/migrar-isolamento-ec2.sh
```

O que ele faz, nesta ordem, parando no primeiro erro:

1. confere o banco e a função `escola_id_da_sessao()` (vem de `migrate-multi-tenant` e `migrate-escola-id-padrao`);
2. backup (`scripts/backup-db.sh`);
3. `migrate-roles-permissoes-escola.sql` (ajustes de permissões por escola);
4. `migrate-turnos-escola.sql` (turnos por escola; aborta se houver várias escolas sem a escola padrão);
5. `migrate-cursos-escola-unico.sql` (curso único por escola, não global);
6. `build` do `api-server` e `push-force` do Drizzle com o schema novo;
7. `up -d --build` e conferência do `healthz`.

Cada `.sql` é idempotente e roda numa transação: se falhar, nada daquele arquivo é aplicado e pode ser repetido.
`--so-sql` roda só os passos 1 a 5 (e mostra o que falta); `--sem-backup` pula o passo 2 (não recomendado).

Conferir depois:

```bash
C="docker compose -f docker-compose.aws.yml --env-file .env.aws"
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) from turnos where escola_id is null"
$C exec -T db psql -U postgres -d seshat -Atc "select count(*) from cursos where escola_id is null"
```

Os dois devem ser `0`. Em `cursos`, linhas com escola ambígua ficam `NULL` e pedem ajuste manual (o script avisa).
Rollback: restaurar o backup do passo 2 (ver `scripts/backup-db.sh`).

## Backup diário

O banco passa a receber dados reais: ative o backup antes de importar qualquer coisa.

```bash
cd ~/seshat && git pull origin main
chmod +x scripts/backup-db.sh
./scripts/backup-db.sh
ls -lh ~/backups
```

Agendamento (o Amazon Linux não traz o cron; instale o `cronie`). Todo dia às 03:10, retenção de 7 dias:

```bash
sudo dnf install -y cronie && sudo systemctl enable --now crond
( crontab -l 2>/dev/null | grep -v backup-db.sh; echo '10 3 * * * $HOME/seshat/scripts/backup-db.sh >> $HOME/backups/backup.log 2>&1' ) | crontab -
crontab -l
```

Teste rápido (cerca de 3 minutos): `scripts/testar-backup.sh` restaura o último backup num banco temporário
(`seshat_restore_test`, apagado no fim) e confere a contagem de tabelas, e agenda uma execução pelo cron para daqui
a ~2 minutos. A linha temporária é removida ao final, mesmo em caso de erro, e a linha diária é preservada.

```bash
./scripts/testar-backup.sh              # os dois testes
./scripts/testar-backup.sh restauracao  # só a restauração
./scripts/testar-backup.sh cron         # só o cron
```

Limitação: os backups ficam no mesmo disco da EC2. Se a instância for perdida, eles vão junto.
Quando houver dados reais, copie-os para fora (ex.: um bucket S3 com a role da instância).

## Limpeza após a estabilização

Quando o sistema estiver validado, apague o que guarda segredos e dados do banco antigo:

```bash
shred -u ~/env.aws.bak
rm -f ~/seshat-antes-do-reset.sql.gz ~/ec2-local-antes-do-reset.patch
git stash drop
```

## Rollback

Os arquivos guardados no passo 1 permitem voltar ao estado anterior:

```bash
$C down
git checkout -f claude/wonderful-feynman-Klc3C
git stash pop
cp ~/env.aws.bak .env.aws
```

O banco antigo está em `~/seshat-antes-do-reset.sql.gz` (restaurar com `gunzip -c ... | docker exec -i <db> psql -U postgres seshat`
depois de subir um banco vazio). Como o volume antigo foi apagado, o rollback devolve o código, não os dados vivos.

## Riscos conhecidos

- **`migrate-multi-tenant` precisa do `pgvector`.** A imagem `pgvector/pgvector:pg18` já o tem. Em outra imagem, o passo 7 falha na etapa 9.
- **Passos 5 a 7 não foram testados na EC2.** A sequência foi validada num Postgres 16 descartável (sem a parte do `vector`).
- **Flash de carregamento:** quem usa "Modo claro" vê escuro e depois claro a cada carga.
- **Oceano claro:** o realce `#0e7490` marca 4,12:1 de contraste no pior caso, abaixo dos 4,5 exigidos para texto.
- **Seletor de paleta:** testado só de forma automatizada, sem clique real no navegador.
- **Backups:** não há rotina automática. Agende um `pg_dump` diário antes de importar dados reais.
