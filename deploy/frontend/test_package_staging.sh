#!/usr/bin/env bash
# Exercise the installed receiver format, including the end of the stream.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
cd "$root"
mkdir -p snapshot/web/{audio/radio,assets} extracted
printf '{}\n' >snapshot/bundle.json
printf '{}\n' >snapshot/asset-release.json
printf '<html>staging</html>' >snapshot/web/index.html
printf 'hidden\n' >snapshot/web/.entry
head -c 262144 /dev/zero >'snapshot/web/assets/a file.js'
head -c 2097152 /dev/urandom >snapshot/web/audio/radio/song.mp3
bash "$scripts/package-staging.sh"
gzip -t staging.tar.gz
tar -tzf staging.tar.gz >entries
test "$(head -2 entries)" = $'bundle.json\nasset-release.json'
tar -xzf staging.tar.gz -C extracted
diff -r snapshot extracted
touch snapshot/web/forbidden.glb
if bash "$scripts/package-staging.sh" 2>failure.log; then
  echo "Unexpectedly accepted a GLB" >&2
  exit 1
fi
grep -q 'Unexpected model payload' failure.log
