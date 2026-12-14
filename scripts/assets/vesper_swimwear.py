"""Deliver the Vesper collection. For replacement fits, review the changed URLs in
pending-swimwear.json and use --pending to issue and send their immutable files.
Once both copies pass full readback, promote their hashes to swimwear-exports.json
and remove the pending manifest. Existing characters retain their garment IDs.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from staging_upload import AssetError, read_manifest
from wardrobe_delivery import REGION, issue, send
from wardrobe_pack import CATALOG


def swimwear_rows(catalog=CATALOG / "swimwear-exports.json", revisions=None):
    expected = {f"vesper-swim-{style:02}-{part}" for style in range(1, 16)
                for part in (("dress", "bottom") if style == 2 else ("top", "bottom"))}
    expected.update(("vesper-swim-01-belt", "vesper-swim-03-skirt"))
    approved = read_manifest(catalog)
    replacements = read_manifest(revisions) if revisions is not None else {}
    if replacements.keys() - approved.keys():
        raise AssetError("Replacement manifest contains an unregistered swimwear path")
    rows = []
    for item in json.loads(catalog.read_text()):
        ident = item["id"]
        url = item["url"]
        if ident not in expected or url != f"/models/characters/female/wardrobe/swimwear/{ident}.glb":
            raise AssetError("Unexpected or duplicated Vesper garment")
        expected.remove(ident)
        if revisions is not None and url not in replacements:
            continue
        sha, size = replacements.get(url, approved[url])
        slug = re.sub(r"[^a-z0-9]+", "-", item["label"].lower()).strip("-")
        if not slug:
            raise AssetError("Empty garment label")
        rows.append({"id": ident, "label": item["label"], "url": url, "sha256": sha, "size": size,
                     "browsePath": f"swimwear/{slug}--{sha[:12]}.glb"})
    if expected:
        raise AssetError("Incomplete Vesper release")
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    authorize = commands.add_parser("issue")
    authorize.add_argument("certificate", type=Path)
    authorize.add_argument("ticket", type=Path)
    deliver = commands.add_parser("send")
    deliver.add_argument("pack", type=Path)
    deliver.add_argument("key", type=Path)
    deliver.add_argument("ticket", type=Path)
    for command in (authorize, deliver):
        command.add_argument("--pending", action="store_true",
                             help="Use only the reviewed replacements awaiting private readback")
    args = parser.parse_args()
    pending = CATALOG / "pending-swimwear.json" if args.pending else None
    rows = swimwear_rows(revisions=pending)
    if args.command == "send":
        send(args.pack, args.key, args.ticket, rows)
    else:
        import boto3
        from botocore.config import Config
        client = boto3.client("s3", region_name=REGION,
                              endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                              config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        issue(client, rows, args.certificate, args.ticket)


if __name__ == "__main__":
    try:
        main()
    except AssetError as error:
        sys.exit(str(error))
    except (OSError, subprocess.SubprocessError) as error:
        sys.exit(f"Vesper delivery failed ({type(error).__name__})")
