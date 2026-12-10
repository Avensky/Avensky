#!/usr/bin/env python3
"""Publish only the two public regional fixture payloads and verify complete GETs.

The main-branch workflow runs the deterministic source generator before prepare.
This sender binds those committed bytes to the fixed catalog and map descriptors;
it cannot publish arbitrary paths, buckets, editor drafts, or commercial assets.
"""

import argparse
import base64
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import sys

from verify_rook_storage import (
    BUCKET, REGION, VerificationError, get_error_code, storage_client,
    unique_object, write_receipt,
)

ROOT = Path(__file__).resolve().parents[2]
CATALOG = "frontend/scripts/staging-regional-payloads.json"
FIXTURE = "frontend/tests/fixtures/regional-remote-contract.json"
PAYLOADS = "frontend/tests/fixtures/regional-payloads"
WORLD = "avensky-u4-pilot"
MAP = "road_precision"
SECTORS = {"u4-west", "u4-east"}
MAX_BYTES = 8 * 1024 * 1024


@dataclass(frozen=True)
class Payload:
    sector: str
    url: str
    sha256: str
    size: int
    data: bytes

    @property
    def key(self):
        return f"staging/objects/{self.sha256}"

    def metadata(self):
        return {"sector": self.sector, "url": self.url,
                "sha256": self.sha256, "size": self.size}


def read_json(path, limit):
    try:
        with path.open("rb") as source:
            data = source.read(limit + 1)
        if len(data) > limit:
            raise ValueError("too large")
        return json.loads(data, object_pairs_hook=unique_object)
    except (OSError, UnicodeError, ValueError, RecursionError):
        raise VerificationError("invalid_metadata") from None


def load_payloads(root=ROOT):
    catalog = read_json(root / CATALOG, 4096)
    document = read_json(root / FIXTURE, MAX_BYTES)
    manifest = document.get("regional_manifest", {}) if isinstance(document, dict) else {}
    sectors = manifest.get("sectors", [])
    if (not isinstance(catalog, list) or len(catalog) != 2
            or document.get("map_id") != MAP or manifest.get("world_id") != WORLD
            or manifest.get("version") != 2 or not isinstance(sectors, list)
            or len(sectors) != 2 or {s.get("id") for s in sectors} != SECTORS):
        raise VerificationError("invalid_fixed_fixture")
    descriptors = {s["id"]: s for s in sectors}
    result = []
    payload_root = (root / PAYLOADS).resolve(strict=True)
    for row in catalog:
        if (not isinstance(row, dict) or set(row) != {"url", "sha256", "size"}
                or not isinstance(row["sha256"], str)
                or re.fullmatch(r"[a-f0-9]{64}", row["sha256"]) is None
                or type(row["size"]) is not int or not 0 < row["size"] <= MAX_BYTES
                or not isinstance(row["url"], str)):
            raise VerificationError("invalid_payload_catalog")
        match = re.fullmatch(
            rf"/models/regional/{WORLD}/(u4-west|u4-east)\.([a-f0-9]{{64}})\.bin", row["url"])
        if match is None or match[2] != row["sha256"]:
            raise VerificationError("invalid_payload_url")
        sector = descriptors[match[1]]
        if sector.get("payload") != {"format": "avensky-regional-sector", "version": 1, **row}:
            raise VerificationError("descriptor_catalog_mismatch")
        path = (payload_root / row["url"].rsplit("/", 1)[1]).resolve(strict=True)
        if path.parent != payload_root or not path.is_file():
            raise VerificationError("payload_path_escape")
        with path.open("rb") as source:
            data = source.read(row["size"] + 1)
        if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise VerificationError("local_payload_mismatch")
        try:
            envelope = json.loads(data, object_pairs_hook=unique_object)
        except (ValueError, UnicodeError, RecursionError):
            raise VerificationError("invalid_payload_envelope") from None
        if (not isinstance(envelope, dict) or set(envelope) != {
                "format", "version", "world_id", "map_id", "sector_id", "source_hash", "input_hash", "objects"}
                or envelope["format"] != "avensky-regional-sector" or envelope["version"] != 1
                or envelope["world_id"] != WORLD or envelope["map_id"] != MAP
                or envelope["sector_id"] != sector["id"]
                or envelope["source_hash"] != manifest.get("source_hash")
                or envelope["input_hash"] != sector.get("source_hash")
                or not isinstance(envelope["objects"], list)):
            raise VerificationError("invalid_payload_envelope")
        object_ids = [o.get("id") for o in envelope["objects"] if isinstance(o, dict)]
        expected_ids = sector["object_ids"] + sector["dependencies"]
        if len(object_ids) != len(envelope["objects"]) or sorted(object_ids) != sorted(expected_ids):
            raise VerificationError("payload_membership_mismatch")
        result.append(Payload(sector["id"], row["url"], row["sha256"], row["size"], data))
    if {p.sector for p in result} != SECTORS:
        raise VerificationError("duplicate_payload_sector")
    return sorted(result, key=lambda p: p.sector)


def session_policy(payloads):
    return {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"],
        "Resource": [f"arn:aws:s3:::{BUCKET}/{p.key}" for p in payloads],
    }]}


def publish_object(client, payload):
    """A failed condition means an existing immutable object, never overwrite it."""
    created = False
    try:
        response = client.put_object(
            Bucket=BUCKET, Key=payload.key, Body=payload.data, IfNoneMatch="*",
            ACL="bucket-owner-full-control", ContentType="application/octet-stream",
            ChecksumAlgorithm="SHA256",
            ChecksumSHA256=base64.b64encode(bytes.fromhex(payload.sha256)).decode("ascii"),
        )
        if response.get("ResponseMetadata", {}).get("HTTPStatusCode") != 200:
            raise VerificationError("incomplete_put_response")
        created = True
    except VerificationError:
        raise
    except Exception as error:
        details = getattr(error, "response", {})
        code = details.get("Error", {}).get("Code") if isinstance(details, dict) else None
        if code not in ("PreconditionFailed", "412"):
            raise VerificationError(get_error_code(error)) from None

    body = None
    try:
        try:
            response = client.get_object(Bucket=BUCKET, Key=payload.key)
        except Exception as error:
            raise VerificationError(get_error_code(error)) from None
        body = response.get("Body")
        metadata = response.get("ResponseMetadata", {})
        if (metadata.get("HTTPStatusCode") != 200 or "ContentRange" in response
                or "content-range" in metadata.get("HTTPHeaders", {})):
            raise VerificationError("incomplete_object_response")
        # The serving gateway rejects encoded immutable objects. A correct hash
        # alone must not activate bytes whose storage metadata makes them unusable.
        if "ContentEncoding" in response or "content-encoding" in metadata.get("HTTPHeaders", {}):
            raise VerificationError("encoded_object_response")
        if type(response.get("ContentLength")) is not int or response["ContentLength"] != payload.size:
            raise VerificationError("content_length_mismatch")
        if body is None:
            raise VerificationError("missing_response_body")
        digest, size = hashlib.sha256(), 0
        while True:
            limit = min(64 * 1024, payload.size + 1 - size)
            chunk = body.read(limit)
            if not isinstance(chunk, bytes) or len(chunk) > limit:
                raise VerificationError("invalid_stream_response")
            if not chunk:
                break
            size += len(chunk)
            if size > payload.size:
                raise VerificationError("object_size_mismatch")
            digest.update(chunk)
        if size != payload.size:
            raise VerificationError("object_size_mismatch")
        if digest.hexdigest() != payload.sha256:
            raise VerificationError("object_sha256_mismatch")
    except VerificationError:
        raise
    except Exception:
        raise VerificationError("storage_read_failed") from None
    finally:
        if body is not None:
            try:
                body.close()
            except Exception:
                raise VerificationError("storage_close_failed") from None
    return {**payload.metadata(), "verified": True, "created": created,
            "observed": {"sha256": digest.hexdigest(), "size": size}}


def initial_receipt(commit, run_id, payloads):
    if re.fullmatch(r"[a-f0-9]{40}", commit) is None or re.fullmatch(r"[0-9]{1,20}", run_id) is None:
        raise VerificationError("invalid_run_metadata")
    return {"schemaVersion": 1, "verified": False, "status": "error",
            "errorCode": "publication_not_completed", "sourceCommit": commit,
            "workflowRunId": run_id, "catalog": CATALOG, "fixture": FIXTURE,
            "bucket": BUCKET, "region": REGION,
            "payloads": [{**p.metadata(), "verified": False} for p in payloads]}


def check_receipt(receipt, payloads, commit, run_id, bundle, release):
    expected = initial_receipt(commit, run_id, payloads)
    if (not isinstance(receipt, dict) or receipt.get("verified") is not True
            or receipt.get("status") != "verified"
            or any(receipt.get(k) != expected[k] for k in (
                "schemaVersion", "sourceCommit", "workflowRunId", "catalog", "fixture", "bucket", "region"))
            or not isinstance(receipt.get("payloads"), list) or len(receipt["payloads"]) != len(payloads)):
        raise VerificationError("unverified_publication_receipt")
    for row, payload in zip(receipt["payloads"], payloads):
        if (not isinstance(row, dict) or row.get("verified") is not True
                or any(row.get(k) != v for k, v in payload.metadata().items())
                or row.get("observed") != {"sha256": payload.sha256, "size": payload.size}):
            raise VerificationError("payload_receipt_mismatch")
    if (not isinstance(bundle, dict) or bundle.get("environment") != "staging"
            or bundle.get("commit") != commit or not isinstance(release, dict)
            or release.get("environment") != "staging" or release.get("version") != 1
            or not isinstance(release.get("id"), str) or bundle.get("assetRelease") != release["id"]
            or not isinstance(release.get("assets"), dict)):
        raise VerificationError("staging_bundle_mismatch")
    for payload in payloads:
        if release["assets"].get(payload.url) != {"sha256": payload.sha256, "size": payload.size}:
            raise VerificationError("staging_catalog_mismatch")


def main(argv=None, client_factory=storage_client):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "publish", "check-receipt"))
    parser.add_argument("--receipt", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--asset-release", type=Path)
    args = parser.parse_args(argv)
    receipt = {"schemaVersion": 1, "status": "error", "verified": False}
    try:
        payloads = load_payloads(ROOT)
        receipt = initial_receipt(args.commit, args.run_id, payloads)
        if args.command == "check-receipt":
            if args.bundle is None or args.asset_release is None:
                raise VerificationError("missing_bundle_metadata")
            check_receipt(read_json(args.receipt, 16 * 1024), payloads, args.commit, args.run_id,
                          read_json(args.bundle, 16 * 1024), read_json(args.asset_release, 16 * MAX_BYTES))
            print("Verified regional payload receipt matches this staging bundle")
            return 0
        write_receipt(args.receipt, receipt)
        if args.command == "prepare":
            print(json.dumps(session_policy(payloads), separators=(",", ":")))
            return 0
        try:
            client = client_factory()
        except Exception:
            raise VerificationError("storage_client_unavailable") from None
        for index, payload in enumerate(payloads):
            receipt["payloads"][index] = publish_object(client, payload)
            write_receipt(args.receipt, receipt)
        receipt.pop("errorCode")
        receipt.update(status="verified", verified=True)
    except VerificationError as error:
        receipt["errorCode"] = str(error)
    except Exception:
        receipt["errorCode"] = "publication_setup_failed"
    if args.command == "check-receipt":
        print(receipt["errorCode"], file=sys.stderr)
        return 1
    try:
        write_receipt(args.receipt, receipt)
    except OSError:
        print("Cannot write the publication receipt", file=sys.stderr)
        return 1
    print(json.dumps(receipt, sort_keys=True))
    return 0 if receipt["verified"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
