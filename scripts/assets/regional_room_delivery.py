"""Transfer the selected IB–Coronado installation ZIP to private staging storage."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import URLError
from urllib.request import build_opener
from zipfile import BadZipFile, ZipFile

from marina_delivery import check_certificate, object_key, policy, validate_ticket
from staging_upload import AssetError, SHA256
from verify_rook_storage import storage_client, unique_object
from wardrobe_delivery import NoRedirect, issue, open_ticket, transfer

HERE = Path(__file__).resolve().parent
REQUEST = HERE / "regional-room-upload.json"
CERTIFICATE = HERE / "regional-room-recipient.pem"
FORMAT = "avensky-ib-coronado-install-zip-v1"
MAX_BYTES = 256 * 1024 * 1024


def release(path=REQUEST):
    data = path.read_bytes()
    if len(data) > 2048:
        raise AssetError("Oversized regional room upload request")
    request = json.loads(data, object_pairs_hook=unique_object)
    if (not isinstance(request, dict) or set(request) != {"format", "sha256", "size",
            "native_manifest_sha256", "visual_manifest_sha256"} or request["format"] != FORMAT
            or type(request["size"]) is not int or not 1 <= request["size"] <= MAX_BYTES
            or not all(isinstance(request[k], str) and SHA256.fullmatch(request[k])
                       for k in ("sha256", "native_manifest_sha256", "visual_manifest_sha256"))):
        raise AssetError("Invalid IB–Coronado installation ZIP identity")
    return request


def object_row(request):
    return {"sha256": request["sha256"], "size": request["size"], "browsePath": "regional-room.zip"}


def binding(request, commit):
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise AssetError("A full source commit is required")
    return {"format": "avensky-regional-room-ticket-v1", "sha256": request["sha256"],
            "size": request["size"], "source_commit": commit}


def validate_source(source, request):
    if not source.is_file() or source.stat().st_size != request["size"]:
        raise AssetError("Private installation ZIP size differs")
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != request["sha256"]:
            raise AssetError("Private installation ZIP digest differs")
    with ZipFile(source) as archive:
        members = archive.infolist()
        if len({x.filename for x in members}) != len(members):
            raise AssetError("Duplicate private installation ZIP member")
        for member, key in (("normal/manifest.json", "native_manifest_sha256"),
                            ("surface/manifest.json", "visual_manifest_sha256")):
            if archive.getinfo(member).file_size > 2 * 1024 * 1024:
                raise AssetError("Oversized private room manifest")
            with archive.open(member) as data:
                if hashlib.file_digest(data, "sha256").hexdigest() != request[key]:
                    raise AssetError("Private installation ZIP carries a different room revision")


def send(request, args):
    validate_source(args.archive, request)
    row = object_row(request)
    protected = args.tickets / "regional-room.cms"
    public = args.tickets / "regional-room.json"
    proof = binding(request, args.commit)
    if json.loads(public.read_bytes(), object_pairs_hook=unique_object) != proof:
        raise AssetError("The ticket was issued for a different release or commit")
    grants = open_ticket(args.key, protected)
    validate_ticket(grants, [row])
    key = object_key(row)
    data = args.archive.read_bytes()
    if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise AssetError("The installation ZIP changed during validation")
    transfer(data, row, key, grants[key], build_opener(NoRedirect()))
    receipt = {"format": "avensky-regional-room-storage-readback-v1", "key": key,
               "bytes": row["size"], "sha256": row["sha256"], "source_commit": args.commit,
               "verified_at": datetime.now(timezone.utc).isoformat(), "verification": "full GET SHA-256"}
    print(json.dumps(receipt, sort_keys=True))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="action", required=True)
    sub.add_parser("scope")
    seal = sub.add_parser("issue")
    seal.add_argument("directory", type=Path)
    validate = sub.add_parser("validate")
    validate.add_argument("archive", type=Path)
    submit = sub.add_parser("send")
    submit.add_argument("archive", type=Path)
    submit.add_argument("tickets", type=Path)
    submit.add_argument("--key", type=Path, required=True)
    submit.add_argument("--commit", required=True)
    args = cli.parse_args()
    request = release()
    if args.action == "validate":
        validate_source(args.archive, request)
    elif args.action == "scope":
        check_certificate(CERTIFICATE)
        print(policy([object_row(request)]))
    elif args.action == "issue":
        check_certificate(CERTIFICATE)
        public = binding(request, os.environ.get("GITHUB_SHA"))
        issue(storage_client(), [object_row(request)], CERTIFICATE,
              args.directory / "regional-room.cms", content_only=True)
        (args.directory / "regional-room.json").write_text(json.dumps(public) + "\n")
    elif args.action == "send":
        send(request, args)


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, KeyError, ValueError, BadZipFile, URLError, subprocess.SubprocessError) as error:
        sys.exit(str(error) if isinstance(error, AssetError) else "Private regional room transfer failed: " + type(error).__name__)
