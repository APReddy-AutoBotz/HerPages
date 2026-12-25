#!/usr/bin/env bash
# Saves the HerPages records. The file holds personal data: keep it encrypted, limit who can
# read it, and delete it on schedule. It never holds private Pages, which stay on the phone.
# Usage: SOURCE_URL=postgres://... supabase/backup.sh herpages.dump
set -euo pipefail
umask 077
: "${SOURCE_URL:?Set SOURCE_URL to the running database}"
file="${1:?Name the file to write}"
pg_dump --format=custom --schema=hp --no-owner --file="$file.part" "$SOURCE_URL"
mv "$file.part" "$file"
echo "Saved $file."
