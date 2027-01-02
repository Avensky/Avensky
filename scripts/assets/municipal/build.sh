#!/usr/bin/env bash
# Build a pair of reviewed CC0 trucks outside the live catalog. No storage access.
set -euo pipefail
work="${RUNNER_TEMP:?}/municipal"
mkdir -m 700 "$work" "$work/exports"
export SHARP_IGNORE_GLOBAL_LIBVIPS=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
npm --prefix frontend ci --ignore-scripts --no-audit --no-fund
python3.12 -I -m venv "$work/python"
"$work/python/bin/python" -I -m pip install --disable-pip-version-check --only-binary=:all: numpy==2.3.5 scipy==1.17.0

# The Mint download link redirects to their public CDN. Both inputs must
# pass a byte-for-byte check before either model enters its converter.
fetch() {
  curl --proto '=https' --proto-redir '=https' --location --max-redirs 2 --fail --silent --show-error \
    --connect-timeout 12 --max-time 90 --retry 2 --max-filesize 4000000 --output "$work/$1" "$2"
  printf '%s  %s\n' "$3" "$work/$1" | sha256sum --check -
}
fetch tevy.glb https://tevy.dev/models/fire-engine/v1/lod0.glb \
  66c0785638ed167d8eeb398b915b68a9a8f4103acd86ec9523f3cf3e69dbb4fe
fetch mint.glb https://mint.gg/free-3d-models/download/street-sweeper-truck.glb \
  3723f0cd491ebc07ededb39b47d3f4b64721452d53a933cf9280342d12752304
node frontend/scripts/municipal/prepare-fire-engine.mjs "$work/tevy.glb" "$work/exports/fire-engine.glb"
"$work/python/bin/python" -I scripts/assets/municipal/prepare_sweeper.py "$work/mint.glb" "$work/exports/street-sweeper.glb"
python3 -I scripts/assets/staging_upload.py --manifest scripts/assets/municipal/pending.json --source "$work/exports"
