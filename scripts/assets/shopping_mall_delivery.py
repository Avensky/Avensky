"""Authorize and deliver the reviewed private shopping mall exports.

GitHub handles public release metadata and encrypted, exact-key tickets only.
Run ``send`` on the export host; no model bytes enter GitHub or its artifacts.
"""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.error import URLError
from urllib.request import build_opener

from marina_delivery import check_certificate, policy, recipient, validate_ticket
from staging_upload import AssetError, locate_asset, read_manifest, verify_file
from verify_rook_storage import storage_client, unique_object, write_receipt
from wardrobe_delivery import NoRedirect, issue, open_ticket, transfer


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-shopping-mall.json"
CERTIFICATE = Path(__file__).with_name("shopping-mall-upload-recipient.pem")
PREFIX = "/models/world/shopping-mall/"
MAX_ASSETS = 512
MAX_ASSET_BYTES = 512 * 1024 * 1024
BATCH_KEYS = 8
BATCH_BYTES = 512 * 1024 * 1024
EXTENSIONS = {".glb", ".bin", ".png", ".jpg", ".jpeg", ".webp", ".avif", ".ktx2"}


def catalog_rows(catalog=CATALOG):
    """Use the shared path/hash validator, with the mall's narrower scope."""
    try:
        data = Path(catalog).read_bytes()
        if len(data) > 1024 * 1024:
            raise ValueError("too large")
        document = json.loads(data, object_pairs_hook=unique_object)
        if not isinstance(document, (list, dict)) or not 1 <= len(document) <= MAX_ASSETS:
            raise ValueError("invalid count")
        if isinstance(document, list):
            urls = [row.get("url") if isinstance(row, dict) else None for row in document]
            if len(set(urls)) != len(urls):
                raise ValueError("duplicate URL")
        entries = read_manifest(catalog)
    except (OSError, UnicodeError, TypeError, ValueError, RecursionError):
        raise AssetError("Invalid shopping mall release catalog") from None
    rows, sizes = [], {}
    for url, (sha, size) in sorted(entries.items()):
        if (not url.startswith(PREFIX) or Path(url).suffix.lower() not in EXTENSIONS
                or not 1 <= size <= MAX_ASSET_BYTES
                or (url.endswith(".glb") and size < 20)):
            raise AssetError("Shopping mall release contains an out-of-scope asset")
        if sha in sizes and sizes[sha] != size:
            raise AssetError("Shopping mall digest has conflicting byte counts")
        sizes[sha] = size
        rows.append({"url": url, "browsePath": url.lstrip("/"),
                     "label": Path(url).name, "sha256": sha, "size": size})
    return rows


def batches_for(rows):
    """Deduplicate digest aliases and keep every STS policy below 2048 bytes."""
    batches, current, seen, size = {}, [], set(), 0
    for row in rows:
        if row["sha256"] in seen:
            continue
        if current and (len(current) == BATCH_KEYS or size + row["size"] > BATCH_BYTES):
            batches[str(len(batches))] = current
            current, size = [], 0
        current.append(row)
        seen.add(row["sha256"])
        size += row["size"]
    if current:
        batches[str(len(batches))] = current
    for rows in batches.values():
        policy(rows)
    return batches


def source_files(source, rows):
    files = {}
    for row in rows:
        path = locate_asset(source, row["url"], row["sha256"])
        if path is None:
            raise AssetError("Missing approved shopping mall export: " + row["label"])
        verify_file(path, row["url"], (row["sha256"], row["size"]))
        files[row["sha256"]] = path
    return files


def selected_batches(rows, selection=None):
    batches = batches_for(rows)
    if selection is None:
        return batches
    if not selection or len(selection) != len(set(selection)) or any(i not in batches for i in selection):
        raise AssetError("Select existing shopping mall batch numbers without duplicates")
    return {key: group for key, group in batches.items() if key in selection}


def send(source, key, tickets, rows, *, selection=None, opener=None, receipt=None):
    batches = selected_batches(rows, selection)
    selected = [row for group in batches.values() for row in group]
    # Validate all local exports and all selected tickets before the first write.
    files = source_files(source, selected)
    grants = {}
    for batch, group in batches.items():
        try:
            bound = open_ticket(key, Path(tickets) / f"batch-{batch}.cms")
        except (UnicodeError, ValueError):
            raise AssetError("Malformed shopping mall upload ticket") from None
        validate_ticket(bound, group)
        grants.update(bound)
    result = {"schemaVersion": 1, "collection": "shopping-mall", "verified": False,
              "status": "pending", "batches": list(batches), "objects": []}
    if receipt is not None:
        write_receipt(Path(receipt), result)
    http = opener or build_opener(NoRedirect())
    try:
        for row in selected:
            # Hold and check the exact bytes being sent even if an export changed
            # after the all-files validation pass.
            with files[row["sha256"]].open("rb") as stream:
                data = stream.read(row["size"] + 1)
            if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
                raise AssetError("Shopping mall export changed during delivery")
            destination = "staging/objects/" + row["sha256"]
            transfer(data, row, destination, grants[destination], http)
            result["objects"].append({"url": row["url"], "key": destination,
                                      "sha256": row["sha256"], "size": row["size"], "verified": True})
            if receipt is not None:
                write_receipt(Path(receipt), result)
            print("Verified full remote bytes: " + row["label"], flush=True)
    except Exception:
        result.update(status="failed", errorCode="transfer_not_completed")
        if receipt is not None:
            write_receipt(Path(receipt), result)
        raise
    result.update(status="verified", verified=True)
    if receipt is not None:
        write_receipt(Path(receipt), result)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("matrix", help="Print deterministic batch IDs for the authorization workflow")
    validate = commands.add_parser("validate", help="Check the catalog, and optionally the private exports")
    validate.add_argument("source", type=Path, nargs="?")
    rec = commands.add_parser("recipient", help="Create/reuse a private recipient on the export host")
    rec.add_argument("directory", type=Path)
    prepare = commands.add_parser("prepare", help="Copy the reviewed public certificate and print exact-key policy")
    prepare.add_argument("batch")
    prepare.add_argument("certificate", type=Path)
    author = commands.add_parser("issue", help="Issue a 15-minute encrypted ticket using the existing writer")
    author.add_argument("batch")
    author.add_argument("certificate", type=Path)
    author.add_argument("output", type=Path)
    sender = commands.add_parser("send", help="Conditionally upload and fully read back approved private exports")
    sender.add_argument("source", type=Path)
    sender.add_argument("tickets", type=Path)
    sender.add_argument("--key", type=Path, required=True)
    sender.add_argument("--batch", action="append", help="Send only these current batch numbers (repeatable)")
    sender.add_argument("--receipt", type=Path)
    args = parser.parse_args(argv)
    if args.action == "recipient":
        recipient(args.directory)
        print("Recipient prepared; retain its private key on this export host.")
        return 0
    rows = catalog_rows()
    batches = batches_for(rows)
    if args.action == "matrix":
        print(json.dumps({"batch": list(batches)}, separators=(",", ":")))
    elif args.action == "validate":
        if args.source is not None:
            source_files(args.source, rows)
        print(f"Validated {len(rows)} shopping mall registrations in {len(batches)} bounded batches.")
    elif args.action in ("prepare", "issue"):
        group = selected_batches(rows, [args.batch])[args.batch]
        if args.action == "prepare":
            args.certificate.write_bytes(check_certificate(CERTIFICATE))
            print(policy(group))
        else:
            check_certificate(args.certificate)
            try:
                issue(storage_client(), group, args.certificate, args.output, content_only=True)
            except Exception:
                raise AssetError("Could not issue encrypted shopping mall grants") from None
    else:
        send(args.source, args.key, args.tickets, rows, selection=args.batch, receipt=args.receipt)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (AssetError, OSError, URLError, ValueError, subprocess.SubprocessError) as error:
        # Never echo SDK/transport/process messages which could include signed URLs.
        sys.exit(str(error) if isinstance(error, AssetError)
                 else "Shopping mall delivery failed: " + type(error).__name__)
