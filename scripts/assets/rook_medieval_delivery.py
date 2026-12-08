"""Deliver the 55 Rook medieval pieces and their hood hairstyle to private staging."""
import argparse
import base64
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from staging_upload import AssetError, read_manifest
from wardrobe_delivery import BUCKET, REGION, REPO, issue, keys, make_recipient, publish_auto, send, visit_pack
from wardrobe_pack import CATALOG

PREFIX = "/models/characters/male/wardrobe/alpha/rook-medieval/"
MANIFEST = "rook-medieval-exports.json"
WORKFLOW = "rook-medieval-upload.yml"
ARTIFACT = "rook-medieval-ticket"


def medieval_rows(catalog=CATALOG):
    items = [row for row in json.loads((catalog / "rook-layer-pieces.json").read_text())
             if row["source"] == "medieval"]
    if len(items) != 55:
        raise AssetError("Expected the 55 fitted Edition 03 garments")
    support = json.loads((catalog / "rook-layer-support.json").read_text())
    items.append({**support, "id": "rook-support:tucked-hair", "meshPiece": "tucked-hair", "label": "Tucked hood hairstyle"})
    approved = read_manifest(catalog / MANIFEST)
    rows = []
    for item in items:
        slug = item["meshPiece"]
        url = PREFIX + slug + ".glb"
        if (not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or item["url"] != url
                or approved.pop(url, None) != (item["sha256"], item["size"])):
            raise AssetError("Duplicate or unreviewed Rook layer path, size or digest")
        rows.append({**item, "browsePath": f"outfits/rook-medieval/{slug}--{item['sha256'][:12]}.glb"})
    if approved or len({row["sha256"] for row in rows}) != 56:
        raise AssetError("Unexpected extra entry or duplicate Rook layer digest")
    return rows


def verified_receipt(rows, source):
    return {"result": "verified", "source": source, "time": datetime.now(timezone.utc).isoformat(),
            "assets": len(rows), "objects": sum(len(keys(row)) for row in rows),
            "assetBytes": sum(row["size"] for row in rows),
            "catalogSha256": hashlib.sha256((CATALOG / MANIFEST).read_bytes()).hexdigest(),
            "files": [{"url": row["url"], "sha256": row["sha256"], "size": row["size"], "keys": keys(row)} for row in rows]}


def verify_remote(client, rows):
    for row in rows:
        for key in keys(row):
            response = client.get_object(Bucket=BUCKET, Key=key)
            with closing(response["Body"]) as body:
                digest = hashlib.sha256()
                count = 0
                while chunk := body.read(1024 * 1024):
                    digest.update(chunk)
                    count += len(chunk)
                if count != row["size"] or response.get("ContentLength") != count or digest.hexdigest() != row["sha256"]:
                    raise AssetError("Remote size or SHA-256 mismatch for " + key)
        print("Verified " + row["meshPiece"], flush=True)
    return verified_receipt(rows, "GitHub staging read-only verification")


def receiver_kit(edition, output, rows):
    # The authoring ZIP may include FBXs, viewer data and whole dressed actors.
    # Admit only the selected 56 GLBs and distribute each exactly once.
    scripts = Path(__file__).resolve().parent
    files = ["rook_medieval_delivery.py", "wardrobe_delivery.py", "wardrobe_pack.py", "staging_upload.py"]
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as td:
        work = Path(td)
        payload = work / "payload.zip"
        with ZipFile(edition) as src, ZipFile(payload, "w", compression=ZIP_DEFLATED, compresslevel=1) as dst:
            if len(src.namelist()) != len(set(src.namelist())):
                raise AssetError("Duplicate input ZIP entries")
            for row in rows:
                name = "Rig/Rook-Tucked-Hair.glb" if row["meshPiece"] == "tucked-hair" else "Pieces/" + row["meshPiece"] + ".glb"
                if src.getinfo(name).file_size != row["size"]:
                    raise AssetError("Unexpected source length for " + name)
                dst.writestr("objects/" + row["sha256"], src.read(name))
        visit_pack(payload, rows, None)
        kit = work / "delivery.zip"
        with ZipFile(kit, "w", compression=ZIP_DEFLATED) as out:
            out.write(payload, "payload.zip", compress_type=ZIP_STORED)
            for name in files:
                out.write(scripts / name, "scripts/assets/" + name)
            for name in (MANIFEST, "rook-layer-pieces.json", "rook-layer-support.json"):
                out.write(CATALOG / name, "packages/wardrobe-catalog/" + name)
            out.write(scripts / "rook-medieval-operator.md", "README.md")
            out.writestr("Publish-Rook.cmd", "@echo off\r\ncd /d \"%~dp0\"\r\nwhere py >nul 2>&1\r\nif errorlevel 1 (python scripts/assets/rook_medieval_delivery.py publish payload.zip) else (py -3 scripts/assets/rook_medieval_delivery.py publish payload.zip)\r\nif errorlevel 1 (echo Delivery incomplete. & pause & exit /b 1)\r\npause\r\n")
        kit.replace(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for name in ("check", "publish", "send"):
        cmd = sub.add_parser(name)
        cmd.add_argument("pack", type=Path)
        if name == "send":
            cmd.add_argument("key", type=Path)
            cmd.add_argument("ticket", type=Path)
        if name != "check":
            cmd.add_argument("--receipt", type=Path, default=Path("rook-medieval-receipt.json"))
    make = sub.add_parser("kit")
    make.add_argument("edition", type=Path)
    make.add_argument("output", type=Path)
    recipient = sub.add_parser("recipient")
    recipient.add_argument("directory", type=Path)
    authorize = sub.add_parser("issue")
    authorize.add_argument("certificate", type=Path)
    authorize.add_argument("ticket", type=Path)
    audit = sub.add_parser("verify-remote")
    audit.add_argument("receipt", type=Path)
    args = parser.parse_args()
    rows = medieval_rows()
    if os.name == "nt" and not shutil.which("openssl"):
        # Git for Windows supplies OpenSSL even when only git.exe is on PATH.
        git = shutil.which("git")
        if git:
            binary = Path(git).resolve().parent.parent / "usr/bin/openssl.exe"
            if binary.is_file():
                os.environ["PATH"] = str(binary.parent) + os.pathsep + os.environ["PATH"]
    if args.action == "kit":
        receiver_kit(args.edition, args.output, rows)
    elif args.action == "check":
        visit_pack(args.pack, rows, None)
        print("Verified 56 local GLBs and their release digests.")
    elif args.action == "recipient":
        _, cert = make_recipient(args.directory)
        print(base64.b64encode(cert.read_bytes()).decode("ascii"))
    elif args.action in ("issue", "verify-remote"):
        import boto3
        from botocore.config import Config
        client = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                              config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        if args.action == "issue":
            issue(client, rows, args.certificate, args.ticket)
        else:
            receipt = verify_remote(client, rows)
            receipt["commit"] = os.environ.get("GITHUB_SHA")
            args.receipt.write_text(json.dumps(receipt, indent=2) + "\n")
    else:
        if args.action == "publish":
            run_id = publish_auto(args.pack, rows, workflow=WORKFLOW, title="Rook medieval ticket ", artifact=ARTIFACT)
            source = f"https://github.com/{REPO}/actions/runs/{run_id}"
        else:
            send(args.pack, args.key, args.ticket, rows)
            source = "Operator with a staging ticket"
        args.receipt.write_text(json.dumps(verified_receipt(rows, source), indent=2) + "\n")
        print(f"All 112 readbacks verified. Receipt written to {args.receipt}.")


if __name__ == "__main__":
    try:
        main()
    except AssetError as error:
        sys.exit(str(error))
    except (OSError, subprocess.SubprocessError) as error:
        sys.exit(f"Rook private delivery failed ({type(error).__name__}). Check connection, GitHub CLI and OpenSSL.")
