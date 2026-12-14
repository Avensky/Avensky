"""Verify the approved private marina release with three read-only staging sessions."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

from staging_upload import read_manifest
from verify_rook_storage import BUCKET, ROOT, Release, storage_client, verify_object, write_receipt


CATALOG = ROOT / "frontend/scripts/staging-marina-fleet.json"
RELEASE_ID = "05328059f65db5beeb2fd5ed63075b316cb47b2879f6376c638e103dc6bb8834"
LODS = ("helm", "dock", "distance")


def release_entries(catalog, lod):
    assets = {
        url: {"sha256": sha, "size": size}
        for url, (sha, size) in sorted(read_manifest(catalog).items())
    }
    # Use the same canonical order as the game's staging release manifest.
    release = {"version": 1, "environment": "staging", "assets": assets,
               "previews": {}, "wardrobeRevisions": []}
    encoded = json.dumps(release, separators=(",", ":")).encode()
    if hashlib.sha256(encoded).hexdigest() != RELEASE_ID:
        raise ValueError("Unexpected marina release")
    entries = {url: Release(**row) for url, row in assets.items() if url.endswith(f"-{lod}.glb")}
    if len(assets) != 24 or len(entries) != 8 or lod not in LODS:
        raise ValueError("Unexpected marina detail level")
    return entries


def read_policy(entries):
    # Each exact eight-key policy fits the STS plaintext session policy limit.
    resources = [f"arn:aws:s3:::{BUCKET}/{entry.key}" for entry in entries.values()]
    return {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": "s3:GetObject", "Resource": resources,
    }]}


def verify_batch(client, entries):
    objects = {}
    for url, entry in entries.items():
        result = verify_object(client, entry, require_etag=True)
        objects[url] = {"expected": {"size": entry.size, "sha256": entry.sha256}, **result}
    return objects


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "verify"))
    parser.add_argument("--lod", required=True, choices=LODS)
    parser.add_argument("--receipt", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--run-id", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.commit) or not re.fullmatch(r"[0-9]{1,20}", args.run_id):
        parser.error("Invalid public run identity")
    receipt = {
        "releaseId": RELEASE_ID, "lod": args.lod, "sourceCommit": args.commit,
        "workflowRunId": args.run_id, "verified": False, "objects": {},
        "errorCode": "verification_not_completed",
    }
    write_receipt(args.receipt, receipt)
    entries = release_entries(CATALOG, args.lod)
    if args.command == "prepare":
        print(json.dumps(read_policy(entries), separators=(",", ":")))
        return 0
    try:
        client = storage_client()
    except Exception:
        print("Unable to open the staging storage reader.", file=sys.stderr)
        return 1
    receipt["objects"] = verify_batch(client, entries)
    receipt.pop("errorCode")
    receipt["verified"] = all(row["verified"] for row in receipt["objects"].values())
    write_receipt(args.receipt, receipt)
    # The receipt contains only public release metadata, status codes, and object identifiers.
    print(json.dumps(receipt, separators=(",", ":")))
    return 0 if receipt["verified"] else 1


if __name__ == "__main__":
    sys.exit(main())
