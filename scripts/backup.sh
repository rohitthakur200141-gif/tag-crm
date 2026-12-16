#!/bin/sh
# Daily database backup. Run from cron or your host's scheduled jobs, e.g. every night at 2 AM:
#   0 2 * * * DATABASE_URL=... BACKUP_DIR=/backups /app/scripts/backup.sh
# Keeps the last 14 days. Copy BACKUP_DIR to another place too (S3, Google Drive): a backup on
# the same server as the database doesn't survive losing that server.
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/tag-crm-$(date +%Y-%m-%d-%H%M).sql.gz"
pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip > "$FILE"
echo "Saved $FILE ($(du -h "$FILE" | cut -f1))"
find "$BACKUP_DIR" -name 'tag-crm-*.sql.gz' -type f -mtime +"$KEEP_DAYS" -delete
# Restore: gunzip -c FILE | psql "$DATABASE_URL"
