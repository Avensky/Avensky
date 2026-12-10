#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/download-staging.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
unset GH_TOKEN  # Exercise the single-transfer fallback without any network calls.
export ARCHIVE_ID=123 GITHUB_REPOSITORY=example/repo
gh() {
  [[ "$*" == "api repos/example/repo/actions/artifacts/123/zip" ]] || exit 2
  cat artifact.zip
}
export -f gh
printf 'expected data' > staging.tar.gz
zip -0q artifact.zip staging.tar.gz
mv staging.tar.gz expected
export ARCHIVE_DIGEST=$(sha256sum artifact.zip | cut -d' ' -f1)
bash "$script"
cmp expected staging.tar.gz
rm staging.tar.gz
reject() {
  if bash "$script" 2>/dev/null; then echo "Invalid download accepted" >&2; exit 1; fi
  test ! -e staging.tar.gz
}
ARCHIVE_ID=../bad reject
ARCHIVE_DIGEST=invalid reject
ARCHIVE_DIGEST=$(printf %064d 0) reject
zip -0q artifact.zip expected
ARCHIVE_DIGEST=$(sha256sum artifact.zip | cut -d' ' -f1)
reject
echo "Staging digest, artifact ID and archive member checks passed"
