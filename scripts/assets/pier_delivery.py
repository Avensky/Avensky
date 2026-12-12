"""Publish the reviewed Landing Stage Pier collection through existing private tickets.

This collection wrapper reuses staging_upload validation, marina certificate and
exact-key policy helpers, and wardrobe_delivery's conditional PUT/full GET path.
It does not add credentials, change IAM, or make commercial models public.
"""
import argparse
from concurrent.futures import CancelledError, ThreadPoolExecutor, as_completed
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

from marina_delivery import check_certificate, object_key, policy, recipient, validate_ticket
from staging_upload import AssetError, SHA256, locate_asset, validate_path, verify_file
from verify_rook_storage import storage_client, unique_object
from wardrobe_delivery import NoRedirect, issue, open_ticket, transfer

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-landing-stage-pier.json"
REQUEST = ROOT / "scripts/assets/pier-upload-request.json"
CERTIFICATE = ROOT / "scripts/assets/landing-stage-pier-recipient.pem"
PREFIX = "/models/world/landing-stage-pier/"
BATCH_SIZE = 8
MAX_BYTES = 64 * 1024 * 1024


def read_json(path, limit):
    try:
        data = Path(path).read_bytes()
        if len(data) > limit:
            raise ValueError("size")
        return json.loads(data, object_pairs_hook=unique_object)
    except (OSError, ValueError, UnicodeError, RecursionError):
        raise AssetError("Invalid pier release metadata") from None


def load_catalog(path=CATALOG):
    catalog = read_json(path, 256 * 1024)
    if not isinstance(catalog, dict) or not 1 <= len(catalog) <= 256:
        raise AssetError("Pier catalog must contain 1 to 256 model paths")
    canonical, by_hash = {}, {}
    for url, entry in sorted(catalog.items()):
        validate_path(url)
        if (not url.startswith(PREFIX) or re.fullmatch(r"[a-z0-9][a-z0-9-]*\.glb", url[len(PREFIX):]) is None
                or not isinstance(entry, dict) or set(entry) != {"sha256", "size"}
                or not isinstance(entry["sha256"], str) or not SHA256.fullmatch(entry["sha256"])
                or type(entry["size"]) is not int or not 12 <= entry["size"] <= MAX_BYTES):
            raise AssetError("Invalid pier model release row")
        digest, size = entry["sha256"], entry["size"]
        canonical[url] = {"sha256": digest, "size": size}
        if digest in by_hash:
            if by_hash[digest]["size"] != size:
                raise AssetError("One pier digest has conflicting byte counts")
            by_hash[digest]["urls"].append(url)
        else:
            by_hash[digest] = {"url": url, "urls": [url], "browsePath": url.lstrip("/"),
                               "label": Path(url).name, "sha256": digest, "size": size}
    digest = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    rows = sorted(by_hash.values(), key=lambda row: row["url"])
    batches = {f"{i // BATCH_SIZE:02d}": rows[i:i+BATCH_SIZE] for i in range(0, len(rows), BATCH_SIZE)}
    for rows in batches.values():
        policy(rows)  # Existing exact-key helper enforces STS's 2,048-byte limit.
    return canonical, digest, batches


def load_plan(catalog=CATALOG, request=REQUEST):
    assets, digest, batches = load_catalog(catalog)
    wanted = read_json(request, 2048)
    if (not isinstance(wanted, dict) or set(wanted) != {"requestId", "catalogSha256"}
            or not isinstance(wanted["requestId"], str)
            or re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", wanted["requestId"]) is None
            or wanted["catalogSha256"] != digest):
        raise AssetError("Pier upload request does not pin the current catalog")
    return {"requestId": wanted["requestId"], "catalogSha256": digest,
            "assetCount": len(assets), "objectCount": sum(map(len, batches.values())),
            "bytes": sum(row["size"] for rows in batches.values() for row in rows),
            "batches": list(batches)}, batches


def batch_rows(name, batches):
    if name not in batches:
        raise AssetError("Unknown pier upload batch")
    return batches[name]


def validate_sources(source, batches):
    paths = {}
    for rows in batches.values():
        for row in rows:
            path = locate_asset(source, row["url"], row["sha256"])
            if path is None:
                raise AssetError("Missing pier export: " + row["label"])
            verify_file(path, row["url"], (row["sha256"], row["size"]))
            paths[row["sha256"]] = path
    return paths


def validate_commit(commit):
    if not isinstance(commit, str) or re.fullmatch(r"[a-f0-9]{40}", commit) is None:
        raise AssetError("A full source commit SHA is required")
    return commit


def ticket_metadata(plan, batch, commit):
    return {"format": "avensky-private-pier-ticket-v1", "catalogSha256": plan["catalogSha256"],
            "requestId": plan["requestId"], "batch": batch, "sourceCommit": validate_commit(commit)}


def seal_batch(s3, rows, cert, output, metadata):
    check_certificate(cert)
    issue(s3, rows, cert, output, content_only=True)
    output.with_suffix(".json").write_text(json.dumps(metadata, indent=2) + "\n")


def validate_tickets(directory, private_key, plan, batches, commit):
    grants = {}
    for batch, rows in batches.items():
        metadata = read_json(directory / f"{batch}.json", 4096)
        if metadata != ticket_metadata(plan, batch, commit):
            raise AssetError("Pier ticket metadata differs from this release or source commit")
        group = open_ticket(private_key, directory / f"{batch}.cms")
        validate_ticket(group, rows)  # Exact keys, private destination, signed methods, owner ACL.
        if set(grants) & set(group):
            raise AssetError("Duplicate pier ticket destination")
        grants.update(group)
    return grants


def write_receipt(path, receipt):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".partial")
    temporary.write_text(json.dumps(receipt, indent=2) + "\n")
    temporary.replace(path)


def send(source, tickets, private_key, receipt_path, source_commit, *, catalog=CATALOG,
         request=REQUEST, workers=3, opener_factory=None):
    if type(workers) is not int or not 1 <= workers <= 4:
        raise AssetError("Use 1 to 4 private upload workers")
    plan, batches = load_plan(catalog, request)
    source_commit = validate_commit(source_commit)
    # Reject every mismatched file/ticket before the first object transfer.
    paths = validate_sources(source, batches)
    grants = validate_tickets(tickets, private_key, plan, batches, source_commit)
    receipt = {"format": "avensky-private-pier-readback-v1", **plan, "sourceCommit": source_commit,
               "verifiedObjects": [], "complete": False, "verification": "full GET SHA-256 and exact byte count"}
    write_receipt(receipt_path, receipt)
    make_opener = opener_factory or (lambda: build_opener(NoRedirect()))
    rows = [row for batch in batches.values() for row in batch]
    def deliver(row):
        data = paths[row["sha256"]].read_bytes()
        if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise AssetError("Pier export changed after preflight: " + row["label"])
        transfer(data, row, object_key(row), grants[object_key(row)], make_opener())
        return {"urls": row["urls"], "key": object_key(row), "expectedBytes": row["size"],
                "observedBytes": row["size"], "expectedSha256": row["sha256"],
                "observedSha256": row["sha256"], "verified": True,
                "verifiedAt": datetime.now(timezone.utc).isoformat()}
    failures = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(deliver, row): row for row in rows}
        for future in as_completed(futures):
            row = futures[future]
            try:
                observed = future.result()
                receipt["verifiedObjects"].append(observed)
                receipt["verifiedObjects"].sort(key=lambda entry: entry["key"])
                write_receipt(receipt_path, receipt)
                print("Verified full readback: " + row["label"], flush=True)
            except Exception as exc:
                # Do not log network exceptions: they may contain signed URLs.
                reason = ("Not attempted after another transfer failed" if isinstance(exc, CancelledError)
                          else str(exc) if isinstance(exc, AssetError) else type(exc).__name__)
                failures.append({"sha256": row["sha256"], "reason": reason})
                if not isinstance(exc, CancelledError):
                    print("Readback unconfirmed: " + row["label"], flush=True)
                    for pending in futures:
                        pending.cancel()  # Preserve completed receipts; do not keep issuing failed writes.
    receipt["complete"] = not failures and len(receipt["verifiedObjects"]) == plan["objectCount"]
    if failures:
        receipt["unconfirmedObjects"] = failures
    write_receipt(receipt_path, receipt)
    if not receipt["complete"]:
        raise AssetError("Pier publication is incomplete; retain the receipt and refresh matching tickets before retrying")
    return receipt


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="action", required=True)
    sub.add_parser("plan")
    validate = sub.add_parser("validate-local"); validate.add_argument("source", type=Path)
    rec = sub.add_parser("recipient"); rec.add_argument("directory", type=Path)
    pin = sub.add_parser("pin-request"); pin.add_argument("request_id")
    prepare = sub.add_parser("prepare"); prepare.add_argument("batch"); prepare.add_argument("cert", type=Path)
    issuing = sub.add_parser("issue"); issuing.add_argument("batch"); issuing.add_argument("cert", type=Path); issuing.add_argument("output", type=Path)
    deliver = sub.add_parser("send"); deliver.add_argument("source", type=Path); deliver.add_argument("tickets", type=Path)
    deliver.add_argument("--key", type=Path, required=True); deliver.add_argument("--receipt", type=Path, required=True)
    deliver.add_argument("--source-commit", required=True); deliver.add_argument("--workers", type=int, default=3)
    args = cli.parse_args()
    if args.action == "recipient":
        key, public = recipient(args.directory)
        CERTIFICATE.write_bytes((key.parent / "recipient.pem").read_bytes())
        print("Public pier recipient written; retain the matching private key on the export host")
        return
    if args.action == "pin-request":
        _, digest, _ = load_catalog()
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", args.request_id) is None:
            raise AssetError("Invalid pier request identifier")
        REQUEST.write_text(json.dumps({"requestId": args.request_id, "catalogSha256": digest}, indent=2) + "\n")
        print("Pinned current pier catalog " + digest)
        return
    if args.action == "send":
        result = send(args.source, args.tickets, args.key, args.receipt, args.source_commit, workers=args.workers)
        print(f"Verified {len(result['verifiedObjects'])} immutable private pier objects")
        return
    plan, batches = load_plan()
    if args.action == "plan":
        print(json.dumps(plan, separators=(",", ":")))
    elif args.action == "validate-local":
        validate_sources(args.source, batches)
        print(json.dumps({**plan, "localValidation": "GLB header, full SHA-256 and exact bytes", "remoteUpload": False}))
    elif args.action == "prepare":
        rows = batch_rows(args.batch, batches)
        args.cert.write_bytes(check_certificate(CERTIFICATE))
        print(policy(rows))
    elif args.action == "issue":
        rows = batch_rows(args.batch, batches)
        seal_batch(storage_client(), rows, args.cert, args.output,
                   ticket_metadata(plan, args.batch, os.environ.get("GITHUB_SHA", "")))


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, ValueError, URLError, subprocess.SubprocessError) as error:
        sys.exit(str(error) if isinstance(error, AssetError) else "Private pier delivery failed: " + type(error).__name__)
