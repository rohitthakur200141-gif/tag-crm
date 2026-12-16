#!/bin/sh
# Restore check: proves a backup really works by loading it into a spare, EMPTY database and counting rows.
# Run once before launch and then once a month:
#   RESTORE_URL=postgres://...spare-db... scripts/restore-check.sh backups/tag-crm-2026-12-14-0200.sql.gz
# RESTORE_URL must be a separate throwaway database, never the live one: everything in it is replaced.
set -eu
FILE="${1:?Give the backup file, e.g. backups/tag-crm-DATE.sql.gz}"
: "${RESTORE_URL:?Set RESTORE_URL to a spare, empty database}"
if [ -n "${DATABASE_URL:-}" ] && [ "$RESTORE_URL" = "$DATABASE_URL" ]; then echo "RESTORE_URL is the live database. Stopping."; exit 1; fi
echo "Restoring $FILE into the spare database..."
psql "$RESTORE_URL" -q -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' >/dev/null
gunzip -c "$FILE" | psql "$RESTORE_URL" -q -v ON_ERROR_STOP=1 >/dev/null
echo "Restored. Rows in the main tables:"
psql "$RESTORE_URL" -At -F ' ' -c "SELECT 'companies', count(*) FROM companies UNION ALL SELECT 'users', count(*) FROM users
  UNION ALL SELECT 'leads', count(*) FROM leads UNION ALL SELECT 'calls', count(*) FROM call_logs UNION ALL SELECT 'deals', count(*) FROM deals
  UNION ALL SELECT 'payments', count(*) FROM payments_in UNION ALL SELECT 'activity log', count(*) FROM audit_log"
echo "Newest activity in the backup:"
psql "$RESTORE_URL" -At -c "SELECT max(created_at) FROM audit_log"
echo "If these numbers look right (close to the live site's on the backup date), the backup works."
