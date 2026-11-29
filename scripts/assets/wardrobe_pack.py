"""Build the private staging ZIP for the web picker, S3 console and server uploader."""

import argparse
import json
import os
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from staging_upload import AssetError, locate_asset, read_manifest, verify_file

CATALOG = Path(__file__).resolve().parents[2] / "packages/wardrobe-catalog"


def build(source, output):
    rows = []
    for filename in ("fitted-hair.json", "pack7-top-exports.json"):
        path = CATALOG / filename
        entries = read_manifest(path)
        for row in json.loads(path.read_text()):
            if filename == "fitted-hair.json" and not row.get("previewFromFile"):
                continue
            sha, size = entries[row["url"]]
            model = locate_asset(source, row["url"], sha)
            if model is None:
                raise AssetError("Missing private export for " + row["label"])
            verify_file(model, row["url"], (sha, size))
            rows.append((model, {key: row[key] for key in ("id", "label", "url", "sha256", "size")}))
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        package = Path(temp) / "staging.zip"
        with ZipFile(package, "w", compression=ZIP_DEFLATED) as archive:
            for model, row in rows:
                archive.write(model, "objects/" + row["sha256"])
            archive.writestr("catalog.json", json.dumps([row for _, row in rows], indent=2))
            archive.write(Path(__file__).with_name("staging_upload.py"), "staging_upload.py")
            archive.writestr("Readme.txt", """Avensky staging wardrobe pack

On staging.avensky.com, open Wardrobe > Body > Hairstyle, choose a pending cut and press Load wardrobe pack. The same control is in Wardrobe > Middle > Tops. Select this ZIP directly. Each fitted model is checked and saved for this device.

To publish for everyone from a phone, extract the ZIP and sign into the AWS console. In the private caring-vegan bucket in us-west-2, upload the files INSIDE objects to staging/objects/. Their names are the expected SHA-256 keys. Keep objects private and skip existing keys.

From the connected server, extract the ZIP and run:
python3 staging_upload.py --source . --manifest catalog.json --server-identity --upload --verify-remote

The same command with --verify-remote alone checks remote sizes and digests without uploading. Check the same-origin model request after signing in to staging. Keep this pack within the authorized Avensky team.
""")
        os.replace(package, output)
    return len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    print(f"Packed {build(args.source, args.output)} verified models in {args.output}")
