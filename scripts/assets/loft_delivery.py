"""Prepare or deliver the 14 reviewed Loft Interior 13 objects to private staging.

No automatic publication or activation. The only authorization workflow is a
manual dispatch after destination approval, using a reviewed supplied public
certificate. Local checks do not request credentials or contact storage.
"""
import argparse
import base64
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

from marina_delivery import check_certificate, object_key, policy, validate_ticket
from staging_upload import AssetError, SHA256, locate_asset, verify_file
from verify_rook_storage import storage_client, unique_object
from wardrobe_delivery import BUCKET, NoRedirect, OWNER_ACL, checksum, open_ticket, transfer

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-loft-interior-13.json"
PREFIX = "/models/interiors/loft13/"
REVIEWED_CATALOG_SHA256 = "abc30b8b4d6f3dcdf06839bddea036405c8631b5096e6c43391ec5dafb4289d3"
REVIEWED_BYTES = 29_039_800
REVIEWED_NAMES = frozenset("shell sofa armchair dining-table coffee-table bookshelf tv-console cabinet kitchen-island kitchen-stools refrigerator robot-lamp rug dining-chair".split())
DESTINATION = f"s3://{BUCKET}/staging/objects/"
BATCH_SIZE = 8


def load_plan(catalog=CATALOG):
    """Only the current, independently reviewed 14-object pending revision."""
    try:
        encoded = Path(catalog).read_bytes()
        if len(encoded) > 32 * 1024:
            raise ValueError("length")
        entries = json.loads(encoded, object_pairs_hook=unique_object)
    except (OSError, ValueError, UnicodeError, RecursionError):
        raise AssetError("Invalid Loft publication manifest") from None
    if not isinstance(entries, list) or len(entries) != 14:
        raise AssetError("Loft publication requires exactly 14 reviewed objects")
    canonical, rows, seen_hashes = {}, [], set()
    allowed = {PREFIX + "loft13-" + name + ".glb" for name in REVIEWED_NAMES}
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {"url", "sha256", "size"}:
            raise AssetError("Invalid Loft manifest row")
        url, digest, size = entry["url"], entry["sha256"], entry["size"]
        if (not isinstance(url, str) or url not in allowed or url in canonical or not isinstance(digest, str)
                or not SHA256.fullmatch(digest) or digest in seen_hashes
                or type(size) is not int or not 12 <= size <= 64 * 1024 * 1024):
            raise AssetError("Unexpected or duplicate Loft manifest object")
        canonical[url] = {"sha256": digest, "size": size}
        seen_hashes.add(digest)
        rows.append({"url": url, "label": Path(url).name, "browsePath": url.lstrip("/"),
                     "sha256": digest, "size": size})
    digest = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    if digest != REVIEWED_CATALOG_SHA256 or sum(row["size"] for row in rows) != REVIEWED_BYTES:
        raise AssetError("Loft manifest differs from the reviewed publication revision")
    rows.sort(key=lambda row: row["url"])
    batches = {f"{i // BATCH_SIZE:02d}": rows[i:i+BATCH_SIZE] for i in range(0, len(rows), BATCH_SIZE)}
    for batch in batches.values():
        policy(batch)  # Existing exact-key policy enforces the 2,048-byte STS limit.
    return {"catalogSha256": digest, "assetCount": 14, "objectCount": 14,
            "bytes": REVIEWED_BYTES, "destination": DESTINATION,
            "batches": list(batches), "activation": "not requested"}, batches


def binding(plan, batch, request_id, source_commit, catalog_sha256):
    if (not isinstance(request_id, str)
            or re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", request_id) is None):
        raise AssetError("Invalid Loft request identifier")
    if not isinstance(source_commit, str) or re.fullmatch(r"[0-9a-f]{40}", source_commit) is None:
        raise AssetError("A full authorization source commit SHA is required")
    if catalog_sha256 != plan["catalogSha256"] or batch not in plan["batches"]:
        raise AssetError("Loft request does not pin the reviewed catalog and batch")
    return {"format": "avensky-private-loft-ticket-v1", "catalogSha256": catalog_sha256,
            "requestId": request_id, "batch": batch, "sourceCommit": source_commit,
            "destination": DESTINATION}


def validate_sources(source, batches):
    paths = {}
    for rows in batches.values():
        for row in rows:
            path = locate_asset(source, row["url"], row["sha256"])
            if path is None:
                raise AssetError("Missing Loft export: " + row["label"])
            verify_file(path, row["url"], (row["sha256"], row["size"]))
            paths[row["sha256"]] = path
    return paths


def supplied_certificate(output):
    """Decode a reviewed public certificate; never generate a delivery key."""
    encoded = os.environ.get("LOFT_RECIPIENT", "")
    if not 1 <= len(encoded) <= 12_000:
        raise AssetError("Supply the reviewed public recipient certificate")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, UnicodeError):
        raise AssetError("Invalid public recipient encoding") from None
    output.write_bytes(data)
    try:
        return check_certificate(output)
    except (OSError, subprocess.SubprocessError, AssetError):
        output.unlink(missing_ok=True)
        raise AssetError("The supplied recipient certificate is invalid or expires too soon") from None


def seal_batch(s3, rows, cert, output, metadata):
    """Use the existing conditional grant format, with its release binding sealed inside."""
    check_certificate(cert)
    grants = {}
    for row in rows:
        key = object_key(row)
        params = {"Bucket": BUCKET, "Key": key}
        grants[key] = {
            "put": s3.generate_presigned_url("put_object", ExpiresIn=900, Params={
                **params, "ACL": OWNER_ACL, "IfNoneMatch": "*",
                "ChecksumSHA256": checksum(row["sha256"]), "ContentLength": row["size"]}),
            "get": s3.generate_presigned_url("get_object", ExpiresIn=900, Params=params),
            "acl": OWNER_ACL,
        }
    # Same OpenSSL CMS AES-GCM transport as wardrobe_delivery.issue; the small
    # envelope adds request/catalog/commit binding without plaintext sidecars.
    payload = json.dumps({"binding": metadata, "grants": grants}).encode()
    subprocess.run(["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary", "-outform", "DER",
                    "-out", str(output), str(cert)], input=payload, check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def validate_tickets(directory, key, plan, batches, request_id, source_commit, catalog_sha256):
    grants = {}
    for batch, rows in batches.items():
        expected = binding(plan, batch, request_id, source_commit, catalog_sha256)
        payload = open_ticket(key, directory / f"{batch}.cms")
        if (not isinstance(payload, dict) or set(payload) != {"binding", "grants"}
                or payload["binding"] != expected):
            raise AssetError("Loft ticket differs from this request, catalog, destination or source commit")
        validate_ticket(payload["grants"], rows)
        if set(grants) & set(payload["grants"]):
            raise AssetError("Duplicate Loft ticket destination")
        grants.update(payload["grants"])
    return grants


def write_receipt(path, receipt):
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".partial")
    partial.write_text(json.dumps(receipt, indent=2) + "\n")
    partial.replace(path)


def send(source, tickets, key, receipt_path, request_id, source_commit, catalog_sha256, *, opener=None):
    plan, batches = load_plan()
    # Complete both preflights before opening any storage connection.
    binding(plan, plan["batches"][0], request_id, source_commit, catalog_sha256)
    paths = validate_sources(source, batches)
    grants = validate_tickets(tickets, key, plan, batches, request_id, source_commit, catalog_sha256)
    receipt = {"format": "avensky-private-loft-readback-v1", **plan,
               "requestId": request_id, "sourceCommit": source_commit,
               "verification": "full GET SHA-256 and exact byte count",
               "verifiedObjects": [], "complete": False}
    write_receipt(receipt_path, receipt)
    http = opener or build_opener(NoRedirect())
    for rows in batches.values():
        for row in rows:
            try:
                data = paths[row["sha256"]].read_bytes()
                if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
                    raise AssetError("Loft export changed after preflight: " + row["label"])
                transfer(data, row, object_key(row), grants[object_key(row)], http)
            except Exception as exc:
                # SDK/network exception text may contain signed URLs.
                reason = str(exc) if isinstance(exc, AssetError) else type(exc).__name__
                receipt["unconfirmedObjects"] = [{"sha256": row["sha256"], "reason": reason}]
                write_receipt(receipt_path, receipt)
                raise AssetError("Loft publication is incomplete; retain the receipt and refresh matching tickets before retrying") from None
            receipt["verifiedObjects"].append({"url": row["url"], "key": object_key(row),
                "expectedBytes": row["size"], "observedBytes": row["size"],
                "expectedSha256": row["sha256"], "observedSha256": row["sha256"],
                "verifiedAt": datetime.now(timezone.utc).isoformat(), "verified": True})
            write_receipt(receipt_path, receipt)
            print("Verified full readback: " + row["label"], flush=True)
    receipt["complete"] = len(receipt["verifiedObjects"]) == plan["objectCount"]
    write_receipt(receipt_path, receipt)
    return receipt


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="action", required=True)
    commands.add_parser("plan")
    local = commands.add_parser("validate-local"); local.add_argument("source", type=Path)
    prepare = commands.add_parser("prepare"); prepare.add_argument("batch"); prepare.add_argument("cert", type=Path)
    issue = commands.add_parser("issue"); issue.add_argument("batch"); issue.add_argument("cert", type=Path)
    issue.add_argument("output", type=Path)
    deliver = commands.add_parser("send"); deliver.add_argument("source", type=Path); deliver.add_argument("tickets", type=Path)
    deliver.add_argument("--key", type=Path, required=True); deliver.add_argument("--receipt", type=Path, required=True)
    for command in (prepare, issue, deliver):
        command.add_argument("--request-id", required=True)
        command.add_argument("--source-commit", required=True)
        command.add_argument("--catalog-sha256", required=True)
    args = cli.parse_args()
    if args.action == "send":
        result = send(args.source, args.tickets, args.key, args.receipt, args.request_id,
                      args.source_commit, args.catalog_sha256)
        print(f"Verified {len(result['verifiedObjects'])} immutable private Loft objects; activation remains separate")
        return
    plan, batches = load_plan()
    if args.action == "plan":
        print(json.dumps(plan, separators=(",", ":")))
    elif args.action == "validate-local":
        validate_sources(args.source, batches)
        print(json.dumps({**plan, "localValidation": "GLB header, full SHA-256 and exact bytes", "remoteUpload": False}))
    else:
        metadata = binding(plan, args.batch, args.request_id, args.source_commit, args.catalog_sha256)
        if args.action == "prepare":
            supplied_certificate(args.cert)
            print(policy(batches[args.batch]))
        else:
            # Credentials are requested only by the explicit issue command.
            check_certificate(args.cert)
            try:
                seal_batch(storage_client(), batches[args.batch], args.cert, args.output, metadata)
            except Exception:
                raise AssetError("Could not issue encrypted Loft grants") from None


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, ValueError, URLError, subprocess.SubprocessError) as exc:
        sys.exit(str(exc) if isinstance(exc, AssetError) else "Loft delivery failed: " + type(exc).__name__)
