#!/usr/bin/env bash
# =============================================================================
# scripts/backup-db.sh — backup diário do banco de produção (EC2)
#
# Faz pg_dump do container db, comprime, valida o arquivo e apaga os antigos.
# Pensado para rodar no cron do usuário que opera o docker (ssm-user).
#
# Variáveis (opcionais):
#   COMPOSE_DIR       pasta do projeto            (padrão: ~/seshat)
#   BACKUP_DIR        onde guardar os backups     (padrão: ~/backups)
#   BACKUP_KEEP_DAYS  dias de retenção            (padrão: 7)
#
# Restaurar (banco vazio, com as extensões já criadas):
#   gunzip -c ~/backups/seshat-AAAAMMDD-HHMM.sql.gz | \
#     docker compose -f docker-compose.aws.yml --env-file .env.aws exec -T db psql -U postgres -d seshat
# =============================================================================
set -euo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-$HOME/seshat}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"

umask 077
mkdir -p "$BACKUP_DIR"
cd "$COMPOSE_DIR"

stamp="$(date +%Y%m%d-%H%M)"
destino="$BACKUP_DIR/seshat-$stamp.sql.gz"
tmp="$destino.tmp"
trap 'rm -f "$tmp"' EXIT

docker compose -f docker-compose.aws.yml --env-file .env.aws exec -T db \
  pg_dump -U postgres -d seshat | gzip > "$tmp"

gzip -t "$tmp"
if [ "$(stat -c %s "$tmp")" -lt 2000 ]; then
  echo "backup suspeito (muito pequeno): $tmp" >&2
  exit 1
fi

mv "$tmp" "$destino"
find "$BACKUP_DIR" -name 'seshat-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $destino ($(du -h "$destino" | cut -f1))"
