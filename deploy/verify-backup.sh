#!/bin/sh
set -eu
backup="${1:?Supply the absolute backup directory}"
case "$backup" in /opt/mengai-persistence/backups/*) ;; *) echo 'Unexpected backup path' >&2; exit 1;; esac
test -f "$backup/mengai.dump"
restore_db="mengai_restore_test_$(date -u +%Y%m%d%H%M%S)"
cleanup() { docker exec postgresql-dd7m-postgresql-1 sh -c 'exec dropdb --username="$POSTGRES_USER" --if-exists "$1"' sh "$restore_db"; }
trap cleanup EXIT
docker exec postgresql-dd7m-postgresql-1 sh -c 'exec createdb --username="$POSTGRES_USER" "$1"' sh "$restore_db"
docker exec -i postgresql-dd7m-postgresql-1 sh -c 'exec pg_restore --username="$POSTGRES_USER" --dbname="$1" --no-owner --no-acl --exit-on-error' sh "$restore_db" < "$backup/mengai.dump"
docker exec postgresql-dd7m-postgresql-1 sh -c 'exec psql --username="$POSTGRES_USER" --dbname="$1" --tuples-only --command="SELECT (SELECT count(*) FROM game_rooms) AS rooms, (SELECT count(*) FROM game_players) AS players, (SELECT count(*) FROM catch_history) AS catches, (SELECT count(*) FROM player_inventory) AS inventory"' sh "$restore_db"
tar -tzf "$backup/media.tgz" >/dev/null
echo 'Database restored in disposable database; media archive verified.'
