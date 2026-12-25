#!/usr/bin/env bash
# Saves the list of everything people have ended: accounts, agreements, phones, posts, blocks
# and so on. Run it far more often than full backups and keep it somewhere else. It holds
# only record numbers and times.
# Usage: SOURCE_URL=postgres://... supabase/export-endings.sh endings.csv
set -euo pipefail
: "${SOURCE_URL:?Set SOURCE_URL to the running database}"
file="${1:?Name the file to write}"
psql "$SOURCE_URL" -X -q -v ON_ERROR_STOP=1 \
  -c "\\copy (select kind, resource_id, other_id, ended_at, until from hp.tombstones) to stdout with (format csv, header)" > "$file.part"
mv "$file.part" "$file"
echo "Saved $(($(wc -l < "$file") - 1)) endings."
