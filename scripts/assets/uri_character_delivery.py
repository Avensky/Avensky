"""Authorize and verify the reviewed Uri character GLB in private staging."""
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
from wardrobe_delivery import (
    NoRedirect, OWNER_ACL, REGION, checked_url, issue, keys, open_ticket, transfer,
)

CATALOG = Path(__file__).resolve().parents[2] / "frontend/scripts/staging-uri-character.json"
MODEL_URL = "/models/characters/npcs/uri/uri-dorian.v1.glb"
MODEL_NAME = "uri-dorian.v1.glb"


def _unique_object(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise AssetError("The Uri staging catalog contains a duplicate key")
        result[name] = value
    return result


def _release_row(entry):
    if (not isinstance(entry, dict) or set(entry) != {"sha256", "size"}
            or not isinstance(entry["sha256"], str)
            or not re.fullmatch(r"[a-f0-9]{64}", entry["sha256"])
            or type(entry["size"]) is not int or entry["size"] < 12):
        raise AssetError("Invalid SHA-256 or byte count in the Uri staging catalog")
    return {**entry, "browsePath": f"characters/uri/uri-dorian--{entry['sha256'][:12]}.glb"}


def uri_rows(catalog=None):
    try:
        payload = json.loads(Path(catalog or CATALOG).read_text(), object_pairs_hook=_unique_object)
    except (OSError, json.JSONDecodeError, UnicodeDecodeError) as error:
        raise AssetError("Cannot read the Uri staging catalog") from error
    if not isinstance(payload, dict) or set(payload) != {MODEL_URL}:
        raise AssetError("The staging catalog must contain exactly the Uri character URL")
    return {MODEL_NAME: _release_row(payload[MODEL_URL])}


def _checked_row(rows):
    if not isinstance(rows, dict) or set(rows) != {MODEL_NAME}:
        raise AssetError("Delivery must contain exactly the Uri character model")
    row = rows[MODEL_NAME]
    if not isinstance(row, dict) or set(row) != {"sha256", "size", "browsePath"}:
        raise AssetError("Invalid Uri delivery entry")
    expected = _release_row({field: row[field] for field in ("sha256", "size")})
    if row != expected:
        raise AssetError("The Uri delivery browse path differs from its release")
    return row


def send(source, key_file, ticket, rows=None, opener=None):
    row = _checked_row(uri_rows() if rows is None else rows)
    source = Path(source)
    model = source / MODEL_NAME if source.is_dir() else source
    # Hold exactly the bytes validated here; do not reread a changing export
    # after opening a ticket or after the first destination has been uploaded.
    data = model.read_bytes()
    if (len(data) < 12 or data[:8] != b"glTF\x02\x00\x00\x00"
            or int.from_bytes(data[8:12], "little") != len(data)):
        raise AssetError("Invalid glTF 2.0 header or GLB length for Uri")
    if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise AssetError("Uri model differs from the staging catalog")

    try:
        grants = open_ticket(key_file, ticket)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise AssetError("Malformed Uri character upload ticket") from error
    destinations = keys(row)
    if not isinstance(grants, dict) or set(grants) != set(destinations):
        raise AssetError("The upload ticket differs from the Uri character catalog")
    # Validate every destination before the first upload, including the signed
    # ownership setting required by the existing Lightsail publisher.
    for destination in destinations:
        grant = grants[destination]
        if (not isinstance(grant, dict)
                or any(not isinstance(grant.get(method), str) for method in ("put", "get"))):
            raise AssetError("Malformed Uri character upload ticket")
        if grant.get("acl") != OWNER_ACL:
            raise AssetError("Unexpected Uri object ownership setting")
        for method in ("put", "get"):
            checked_url(grant[method], destination)

    opener = opener or build_opener(NoRedirect())
    for destination in destinations:
        transfer(data, row, destination, grants[destination], opener)
    print(f"Verified {MODEL_NAME} at both private staging destinations", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    authorize = commands.add_parser("issue")
    authorize.add_argument("cert", type=Path)
    authorize.add_argument("output", type=Path)
    deliver = commands.add_parser("send")
    deliver.add_argument("source", type=Path, help="Private Uri GLB or directory containing uri-dorian.v1.glb")
    deliver.add_argument("key", type=Path)
    deliver.add_argument("ticket", type=Path)
    args = parser.parse_args()
    rows = uri_rows()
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
        # Network and process errors may contain signed URLs or key details.
        sys.exit(str(error) if isinstance(error, AssetError) else "Staging delivery failed: " + type(error).__name__)
