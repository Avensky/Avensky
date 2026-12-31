#!/usr/bin/env python3
"""Read one cataloged Rook object in CI; never upload, activate, or retain its bytes."""

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import struct
import sys


ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = "frontend/scripts/staging-rook-character.json"
REQUEST_PATH = "scripts/assets/rook-storage-verification-request.json"
MODEL_URL = "/models/characters/male/rook/rook-dorian.v1.glb"
BUCKET = "caring-vegan"
REGION = "us-west-2"
MAX_ASSET_BYTES = 64 * 1024 * 1024
CHUNK_BYTES = 1024 * 1024


class VerificationError(Exception):
    """A fixed, public error code, without SDK messages or private input data."""


@dataclass(frozen=True)
class Release:
    sha256: str
    size: int

    @property
    def key(self):
        return f"staging/objects/{self.sha256}"


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def read_metadata(path, error_code):
    try:
        with path.open(encoding="utf-8") as source:
            contents = source.read(4097)
        if len(contents) > 4096:
            raise ValueError("metadata too large")
        return json.loads(contents, object_pairs_hook=unique_object)
    except (OSError, UnicodeError, ValueError, RecursionError):
        raise VerificationError(error_code) from None


def load_release(path):
    catalog = read_metadata(path, "invalid_rook_catalog")
    if not isinstance(catalog, dict) or set(catalog) != {MODEL_URL}:
        raise VerificationError("invalid_rook_catalog")
    row = catalog[MODEL_URL]
    if (not isinstance(row, dict) or set(row) != {"sha256", "size"}
            or not isinstance(row["sha256"], str)
            or re.fullmatch(r"[0-9a-f]{64}", row["sha256"]) is None
            or type(row["size"]) is not int
            or not 12 <= row["size"] <= MAX_ASSET_BYTES):
        raise VerificationError("invalid_rook_catalog")
    return Release(row["sha256"], row["size"])


def load_request(path):
    request = read_metadata(path, "invalid_verification_request")
    if (not isinstance(request, dict) or set(request) != {"requestId"}
            or not isinstance(request["requestId"], str)
            or re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", request["requestId"]) is None):
        raise VerificationError("invalid_verification_request")
    return request["requestId"]


def read_policy(release):
    return {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": "s3:GetObject",
        "Resource": f"arn:aws:s3:::{BUCKET}/{release.key}",
    }]}


def storage_client():
    # Import only in the real reader: policy preparation and mock tests need no SDK.
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3", region_name=REGION,
        endpoint_url=f"https://s3.{REGION}.amazonaws.com",
        config=Config(
            signature_version="s3v4", connect_timeout=5, read_timeout=20,
            retries={"mode": "standard", "total_max_attempts": 2},
            s3={"addressing_style": "virtual"},
        ),
    )


def get_error_code(error):
    # Do not stringify SDK exceptions: their messages can contain URLs or credentials.
    response = getattr(error, "response", None)
    if not isinstance(response, dict):
        return "storage_request_failed"
    details = response.get("Error")
    if not isinstance(details, dict):
        return "storage_request_failed"
    code = details.get("Code")
    if code in ("NoSuchKey", "NotFound", "404"):
        return "object_missing"
    if code in ("AccessDenied", "Forbidden", "403"):
        return "access_denied"
    return "storage_request_failed"


def verify_object(client, release, *, require_etag=False):
    result = {"status": "error", "found": None, "verified": False}
    body = None
    try:
        try:
            response = client.get_object(Bucket=BUCKET, Key=release.key)
        except Exception as error:
            code = get_error_code(error)
            result["errorCode"] = code
            if code == "object_missing":
                result.update(status="missing", found=False)
            return result

        result["found"] = True
        body = response.get("Body")
        metadata = response.get("ResponseMetadata", {})
        if (metadata.get("HTTPStatusCode") != 200 or "ContentRange" in response
                or "content-range" in metadata.get("HTTPHeaders", {})):
            raise VerificationError("incomplete_object_response")
        length = response.get("ContentLength")
        if type(length) is not int or length != release.size:
            raise VerificationError("content_length_mismatch")
        if body is None:
            raise VerificationError("missing_response_body")

        digest = hashlib.sha256()
        header = bytearray()
        size = 0
        while True:
            # A final one-byte read proves EOF. Never read beyond expected length + 1.
            limit = min(CHUNK_BYTES, release.size + 1 - size)
            chunk = body.read(limit)
            if not isinstance(chunk, bytes) or len(chunk) > limit:
                raise VerificationError("invalid_stream_response")
            if not chunk:
                break
            size += len(chunk)
            result["observed"] = {"size": size}
            digest.update(chunk)
            if len(header) < 12:
                header.extend(chunk[:12 - len(header)])
            if size > release.size:
                raise VerificationError("object_size_mismatch")

        result["observed"] = {"size": size, "sha256": digest.hexdigest()}
        if size != release.size:
            raise VerificationError("object_size_mismatch")
        if len(header) != 12:
            raise VerificationError("invalid_glb_header")
        magic, version, declared_length = struct.unpack("<4sII", header)
        if magic != b"glTF" or version != 2 or declared_length != size:
            raise VerificationError("invalid_glb_header")
        if digest.hexdigest() != release.sha256:
            raise VerificationError("object_sha256_mismatch")
        if require_etag:
            etag = response.get("ETag")
            if not isinstance(etag, str) or re.fullmatch(r'"[a-fA-F0-9]{32}(?:-[1-9][0-9]*)?"', etag) is None:
                raise VerificationError("invalid_object_etag")
            result["etag"] = etag
        result.update(status="verified", verified=True)
    except VerificationError as error:
        result["errorCode"] = str(error)
    except Exception:
        result["errorCode"] = "storage_read_failed"
    finally:
        if body is not None:
            try:
                body.close()
            except Exception:
                # A close failure cannot turn a failed read into successful verification.
                result.update(status="error", verified=False, errorCode="storage_close_failed")
    return result


def initial_receipt(commit, run_id):
    if (re.fullmatch(r"[0-9a-f]{40}", commit) is None
            or re.fullmatch(r"[0-9]{1,20}", run_id) is None):
        raise VerificationError("invalid_run_metadata")
    return {
        "schemaVersion": 1, "status": "error", "found": None, "verified": False,
        "errorCode": "verification_not_completed", "sourceCommit": commit,
        "workflowRunId": run_id, "asset": MODEL_URL, "catalog": CATALOG_PATH,
        "bucket": BUCKET, "region": REGION,
    }


def write_receipt(path, receipt):
    receipt["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path.write_text(json.dumps(receipt, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def main(argv=None, client_factory=storage_client):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "verify"))
    parser.add_argument("--receipt", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--run-id", required=True)
    args = parser.parse_args(argv)
    receipt = {"schemaVersion": 1, "status": "error", "found": None, "verified": False}
    try:
        receipt = initial_receipt(args.commit, args.run_id)
        release = load_release(ROOT / CATALOG_PATH)
        receipt.update(key=release.key, expected={"sha256": release.sha256, "size": release.size})
        receipt["requestId"] = load_request(ROOT / REQUEST_PATH)
        # Keep a failure receipt even if SDK installation or AWS authorization later fails.
        write_receipt(args.receipt, receipt)
        if args.command == "prepare":
            print(json.dumps(read_policy(release), separators=(",", ":")))
            return 0
        try:
            client = client_factory()
        except Exception:
            raise VerificationError("storage_client_unavailable") from None
        receipt.pop("errorCode")
        receipt.update(verify_object(client, release))
    except VerificationError as error:
        receipt["errorCode"] = str(error)
    except Exception:
        receipt["errorCode"] = "verification_setup_failed"
    try:
        write_receipt(args.receipt, receipt)
    except OSError:
        print("Cannot write the verification receipt", file=sys.stderr)
        return 1
    print(json.dumps(receipt, sort_keys=True))
    if receipt["verified"]:
        return 0
    return 2 if receipt["status"] == "missing" else 1


if __name__ == "__main__":
    raise SystemExit(main())
