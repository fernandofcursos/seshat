#!/usr/bin/env bash
# =============================================================================
# scripts/migrar-isolamento-ec2.sh — migrações do isolamento por escola (EC2)
#
# Roda NA EC2 (Session Manager), na pasta do projeto, depois de `git pull origin main`.
# O banco é o container `db` do docker-compose.aws.yml: não há psql nem DATABASE_URL no host,
# então cada .sql é lido do host e entregue ao psql de dentro do container (stdin).
#
# Ordem (cada passo para o script se falhar; os .sql são idempotentes e transacionais):
#   1. confere que o banco está de pé e que migrate-escola-id-padrao já foi aplicada
#   2. backup (scripts/backup-db.sh)
#   3. migrate-roles-permissoes-escola.sql
#   4. migrate-turnos-escola.sql
#   5. migrate-cursos-escola-unico.sql
#   6. build da imagem do api-server + drizzle push-force (schema Drizzle novo)
#   7. sobe a aplicação (up -d) e confere o healthz
#
# Uso:
#   bash scripts/migrar-isolamento-ec2.sh              # tudo
#   bash scripts/migrar-isolamento-ec2.sh --so-sql     # só os passos 1 a 5 (sem build/push/up)
#   bash scripts/migrar-isolamento-ec2.sh --sem-backup # pula o passo 2 (não recomendado)
#
# Variáveis (opcionais):
#   COMPOSE_DIR  pasta do projeto (padrão: pasta acima de scripts/)
#   ENV_FILE     arquivo de ambiente (padrão: .env.aws)
# =============================================================================
set -euo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
ENV_FILE="${ENV_FILE:-.env.aws}"
SO_SQL=0
BACKUP=1
for arg in "$@"; do
  case "$arg" in
    --so-sql) SO_SQL=1 ;;
    --sem-backup) BACKUP=0 ;;
    *) echo "argumento desconhecido: $arg" >&2; exit 2 ;;
  esac
done

cd "$COMPOSE_DIR"
[ -f docker-compose.aws.yml ] || { echo "docker-compose.aws.yml não encontrado em $COMPOSE_DIR" >&2; exit 1; }
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE não encontrado em $COMPOSE_DIR" >&2; exit 1; }

C=(docker compose -f docker-compose.aws.yml --env-file "$ENV_FILE")
psql_db() { "${C[@]}" exec -T db psql -U postgres -d seshat "$@"; }

SQLS=(migrate-roles-permissoes-escola migrate-turnos-escola migrate-cursos-escola-unico)
for f in "${SQLS[@]}"; do
  [ -f "scripts/$f.sql" ] || { echo "scripts/$f.sql não encontrado (faça git pull origin main)" >&2; exit 1; }
done

echo "== 1/7 conferindo o banco"
psql_db -Atc "select 1" >/dev/null || { echo "banco inacessível: suba com '${C[*]} up -d db'" >&2; exit 1; }
tem_funcao="$(psql_db -Atc "select count(*) from pg_proc where proname = 'escola_id_da_sessao'")"
if [ "$tem_funcao" != "1" ]; then
  echo "função escola_id_da_sessao() ausente: rode antes migrate-multi-tenant.sql e migrate-escola-id-padrao.sql" >&2
  exit 1
fi
echo "   escolas: $(psql_db -Atc "select count(*) from escolas")"

if [ "$BACKUP" = 1 ]; then
  echo "== 2/7 backup"
  COMPOSE_DIR="$COMPOSE_DIR" bash scripts/backup-db.sh
else
  echo "== 2/7 backup PULADO (--sem-backup)"
fi

n=3
for f in "${SQLS[@]}"; do
  echo "== $n/7 $f.sql"
  psql_db -v ON_ERROR_STOP=1 -q < "scripts/$f.sql" || { echo "FALHOU: $f.sql (a transação foi desfeita; nada foi alterado por ele)" >&2; exit 1; }
  n=$((n + 1))
done

echo "== conferência"
psql_db -Atc "select 'roles_permissoes_escola: ' || count(*) from information_schema.tables where table_name = 'roles_permissoes_escola'"
psql_db -Atc "select 'turnos sem escola: ' || count(*) from turnos where escola_id is null"
psql_db -Atc "select 'cursos sem escola: ' || count(*) from cursos where escola_id is null"

if [ "$SO_SQL" = 1 ]; then
  echo "SQL aplicado (--so-sql). Falta: build, push-force e up -d (passos 6 e 7)."
  exit 0
fi

echo "== 6/7 build do api-server e schema Drizzle (push-force)"
"${C[@]}" build api-server
"${C[@]}" run --rm --no-deps -T api-server pnpm --filter @workspace/db run push-force

echo "== 7/7 subindo a aplicação"
"${C[@]}" up -d --build
"${C[@]}" ps
for _ in $(seq 1 30); do
  if curl -fsS http://localhost/api/healthz >/dev/null 2>&1; then echo "healthz ok"; exit 0; fi
  sleep 2
done
echo "healthz não respondeu em 60 s: veja '${C[*]} logs --tail=60 api-server'" >&2
exit 1
