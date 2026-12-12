#!/usr/bin/env python3
"""Verify and recover only the six existing Birch 1 / Pine 3 runtime GLBs.

The CI reader has six exact GetObject permissions. It retains no model bytes and
issues only encrypted GET grants. Recovery installs verified files privately.
"""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener

from marina_delivery import check_certificate
from staging_upload import AssetError
from verify_rook_storage import BUCKET, REGION, Release, storage_client, verify_object
from wardrobe_delivery import NoRedirect, checked_url, error_code

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-world-models.json"
CERTIFICATE = ROOT / "scripts/assets/animated-tree-recovery-recipient.pem"
KIND = "avensky-animated-tree-recovery-v1"
EXPIRES_SECONDS = 900
# Immutable, reviewed runtime revisions. No input can select another object.
FIXED = (
    ("birches/birch-1/lod0.glb", "06f85273e38f7009b941e5e27196e182cd8f1beb4e066645f4df09ad6252fde8", 5617260),
    ("birches/birch-1/lod1.glb", "87d2ac1721726654b15364f172fbf5d12364718b7f0d7f392d6251cda62e8fcd", 5553808),
    ("birches/birch-1/lod2.glb", "585a296f43663ea2240be9e48f477bd973f39c46e079da7656da2d59c838a8c3", 5511892),
    ("pines/pine-3/lod0.glb", "9bc9b0ff7422431332fd563867a749124c5619bb1c65b327094563e865ee2989", 5615408),
    ("pines/pine-3/lod1.glb", "5ed126d36f1723077b04b2f598895ee50746d9af3a0a54e343fdd47bd23ee0b4", 5589144),
    ("pines/pine-3/lod2.glb", "5166249fc99fa53ebb9cf0dd44e94e6b7fad6c57ebb21ddeb8e979e2d80ea41c", 5575328),
)


def rows(catalog=CATALOG):
    try:
        contents = json.loads(catalog.read_text(encoding="utf-8"))
        if not isinstance(contents, list):
            raise ValueError()
        result = []
        for relative, sha, size in FIXED:
            url = "/models/staging-evaluation/world/trees/" + relative
            matches = [row for row in contents if isinstance(row, dict) and row.get("url") == url]
            if (len(matches) != 1 or matches[0].get("sha256") != sha
                    or type(matches[0].get("size")) is not int or matches[0]["size"] != size
                    or matches[0].get("family") != "Animated trees"):
                raise ValueError()
            result.append({"url": url, "sha256": sha, "size": size,
                           "key": "staging/objects/" + sha})
        return result
    except (OSError, ValueError, TypeError):
        raise AssetError("The six pinned tree revisions differ from the current catalog") from None


def policy(selected):
    encoded = json.dumps({"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": "s3:GetObject",
        "Resource": [f"arn:aws:s3:::{BUCKET}/{row['key']}" for row in selected],
    }]}, separators=(",", ":"))
    if len(encoded) > 2048:
        raise AssetError("Read-only tree policy exceeds the session limit")
    return encoded


def certificate_hash(certificate=CERTIFICATE):
    return hashlib.sha256(check_certificate(certificate)).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def issue(client, selected, certificate, output, receipt_path, commit, run_id):
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or not re.fullmatch(r"[0-9]{1,20}", run_id):
        raise AssetError("Invalid workflow source metadata")
    if output.exists():
        raise AssetError("Choose a fresh encrypted ticket output")
    recipient_hash = certificate_hash(certificate)
    records = [{**row, **verify_object(client, Release(row["sha256"], row["size"]))}
               for row in selected]
    receipt = {"kind": KIND, "sourceCommit": commit, "workflowRunId": run_id,
               "bucket": BUCKET, "region": REGION, "recipientSha256": recipient_hash,
               "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "verified": all(row["verified"] for row in records), "objects": records}
    write_json(receipt_path, receipt)
    if not receipt["verified"]:
        raise AssetError("A pinned tree object failed full readback; see the nonsecret receipt")
    now = datetime.now(timezone.utc)
    ticket = {"kind": KIND, "sourceCommit": commit, "workflowRunId": run_id,
              "recipientSha256": recipient_hash,
              "issuedAt": now.isoformat(timespec="seconds"),
              "expiresAt": (now + timedelta(seconds=EXPIRES_SECONDS)).isoformat(timespec="seconds"),
              "objects": [{**row, "get": client.generate_presigned_url(
                  "get_object", Params={"Bucket": BUCKET, "Key": row["key"]},
                  ExpiresIn=EXPIRES_SECONDS)} for row in selected]}
    validate_ticket(ticket, selected, recipient_hash, now)
    subprocess.run(["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary", "-outform", "DER",
                    "-out", str(output), str(certificate)], input=json.dumps(ticket).encode(),
                   check=True, capture_output=True, timeout=30)


def validate_ticket(ticket, selected, recipient_hash, now=None):
    if (not isinstance(ticket, dict) or set(ticket) != {
            "kind", "sourceCommit", "workflowRunId", "recipientSha256", "issuedAt", "expiresAt", "objects"}
            or ticket.get("kind") != KIND or ticket.get("recipientSha256") != recipient_hash
            or not isinstance(ticket.get("sourceCommit"), str)
            or not re.fullmatch(r"[a-f0-9]{40}", ticket["sourceCommit"])
            or not isinstance(ticket.get("workflowRunId"), str)
            or not re.fullmatch(r"[0-9]{1,20}", ticket["workflowRunId"])):
        raise AssetError("Ticket metadata differs from the reviewed tree recovery")
    try:
        issued = datetime.fromisoformat(ticket["issuedAt"])
        expiry = datetime.fromisoformat(ticket["expiresAt"])
        current = now or datetime.now(timezone.utc)
        if (issued.utcoffset() != timedelta(0) or expiry.utcoffset() != timedelta(0)
                or not 0 < (expiry - issued).total_seconds() <= EXPIRES_SECONDS
                or issued > current + timedelta(seconds=30)):
            raise ValueError()
        if expiry <= current:
            raise AssetError("Recovery ticket expired; rerun its authorization job and download the new attempt")
    except (TypeError, ValueError, OverflowError):
        raise AssetError("Invalid recovery ticket lifetime") from None
    grants = ticket.get("objects")
    if not isinstance(grants, list) or len(grants) != len(selected):
        raise AssetError("Ticket does not contain the six reviewed GET grants")
    urls = []
    for row, grant in zip(selected, grants):
        if (not isinstance(grant, dict) or set(grant) != {*row, "get"}
                or any(grant.get(key) != value for key, value in row.items())
                or not isinstance(grant.get("get"), str)
                or any(ord(c) < 32 or ord(c) == 127 for c in grant["get"])):
            raise AssetError("Ticket differs from the six reviewed GET-only tree objects")
        checked_url(grant["get"], row["key"])
        urls.append(grant["get"])
    return urls


def private_path(path):
    resolved = path.resolve()
    if any((parent / ".git").exists() for parent in (resolved, *resolved.parents)):
        raise AssetError("Recovery files and private keys must stay outside Git checkouts")
    return resolved


def verified_file(path, row):
    if not path.is_file() or path.is_symlink() or path.stat().st_size != row["size"]:
        return False
    with path.open("rb") as source:
        header = source.read(12)
        source.seek(0)
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    return (header == struct.pack("<4sII", b"glTF", 2, row["size"])
            and digest == row["sha256"])


def download(opener, url, row, target):
    try:
        with opener.open(Request(url, method="GET"), timeout=30) as response:
            if (response.status != 200 or response.headers.get("Content-Range") is not None
                    or response.headers.get("Content-Length") != str(row["size"])):
                raise AssetError("Recovery GET is not a complete catalog-sized object")
            total = 0
            with target.open("xb") as output:
                os.chmod(target, 0o600)
                while chunk := response.read(min(1024 * 1024, row["size"] - total + 1)):
                    total += len(chunk)
                    if total > row["size"]:
                        raise AssetError("Recovery GET exceeds the pinned byte count")
                    output.write(chunk)
        if not verified_file(target, row):
            raise AssetError("Recovery GLB header, byte count or full SHA-256 differs")
    except HTTPError as exc:
        with exc:
            code = error_code(exc)
            raise AssetError(f"Recovery GET returned HTTP {exc.code}{code}; for an expired grant, "
                             "rerun the authorization job and download its new attempt") from None


def recover(selected, ticket_path, key_path, destination, receipt_path, opener=None):
    ticket_path, key_path, destination, receipt_path = map(
        private_path, (ticket_path, key_path, destination, receipt_path))
    payload = subprocess.run(["openssl", "cms", "-decrypt", "-binary", "-inform", "DER",
                              "-in", str(ticket_path), "-inkey", str(key_path)],
                             capture_output=True, timeout=30)
    if payload.returncode:
        raise AssetError("This private key cannot open the recovery ticket")
    try:
        ticket = json.loads(payload.stdout)
    except (ValueError, UnicodeError):
        raise AssetError("Invalid encrypted recovery ticket") from None
    urls = validate_ticket(ticket, selected, certificate_hash())
    opener = opener or build_opener(NoRedirect())
    destination.mkdir(mode=0o700, parents=True, exist_ok=True)
    report = []
    for row, url in zip(selected, urls):
        target = destination / row["url"].lstrip("/")
        if target.is_symlink() or not target.resolve().is_relative_to(destination):
            raise AssetError("Recovery destination contains an unexpected link")
        if target.exists():
            if not verified_file(target, row):
                raise AssetError("Existing recovery file differs; retained without overwriting")
        else:
            target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix=".recover-", dir=destination) as temporary:
                pending = Path(temporary) / "model.glb"
                download(opener, url, row, pending)
                # Exclusive installation: a concurrent file is never overwritten.
                os.link(pending, target)
        report.append({**row, "verified": True})
        receipt_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        write_json(receipt_path, {"kind": KIND, "sourceCommit": ticket["sourceCommit"],
                                 "workflowRunId": ticket["workflowRunId"], "objects": report})
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("prepare")
    issuer = commands.add_parser("issue")
    for name in ("ticket", "receipt"):
        issuer.add_argument("--" + name, type=Path, required=True)
    for name in ("commit", "run-id"):
        issuer.add_argument("--" + name, required=True)
    receiver = commands.add_parser("recover")
    for name in ("ticket", "key", "output", "receipt"):
        receiver.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        selected = rows()
        if args.command == "prepare":
            certificate_hash()
            print(policy(selected))
        elif args.command == "issue":
            issue(storage_client(), selected, CERTIFICATE, args.ticket, args.receipt, args.commit, args.run_id)
            print("Six complete tree readbacks verified; encrypted GET-only ticket created.")
        else:
            recovered = recover(selected, args.ticket, args.key, args.output, args.receipt)
            print(f"{len(recovered)}/6 pinned tree GLBs verified privately. Nothing uploaded.")
        return 0
    except AssetError as exc:
        print(str(exc), file=sys.stderr)
    except (OSError, URLError, subprocess.SubprocessError):
        print("Tree recovery operation failed; no private diagnostic details printed.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
