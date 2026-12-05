"""Issue 15-minute, checksum-bound grants and verify each radio preview on readback."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import build_opener

from staging_upload import AssetError
from wardrobe_delivery import NoRedirect, REGION, issue, keys, open_ticket, transfer

CATALOG = Path(__file__).resolve().parents[2] / "frontend/scripts/staging-radio-previews.json"


def preview_rows(catalog):
    rows = {}
    for entry in catalog:
        digest, size = entry["sha256"], entry["size"]
        if (len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest)
                or type(size) is not int or not 0 < size <= 600000
                or entry["url"] != f"/models/radio-review/review-{digest[:16]}.bin"):
            raise AssetError("Invalid preview manifest")
        row = dict(entry, browsePath="audio/radio-review/" + digest + ".mp3")
        rows[keys(row)[0]] = row
    if len(rows) != 896 or len(catalog) != len(rows) or len({r["url"] for r in rows.values()}) != len(rows):
        raise AssetError("Expected exactly 896 distinct previews")
    return rows


def send(source, key_file, ticket, rows):
    grants = open_ticket(key_file, ticket)
    if grants.keys() != rows.keys():
        raise AssetError("Unexpected radio ticket contents")

    def deliver(key):
        row = rows[key]
        data = (source / row["sha256"]).read_bytes()
        if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise AssetError("Local preview mismatch")
        for attempt in range(3):
            try:
                transfer(data, row, key, grants[key], build_opener(NoRedirect()))
                return
            except (AssetError, OSError, URLError):
                if attempt == 2:
                    raise
                time.sleep(1 + attempt)

    with ThreadPoolExecutor(max_workers=16) as pool:
        for count, _ in enumerate(pool.map(deliver, rows), 1):
            if count % 32 == 0:
                print(f"Verified {count} previews", flush=True)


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
    rows = preview_rows(json.loads(CATALOG.read_text()))
    if args.action == "issue":
        import boto3
        from botocore.config import Config

        s3 = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                          config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        issue(s3, rows.values(), args.cert, args.output, content_only=True)
    else:
        send(args.source, args.key, args.ticket, rows)


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, URLError, subprocess.CalledProcessError) as error:
        sys.exit(str(error) if isinstance(error, AssetError) else "Staging delivery failed: " + type(error).__name__)
