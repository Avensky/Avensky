#!/usr/bin/env bash
# Keep the two metadata files first and stream the exact archive through the
# same receiver used on the host. A failure anywhere blocks the upload.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
compressor=(gzip -1)
if command -v pigz >/dev/null; then compressor=(pigz -1 -p 3); fi
tar --create -C snapshot bundle.json asset-release.json web |
  "${compressor[@]}" | tee staging.tar.gz | PYTHONPATH="$scripts" python3 -c '
from pathlib import Path
import sys
import tempfile
from publish import unpack
with tempfile.TemporaryDirectory() as directory:
    unpack(sys.stdin.buffer, Path(directory), staging=True)
    # tarfile can stop at the end marker before tee writes the last padding.
    while sys.stdin.buffer.read(65536):
        pass
'
