#!/usr/bin/env sh
# Restore a plain-SQL dump into the VPS Postgres container, then bring the app up (Alembic runs on API start).
# Usage (repo root on the VPS):  sh infrastructure/deployment/restore-db.sh backups/lexscribe.sql
set -eu
DUMP="${1:-backups/lexscribe.sql}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
set -a; . ./.env.production; set +a

$COMPOSE up -d db
echo "Waiting for Postgres..."
until $COMPOSE exec -T db pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; do sleep 2; done

# Stop app containers so nothing writes during the restore.
$COMPOSE stop api worker 2>/dev/null || true
$COMPOSE exec -T db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" < "$DUMP"
echo "Restored $DUMP"

$COMPOSE up -d
$COMPOSE exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select version_num from alembic_version;"
