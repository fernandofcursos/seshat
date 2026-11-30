#!/usr/bin/env bash
# =============================================================================
# scripts/testar-backup.sh — teste rápido do backup diário (EC2)
#
# Uso:
#   ./scripts/testar-backup.sh restauracao   # restaura o último backup num banco temporário e confere
#   ./scripts/testar-backup.sh cron          # agenda uma execução para daqui a ~2 min e confere o resultado
#   ./scripts/testar-backup.sh               # os dois, nessa ordem
#
# restauracao: cria o banco seshat_restore_test, restaura o backup mais recente, compara a contagem de
#   tabelas com a do banco real e apaga o banco temporário. O banco real não é tocado.
# cron: acrescenta uma linha temporária ao crontab (marcada com "seshat-teste-backup"), espera o cron
#   executar scripts/backup-db.sh e remove a linha, mesmo em caso de erro. A linha diária real é preservada.
#
# Variáveis (opcionais): COMPOSE_DIR (~/seshat), BACKUP_DIR (~/backups)
# =============================================================================
set -euo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-$HOME/seshat}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
MARCA="seshat-teste-backup"
modo="${1:-tudo}"

cd "$COMPOSE_DIR"
compose() { docker compose -f docker-compose.aws.yml --env-file .env.aws "$@"; }
psql_db() { compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
ok()  { echo "  OK   $*"; }
erro() { echo "  ERRO $*" >&2; exit 1; }

limpar_banco_temporario() {
  psql_db -d postgres -c "DROP DATABASE IF EXISTS seshat_restore_test" >/dev/null 2>&1 || true
}

testar_restauracao() {
  echo "== Restauração do último backup"
  local ultimo
  ultimo="$(ls -1t "$BACKUP_DIR"/seshat-*.sql.gz 2>/dev/null | head -1 || true)"
  [ -n "$ultimo" ] || erro "nenhum backup em $BACKUP_DIR (rode ./scripts/backup-db.sh antes)"
  echo "  arquivo: $ultimo"
  gzip -t "$ultimo" || erro "arquivo corrompido"
  ok "gzip íntegro"

  trap limpar_banco_temporario EXIT
  psql_db -d postgres -c "DROP DATABASE IF EXISTS seshat_restore_test" -c "CREATE DATABASE seshat_restore_test" >/dev/null
  gunzip -c "$ultimo" | psql_db -d seshat_restore_test >/dev/null || erro "falha ao restaurar"
  ok "restaurado em seshat_restore_test"

  local q="select count(*) from information_schema.tables where table_schema='public'"
  local real copia
  real="$(psql_db -d seshat -Atc "$q")"
  copia="$(psql_db -d seshat_restore_test -Atc "$q")"
  [ "$real" = "$copia" ] || erro "tabelas diferentes: real=$real restaurado=$copia"
  ok "tabelas: real=$real restaurado=$copia"

  local u_real u_copia
  u_real="$(psql_db -d seshat -Atc "select count(*) from usuarios")"
  u_copia="$(psql_db -d seshat_restore_test -Atc "select count(*) from usuarios")"
  [ "$u_real" = "$u_copia" ] || echo "  AVISO usuários: real=$u_real restaurado=$u_copia (houve cadastros depois do backup?)"
  ok "usuários: real=$u_real restaurado=$u_copia"
  limpar_banco_temporario
  trap - EXIT
  echo "  banco temporário removido"
}

# Lê o crontab inteiro ANTES de regravar (nunca no mesmo pipeline), para não perder as linhas reais.
remover_linha_temporaria() {
  local restante
  restante="$(crontab -l 2>/dev/null | grep -v "$MARCA" || true)"
  printf '%s\n' "$restante" | crontab - || true
}

testar_cron() {
  echo "== Execução pelo cron"
  command -v crontab >/dev/null || erro "crontab não instalado (sudo dnf install -y cronie)"
  systemctl is-active --quiet crond || erro "crond inativo (sudo systemctl enable --now crond)"
  ok "crond ativo"

  mkdir -p "$BACKUP_DIR"
  local log="$BACKUP_DIR/teste-cron.log" inicio
  : > "$log"
  inicio="$(date +%s)"

  local atual
  atual="$(crontab -l 2>/dev/null || true)"
  trap remover_linha_temporaria EXIT

  local minuto hora
  minuto="$(date -d '+2 minutes' +%-M)"
  hora="$(date -d '+2 minutes' +%-H)"
  { printf "%s\n" "$atual" | grep -v "$MARCA" || true; echo "$minuto $hora * * * $COMPOSE_DIR/scripts/backup-db.sh >> $log 2>&1 # $MARCA"; } | crontab -
  ok "agendado para $(printf '%02d:%02d' "$hora" "$minuto") (hora do servidor, UTC)"

  echo "  aguardando até 4 minutos..."
  local i
  for i in $(seq 1 24); do
    if grep -q "backup ok" "$log" 2>/dev/null; then
      local novo
      novo="$(find "$BACKUP_DIR" -name 'seshat-*.sql.gz' -newermt "@$inicio" | head -1)"
      [ -n "$novo" ] || erro "log diz ok, mas não há arquivo novo"
      ok "cron executou: $(cat "$log")"
      remover_linha_temporaria
      trap - EXIT
      echo "  linha temporária removida; a linha diária real foi preservada"
      return 0
    fi
    if [ -s "$log" ]; then echo "  log do cron:"; sed 's/^/    /' "$log"; erro "o backup falhou sob o cron"; fi
    sleep 10
  done
  erro "o cron não executou em 4 minutos (confira: systemctl status crond)"
}

case "$modo" in
  restauracao) testar_restauracao ;;
  cron)        testar_cron ;;
  tudo)        testar_restauracao; testar_cron ;;
  *) echo "uso: $0 [restauracao|cron|tudo]" >&2; exit 2 ;;
esac
echo "Concluído."
