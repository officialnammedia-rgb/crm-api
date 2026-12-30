#!/usr/bin/env bash
set -euo pipefail

# Automated daily PostgreSQL backup for Next 19 ISP CRM
# Install cron (runs daily at 03:00 UTC):
#   crontab -e
#   0 3 * * * /home/$USER/crm-api/backend/backup.sh >> /home/$USER/crm-backups/backup.log 2>&1
#
# Restore example:
#   gunzip -c ~/crm-backups/isp_crm_YYYY-MM-DD_HHMMSS.sql.gz | docker compose exec -T postgres psql -U crm_admin -d isp_crm

cd "$(dirname "$0")"

if [ ! -f ".env" ]; then
  echo "ERROR: .env not found in $(pwd)"
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-$HOME/crm-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
POSTGRES_DB="$(grep -E '^POSTGRES_DB=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
POSTGRES_USER="$(grep -E '^POSTGRES_USER=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
POSTGRES_DB="${POSTGRES_DB:-isp_crm}"
POSTGRES_USER="${POSTGRES_USER:-crm_admin}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${STAMP}.sql.gz"
TMP_FILE="$(mktemp "${BACKUP_DIR}/.${POSTGRES_DB}_${STAMP}.XXXXXX")"
chmod 600 "$TMP_FILE"
trap 'rm -f "$TMP_FILE"' EXIT

echo "[$(date -u +%FT%TZ)] Starting backup -> ${OUT_FILE}"
umask 077
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --clean --if-exists | gzip -9 > "$TMP_FILE"
if [ ! -s "$TMP_FILE" ]; then
  echo "ERROR: Backup output is empty!"
  exit 1
fi
mv -f "$TMP_FILE" "$OUT_FILE"
chmod 600 "$OUT_FILE"
trap - EXIT

SIZE="$(du -h "$OUT_FILE" | cut -f1)"
echo "[$(date -u +%FT%TZ)] Backup complete (${SIZE})"

# Optional off-VM upload to Google Cloud Storage (uncomment & set GCS_BACKUP_BUCKET)
# if [ -n "${GCS_BACKUP_BUCKET:-}" ] && command -v gsutil >/dev/null 2>&1; then
#   gsutil -q cp "$OUT_FILE" "gs://${GCS_BACKUP_BUCKET}/"
#   echo "[$(date -u +%FT%TZ)] Uploaded to gs://${GCS_BACKUP_BUCKET}/"
# fi

# Prune old local backups
find "$BACKUP_DIR" -name "${POSTGRES_DB}_*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -u +%FT%TZ)] Retention cleanup done (kept last ${RETENTION_DAYS} days)"
