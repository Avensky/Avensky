"""Build the private staging ZIP for the web picker, S3 console and server uploader."""

import argparse
import json
import os
import re
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from staging_upload import AssetError, locate_asset, read_manifest, verify_file

CATALOG = Path(__file__).resolve().parents[2] / "packages/wardrobe-catalog"


def pack_rows(only=None, pending=False, *, include_installed=False):
    """Select verified catalog rows, retaining the usual new-style/top pack default.

    Explicit IDs and reviewed pending revisions can also target an installed cut.
    The ticket issuer includes every current row so those selections can be sent
    without making the default pack depend on all older private exports.
    """
    rows = []
    names = set()
    default_ids = set()
    catalogs = [("fitted-hair.json", "hairstyles", ".glb"), ("pack7-top-exports.json", "tops", ".glb")]
    if only:
        # The trouser trial uses its own recipient. Keep it out of general upload tickets.
        catalogs.append(("trouser-exports.json", "trousers", ".glb"))
        if "local-tennis-dress" in only:
            catalogs.append(("tennis-export.json", "dresses", ".glb"))
        if any(item.startswith("dorian-eye-") for item in only):
            # Eyes use the same verified pack transport, with their own scoped ticket.
            catalogs.append(("eye-textures.json", "eyes", ".webp"))
        if any(item.startswith("dorian-original-") or item in {
            "rook-leather-jacket", "rook-leather-jacket-mobile"
        } for item in only):
            # Native male outfits share the female wardrobe's verified transport.
            catalogs.append(("rook-original-outfits.json", "outfits/rook-originals", ".glb"))
            catalogs.append(("rook-original-outfit-lods.json", "outfits/rook-originals/mobile", ".glb"))
    for filename, folder, extension in catalogs:
        path = CATALOG / filename
        approved = read_manifest(path)
        for item in json.loads(path.read_text()):
            row = {key: item[key] for key in ("id", "label", "url", "sha256", "size")}
            sha, _ = approved[row["url"]]
            slug = re.sub(r"[^a-z0-9]+", "-", row["label"].lower()).strip("-")
            if Path(row["url"]).suffix.lower() != extension:
                raise AssetError("Unexpected asset type for " + row["label"])
            name = f"{folder}/{slug}--{sha[:12]}{extension}"
            if not slug or name in names:
                raise AssetError("Missing or duplicate wardrobe filename for " + row["label"])
            names.add(name)
            rows.append({**row, "browsePath": name})
            if folder == "tops" or item.get("previewFromFile"):
                default_ids.add(row["id"])
    if pending:
        path = CATALOG / "pending-wardrobe.json"
        revisions = read_manifest(path)
        if unknown := revisions.keys() - {row["url"] for row in rows}:
            raise AssetError("Unknown pending wardrobe URL: " + ", ".join(sorted(unknown)))
        pending_rows = []
        for row in rows:
            if row["url"] in revisions:
                sha, size = revisions[row["url"]]
                prefix = row["browsePath"].rsplit("--", 1)[0]
                extension = Path(row["browsePath"]).suffix
                pending_rows.append({**row, "sha256": sha, "size": size, "browsePath": f"{prefix}--{sha[:12]}{extension}"})
        rows = pending_rows
    elif not only and not include_installed:
        rows = [row for row in rows if row["id"] in default_ids]
    if only:
        selected = set(only)
        missing = selected.difference(row["id"] for row in rows)
        if missing:
            raise AssetError("Unknown wardrobe ID: " + ", ".join(sorted(missing)))
        rows = [row for row in rows if row["id"] in selected]
    return rows


def build(source, output, folders_only=False, only=None, pending=False):
    rows = pack_rows(only, pending)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        package = Path(temp) / "staging.zip"
        with ZipFile(package, "w", compression=ZIP_DEFLATED) as archive:
            for row in rows:
                model = locate_asset(source, row["url"], row["sha256"])
                if model is None:
                    raise AssetError("Missing private export for " + row["label"])
                verify_file(model, row["url"], (row["sha256"], row["size"]))
                name = row["browsePath"] if folders_only else "objects/" + row["sha256"]
                archive.write(model, name)
            if not folders_only:
                archive.writestr("catalog.json", json.dumps(rows, indent=2))
                archive.write(Path(__file__).with_name("staging_upload.py"), "staging_upload.py")
                archive.writestr("Readme.txt", """Avensky staging wardrobe pack

For a supported hairstyle or top pack, on staging.avensky.com open Wardrobe > Body > Hairstyle or Wardrobe > Middle > Tops and press Load wardrobe pack. These controls import fitted models for this device. Eye texture packs use the private publisher below and become available when their verified catalog is activated.

To publish for everyone from a phone, extract the ZIP and sign into the Lightsail console. In the private caring-vegan bucket in us-west-2, upload the files INSIDE objects to staging/objects/. Their names are the expected SHA-256 keys. Keep objects private and skip existing keys.

From the connected server, extract the ZIP and run:
python3 staging_upload.py --source . --manifest catalog.json --server-identity --upload --verify-remote

The same command with --verify-remote alone checks remote sizes and digests without uploading. Check the same-origin model request after signing in to staging. Use the direct wardrobe publisher in scripts/assets to publish the runtime and categorized copies together. Keep this pack within the authorized Avensky team.
""")
        os.replace(package, output)
    return len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--folders-only", action="store_true", help="Build a Lightsail folder upload with readable asset names")
    parser.add_argument("--only", action="append", metavar="ID", help="Include this catalog ID (repeat for more); default is the full pack")
    parser.add_argument("--publish", action="store_true", help="Send the verified pack directly to private staging after building it")
    parser.add_argument("--pending", action="store_true", help="Use reviewed replacements awaiting staging readback")
    args = parser.parse_args()
    print(f"Packed {build(args.source, args.output, args.folders_only, args.only, args.pending)} verified assets in {args.output}")
    if args.publish:
        from wardrobe_delivery import publish_auto
        publish_auto(args.output, pack_rows(args.only, args.pending))
