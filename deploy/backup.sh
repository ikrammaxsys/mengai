#!/bin/sh
set -eu
cd /opt/mengai-persistence
backup="/opt/mengai-persistence/backups/$(date -u +%Y%m%dT%H%M%SZ)"
umask 077
mkdir -p "$backup"
resume() { docker compose -f deploy/persistence.compose.yml start api >/dev/null; }
trap resume EXIT
docker compose -f deploy/persistence.compose.yml stop api >/dev/null
docker exec postgresql-dd7m-postgresql-1 sh -c 'exec pg_dump --username="$POSTGRES_USER" --dbname=mengai --format=custom' > "$backup/mengai.dump"
tar -czf "$backup/media.tgz" -C /opt/mengai-persistence media
docker exec -i postgresql-dd7m-postgresql-1 pg_restore --list < "$backup/mengai.dump" >/dev/null
tar -tzf "$backup/media.tgz" >/dev/null
printf 'Backup created: %s\n' "$backup"
