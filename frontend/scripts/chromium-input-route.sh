#!/usr/bin/env bash
# Preserve Playwright's enabled features and use Chromium's alternate synthetic gesture path.
set -euo pipefail
: "${AUDIT_CHROMIUM_REAL:?Supply the pinned Chromium executable}"
args=()
found=false
for arg in "$@"; do
  if [[ "$arg" == --enable-features=* ]]; then
    arg="$arg,SyntheticPointerActions"
    found=true
  fi
  args+=("$arg")
done
if [[ "$found" == false ]]; then args+=(--enable-features=SyntheticPointerActions); fi
exec "$AUDIT_CHROMIUM_REAL" "${args[@]}"
