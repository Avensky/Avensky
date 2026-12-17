"""Prepare the fixed four-object Corner Hotel candidate for private delivery.

The three GLBs and generated collision JSON remain outside this repository.
Only an explicit destination-approved manual workflow can issue tickets; this
helper never activates the candidate or changes an installed asset registry.
Local plan/validation commands use neither credentials nor network access.
"""
import argparse
import base64
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import URLError
from urllib.request import build_opener

# Keep the original Loft publisher unchanged. Its audited encryption envelope
# and atomic receipt writer are content-agnostic; all identity/scope decisions
# below belong to this separate, fixed candidate.
from loft_delivery import seal_batch, write_receipt
from marina_delivery import check_certificate, object_key, policy, validate_ticket
from staging_upload import AssetError, SHA256, locate_asset, verify_file
from verify_rook_storage import storage_client, unique_object
from wardrobe_delivery import BUCKET, NoRedirect, open_ticket, transfer

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/pending-corner-hotel-access.json"
PREFIX = "/models/interiors/corner-hotel-pilot/"
MODEL_IDS = frozenset(("corner-hotel-loft-host", "corner-hotel-common-access", "corner-hotel-loft13-two-exits"))
COLLISION_NAME = "corner-hotel-collision.v1.bin"
COLLISION_FORMAT = "avensky-corner-hotel-access-collision"
PINNED_CATALOG_SHA256 = "2b2ce03395ce5d7d1ac96bc85d09521e470bd4418fbeddfbcd40438bc9c20db0"
PINNED_BYTES = 14_721_780
DESTINATION = f"s3://{BUCKET}/staging/objects/"


def load_plan(catalog=CATALOG):
    """Accept only the fixed three GLBs plus their separately pinned collider."""
    try:
        encoded = Path(catalog).read_bytes()
        if len(encoded) > 32 * 1024:
            raise ValueError("length")
        entries = json.loads(encoded, object_pairs_hook=unique_object)
    except (OSError, ValueError, UnicodeError, RecursionError):
        raise AssetError("Invalid Corner Hotel publication manifest") from None
    if not isinstance(entries, list) or len(entries) != 4:
        raise AssetError("Corner Hotel publication requires exactly four pinned objects")
    allowed = {PREFIX + asset_id + ".glb" for asset_id in MODEL_IDS} | {PREFIX + COLLISION_NAME}
    canonical, rows, seen_hashes = {}, [], set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {"url", "sha256", "size"}:
            raise AssetError("Invalid Corner Hotel manifest row")
        url, digest, size = entry["url"], entry["sha256"], entry["size"]
        if (not isinstance(url, str) or url not in allowed or url in canonical
                or not isinstance(digest, str) or not SHA256.fullmatch(digest) or digest in seen_hashes
                or type(size) is not int or not 20 <= size <= 64 * 1024 * 1024):
            raise AssetError("Unexpected or duplicate Corner Hotel manifest object")
        canonical[url] = {"sha256": digest, "size": size}
        seen_hashes.add(digest)
        rows.append({"url": url, "label": Path(url).name, "browsePath": url.lstrip("/"),
                     "sha256": digest, "size": size})
    digest = hashlib.sha256(json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    if digest != PINNED_CATALOG_SHA256 or sum(row["size"] for row in rows) != PINNED_BYTES:
        raise AssetError("Corner Hotel manifest differs from the pinned candidate revision")
    rows.sort(key=lambda row: row["url"])
    batches = {"00": rows}
    policy(rows)  # Four exact keys fit the existing 2,048-byte STS limit.
    return {"catalogSha256": digest, "modelCount": 3, "objectCount": 4,
            "collisionObjectCount": 1, "bytes": PINNED_BYTES, "destination": DESTINATION,
            "batches": ["00"], "activation": "not requested"}, batches


def binding(plan, batch, request_id, source_commit, catalog_sha256):
    if (not isinstance(request_id, str)
            or re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", request_id) is None):
        raise AssetError("Invalid Corner Hotel request identifier")
    if not isinstance(source_commit, str) or re.fullmatch(r"[0-9a-f]{40}", source_commit) is None:
        raise AssetError("A full authorization source commit SHA is required")
    if catalog_sha256 != plan["catalogSha256"] or batch not in plan["batches"]:
        raise AssetError("Corner Hotel request does not pin the candidate catalog and batch")
    return {"format": "avensky-private-corner-hotel-ticket-v1", "catalogSha256": catalog_sha256,
            "requestId": request_id, "batch": batch, "sourceCommit": source_commit,
            "destination": DESTINATION}


def collision_payload(data, rows):
    """Check the private JSON envelope and its GLB identities after byte hashing.

    Exact digest/length checks own approval. This additional check prevents a
    source catalog or unrelated JSON file being mistaken for the runtime
    collision envelope; detailed geometry acceptance belongs to its validator.
    """
    try:
        def finite_constant(_):
            raise ValueError("non-finite")
        document = json.loads(data, object_pairs_hook=unique_object, parse_constant=finite_constant)
        if (not isinstance(document, dict) or set(document) != {"format", "version", "assets"}
                or document["format"] != COLLISION_FORMAT or type(document["version"]) is not int
                or document["version"] != 1 or not isinstance(document["assets"], list)
                or len(document["assets"]) != len(MODEL_IDS)):
            raise ValueError("envelope")
        references = {row["url"]: row for row in rows if row["url"].endswith(".glb")}
        seen = set()
        for asset in document["assets"]:
            if not isinstance(asset, dict) or asset.get("id") not in MODEL_IDS or asset["id"] in seen:
                raise ValueError("identity")
            seen.add(asset["id"])
            url = PREFIX + asset["id"] + ".glb"
            if asset.get("lods") != [{"lod": 0, "url": url, "sha256": references[url]["sha256"]}]:
                raise ValueError("revision")
            size = asset.get("size")
            if (not isinstance(size, list) or len(size) != 3
                    or not all(type(n) in (int, float) and math.isfinite(n) and n > 0 for n in size)):
                raise ValueError("size")
            meshes = asset.get("colliders")
            if not isinstance(meshes, list) or not 1 <= len(meshes) <= 512:
                raise ValueError("colliders")
            for mesh in meshes:
                if not isinstance(mesh, dict) or mesh.get("role") not in ("floor", "walls", "roof"):
                    raise ValueError("role")
                vertices, indices = mesh.get("vertices"), mesh.get("indices")
                if (not isinstance(vertices, list) or not 3 <= len(vertices) <= 200_000
                        or not isinstance(indices, list) or not 1 <= len(indices) <= 200_000):
                    raise ValueError("geometry")
                if any(not isinstance(v, list) or len(v) != 3
                       or not all(type(n) in (int, float) and math.isfinite(n) for n in v) for v in vertices):
                    raise ValueError("vertex")
                if any(not isinstance(face, list) or len(face) != 3
                       or not all(type(i) is int and 0 <= i < len(vertices) for i in face) for face in indices):
                    raise ValueError("index")
    except (ValueError, UnicodeError, TypeError, KeyError, RecursionError):
        raise AssetError("Invalid or unrelated Corner Hotel private collision payload") from None


def validate_sources(source, batches):
    rows = [row for group in batches.values() for row in group]
    paths = {}
    for row in rows:
        candidate = locate_asset(source, row["url"], row["sha256"])
        if candidate is None:
            raise AssetError("Missing Corner Hotel export: " + row["label"])
        verify_file(candidate, row["url"], (row["sha256"], row["size"]))
        if row["url"] == PREFIX + COLLISION_NAME:
            collision_payload(candidate.read_bytes(), rows)
        paths[row["sha256"]] = candidate
    return paths


def supplied_certificate(output):
    """Accept an independently supplied public recipient; never create a key."""
    encoded = os.environ.get("CORNER_HOTEL_RECIPIENT", "")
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


def validate_tickets(directory, key, plan, batches, request_id, source_commit, catalog_sha256):
    grants = {}
    for batch, rows in batches.items():
        expected = binding(plan, batch, request_id, source_commit, catalog_sha256)
        try:
            payload = open_ticket(key, directory / f"{batch}.cms")
        except (ValueError, UnicodeError, RecursionError):
            raise AssetError("Malformed Corner Hotel upload ticket") from None
        if (not isinstance(payload, dict) or set(payload) != {"binding", "grants"}
                or payload["binding"] != expected):
            raise AssetError("Corner Hotel ticket differs from this request, catalog, destination or source commit")
        validate_ticket(payload["grants"], rows)
        if set(grants) & set(payload["grants"]):
            raise AssetError("Duplicate Corner Hotel ticket destination")
        grants.update(payload["grants"])
    return grants


def send(source, tickets, key, receipt_path, request_id, source_commit, catalog_sha256, *, opener=None):
    plan, batches = load_plan()
    binding(plan, "00", request_id, source_commit, catalog_sha256)
    # Every local file and all sealed identities are checked before the first
    # connection. The sender does not generate or rewrite the collision object.
    paths = validate_sources(source, batches)
    grants = validate_tickets(tickets, key, plan, batches, request_id, source_commit, catalog_sha256)
    receipt = {"format": "avensky-private-corner-hotel-readback-v1", **plan,
               "requestId": request_id, "sourceCommit": source_commit,
               "verification": "full GET SHA-256 and exact byte count",
               "verifiedObjects": [], "complete": False}
    write_receipt(receipt_path, receipt)
    http = opener or build_opener(NoRedirect())
    for rows in batches.values():
        for row in rows:
            try:
                with paths[row["sha256"]].open("rb") as stream:
                    data = stream.read(row["size"] + 1)
                if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
                    raise AssetError("Corner Hotel export changed after preflight: " + row["label"])
                transfer(data, row, object_key(row), grants[object_key(row)], http)
            except Exception as exc:
                # SDK/transport messages can contain signed URLs. Only our
                # already-redacted validation errors may enter a public receipt.
                reason = str(exc) if isinstance(exc, AssetError) else type(exc).__name__
                receipt["unconfirmedObjects"] = [{"sha256": row["sha256"], "reason": reason}]
                write_receipt(receipt_path, receipt)
                raise AssetError("Corner Hotel publication is incomplete; retain the receipt and refresh matching tickets before retrying") from None
            receipt["verifiedObjects"].append({"url": row["url"], "key": object_key(row),
                "expectedBytes": row["size"], "observedBytes": row["size"],
                "expectedSha256": row["sha256"], "observedSha256": row["sha256"],
                "verifiedAt": datetime.now(timezone.utc).isoformat(), "verified": True})
            write_receipt(receipt_path, receipt)
            print("Verified full readback: " + row["label"], flush=True)
    receipt["complete"] = len(receipt["verifiedObjects"]) == plan["objectCount"]
    write_receipt(receipt_path, receipt)
    return receipt


def main(argv=None):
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
    args = cli.parse_args(argv)
    if args.action == "send":
        result = send(args.source, args.tickets, args.key, args.receipt, args.request_id,
                      args.source_commit, args.catalog_sha256)
        print(f"Verified {len(result['verifiedObjects'])} immutable private Corner Hotel objects; activation remains separate")
        return
    plan, batches = load_plan()
    if args.action == "plan":
        print(json.dumps(plan, separators=(",", ":")))
    elif args.action == "validate-local":
        validate_sources(args.source, batches)
        print(json.dumps({**plan, "localValidation": "GLB headers, private collision envelope, full SHA-256 and exact bytes",
                          "remoteUpload": False}))
    else:
        metadata = binding(plan, args.batch, args.request_id, args.source_commit, args.catalog_sha256)
        if args.action == "prepare":
            supplied_certificate(args.cert)
            print(policy(batches[args.batch]))
        else:
            check_certificate(args.cert)
            try:
                seal_batch(storage_client(), batches[args.batch], args.cert, args.output, metadata)
            except Exception:
                raise AssetError("Could not issue encrypted Corner Hotel grants") from None


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, ValueError, URLError, subprocess.SubprocessError) as exc:
        sys.exit(str(exc) if isinstance(exc, AssetError) else "Corner Hotel delivery failed: " + type(exc).__name__)
