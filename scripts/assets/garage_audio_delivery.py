"""Authorize and verify the seven reviewed garage audio clips in private staging."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import URLError
from urllib.request import build_opener

from staging_upload import AssetError
from wardrobe_delivery import NoRedirect, REGION, checked_url, issue, keys, open_ticket, transfer

CATALOG = Path(__file__).resolve().parents[2] / "frontend/scripts/staging-garage-departure-audio.json"
CLIPS = ("belt", "door", "engine-idle", "engine-pull", "harbor", "step-left", "step-right")


def audio_rows():
    catalog = json.loads(CATALOG.read_text())
    expected = {f"/models/garage-departure/{clip}.bin" for clip in CLIPS}
    if set(catalog) != expected:
        raise AssetError("The staging catalog must contain exactly the seven garage clips")
    rows = {}
    for clip in CLIPS:
        row = catalog[f"/models/garage-departure/{clip}.bin"]
        if not re.fullmatch(r"[a-f0-9]{64}", row["sha256"]) or type(row["size"]) is not int or row["size"] <= 0:
            raise AssetError(f"Invalid staging catalog entry for {clip}")
        rows[f"{clip}.mp3"] = {**row, "browsePath": f"audio/garage-departure/{clip}.mp3"}
    return rows


def send(source, key_file, ticket, rows, opener=None):
    clips = {}
    for name, row in rows.items():
        data = (source / name).read_bytes()
        if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise AssetError(f"{name} differs from the staging catalog")
        clips[name] = data

    grants = open_ticket(key_file, ticket)
    destinations = {key for row in rows.values() for key in keys(row)}
    if set(grants) != destinations:
        raise AssetError("The upload ticket differs from the garage audio catalog")
    for key in destinations:
        for method in ("put", "get"):
            checked_url(grants[key][method], key)

    opener = opener or build_opener(NoRedirect())
    for name, row in rows.items():
        for key in keys(row):
            transfer(clips[name], row, key, grants[key], opener)
        print(f"Verified {name}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    authorize = commands.add_parser("issue")
    authorize.add_argument("cert", type=Path)
    authorize.add_argument("output", type=Path)
    deliver = commands.add_parser("send")
    deliver.add_argument("source", type=Path)
    deliver.add_argument("key", type=Path)
    deliver.add_argument("ticket", type=Path)
    args = parser.parse_args()
    rows = audio_rows()
    if args.action == "issue":
        import boto3
        from botocore.config import Config

        s3 = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                          config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        issue(s3, rows.values(), args.cert, args.output)
    else:
        send(args.source, args.key, args.ticket, rows)


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, URLError, subprocess.CalledProcessError) as error:
        sys.exit(str(error) if isinstance(error, AssetError) else "Staging delivery failed: " + type(error).__name__)
