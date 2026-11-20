#!/usr/bin/env bash
set -euo pipefail

# Respaldo comprimido de PostgreSQL en Docker Compose con retencion automatica.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BACKUP_DIR="$ROOT_DIR/infra/backups"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

read_env_var() {
  local key="$1"
  [ -f "$ROOT_DIR/.env" ] || return 0
  awk -F= -v k="$key" '
    $1 == k { val = substr($0, index($0, "=") + 1) }
    END {
      gsub(/\r/, "", val)
      gsub(/^["'\'']|["'\'']$/, "", val)
      print val
    }
  ' "$ROOT_DIR/.env"
}

POSTGRES_USER="${POSTGRES_USER:-$(read_env_var POSTGRES_USER)}"
POSTGRES_DB="${POSTGRES_DB:-$(read_env_var POSTGRES_DB)}"
POSTGRES_USER="${POSTGRES_USER:-pisa}"
POSTGRES_DB="${POSTGRES_DB:-pisa_print}"

mkdir -p "$BACKUP_DIR"
umask 077

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/${POSTGRES_DB}_${TIMESTAMP}.sql.gz"
trap 'rm -f "$OUT_FILE"' ERR

cd "$ROOT_DIR"
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists | gzip -c > "$OUT_FILE"

if [ ! -s "$OUT_FILE" ]; then
  rm -f "$OUT_FILE"
  echo "Error: el respaldo generado esta vacio." >&2
  exit 1
fi

trap - ERR
find "$BACKUP_DIR" -maxdepth 1 -type f -name "${POSTGRES_DB}_*.sql.gz" -mtime "+$RETENTION_DAYS" -delete
echo "Respaldo guardado: $OUT_FILE (retencion: ${RETENTION_DAYS} dias)"
