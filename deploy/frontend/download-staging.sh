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
# Stream large blocks from the single member without extracting arbitrary paths.
python3 - "$zip" <<'PYTHON'
import shutil
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as archive:
    if archive.namelist() != ["staging.tar.gz"] or not archive.infolist()[0].file_size:
        sys.exit("Unexpected staging archive contents")
    with archive.open("staging.tar.gz") as source, open("staging.tar.gz", "xb") as output:
        shutil.copyfileobj(source, output, 1024 * 1024)
PYTHON
