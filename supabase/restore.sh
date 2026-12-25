#!/usr/bin/env bash
# Puts a backup into a new, empty database and then ends again everything people had ended
# since the backup was made. Nobody may be let in before this has finished.
# Usage: TARGET_URL=postgres://... supabase/restore.sh herpages.dump endings.csv
# Connect as the project's owner. backup.sh and export-endings.sh make the two files.
set -euo pipefail
: "${TARGET_URL:?Set TARGET_URL to the new, empty database}"
backup="${1:?Name the file from backup.sh}"
endings="${2:?Name the newest file from export-endings.sh}"
here="$(cd "$(dirname "$0")" && pwd)"
ask() { psql "$TARGET_URL" -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }

if [ ! -s "$endings" ]; then
  echo "The list of endings is missing. Without it, deleted accounts would come back." >&2
  exit 1
fi
held=$(ask -c "select count(*) from pg_namespace where nspname = 'hp'")
if [ "$held" != 0 ]; then
  echo "This database already holds HerPages records. Restore into a new, empty one." >&2
  exit 1
fi

ask -f "$here/roles.sql"
pg_restore --exit-on-error --single-transaction --no-owner --dbname="$TARGET_URL" "$backup"
ask <<SQL
begin;
create temp table endings (kind text, resource_id uuid, other_id uuid, ended_at timestamptz, until timestamptz);
\\copy endings from '$endings' with (format csv, header)
insert into hp.tombstones (kind, resource_id, other_id, ended_at, until)
  select kind, resource_id, other_id, ended_at, until from endings
  on conflict (kind, resource_id, other_id) do update set ended_at = excluded.ended_at, until = excluded.until;
commit;
SQL
# Everyone signs in again, whatever their phone still holds.
ask -c "select hp.sign_everyone_out()" > /dev/null
again=$(ask -c "select hp.reapply_tombstones()")
[ -n "$again" ] || { echo "The endings were not applied. Do not open this database." >&2; exit 1; }

open=$(ask -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'hp' and c.relkind = 'r' and not c.relrowsecurity")
[ "$open" = 0 ] || { echo "$open tables came back without row-level security. Do not open this database." >&2; exit 1; }
echo "Restored. Ended again: $again. Check it with a made-up account before letting anyone in."
