#!/usr/bin/env bash
# The build uploads one uncompressed ZIP member. Fetch that immutable artifact
# by ID and require the upload action's SHA-256 before opening it.
set -euo pipefail
[[ "$ARCHIVE_ID" =~ ^[1-9][0-9]*$ && "$ARCHIVE_DIGEST" =~ ^[0-9a-f]{64}$ ]] || {
  echo "Invalid staging artifact ID or digest" >&2
  exit 1
}
zip=$(mktemp)
trap 'rm -f "$zip"' EXIT
if ! python3 "$(dirname "$0")/download_staging.py" "$zip"; then
  gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$ARCHIVE_ID/zip" > "$zip" 2>/dev/null
fi
printf '%s  %s\n' "$ARCHIVE_DIGEST" "$zip" | sha256sum --check --status
[[ "$(unzip -Z1 "$zip")" == staging.tar.gz ]]
unzip -p "$zip" staging.tar.gz > staging.tar.gz
test -s staging.tar.gz
