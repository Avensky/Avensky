#!/usr/bin/env python3
"""Verify a published mall receipt and read its exact private collision for native CI."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

from verify_rook_storage import (BUCKET, Release, VerificationError, get_error_code,
                                 read_policy, storage_client, unique_object, write_receipt)

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-shopping-mall.json"
DESCRIPTOR = ROOT / "avenlab-server/src/assets/models/shopping-mall.json"
PUBLICATION = ROOT / "docs/assets/shopping-mall-publication.json"
PREFIX = "/models/world/shopping-mall/"
MAX_COLLISION = 64 * 1024 * 1024
HASH = re.compile(r"[0-9a-f]{64}\Z")


def metadata(path):
    try:
        with path.open(encoding="utf-8") as source:
            data = source.read(1024 * 1024 + 1)
        if len(data) > 1024 * 1024:
            raise ValueError("metadata size")
        return json.loads(data, object_pairs_hook=unique_object)
    except (OSError, UnicodeError, ValueError, RecursionError):
        raise VerificationError("invalid_mall_publication_metadata") from None


def identity(row):
    if (not isinstance(row, dict) or not isinstance(row.get("url"), str)
            or not re.fullmatch(re.escape(PREFIX) + r"[a-z0-9._-]+\.(?:glb|bin|jpg|jpeg|png|webp|avif|ktx2)", row["url"])
            or not isinstance(row.get("sha256"), str) or not HASH.fullmatch(row["sha256"])
            or type(row.get("size")) is not int or not 0 < row["size"] <= 128 * 1024 * 1024):
        raise VerificationError("invalid_mall_object_identity")
    return row["url"], (row["sha256"], row["size"])


def published_collision(catalog_path=CATALOG, descriptor_path=DESCRIPTOR, publication_path=PUBLICATION):
    rows = metadata(catalog_path)
    if not isinstance(rows, list) or not 1 <= len(rows) <= 1024:
        raise VerificationError("invalid_mall_catalog")
    approved = {}
    for row in rows:
        url, expected = identity(row)
        if url in approved:
            raise VerificationError("duplicate_mall_catalog_path")
        approved[url] = expected
    publication = metadata(publication_path)
    if (not isinstance(publication, dict) or publication.get("schemaVersion") != 1
            or publication.get("collection") != "shopping-mall" or publication.get("status") != "verified"
            or publication.get("verified") is not True or not isinstance(publication.get("objects"), list)
            or len(publication["objects"]) != len(approved)):
        raise VerificationError("mall_publication_not_verified")
    received = {}
    for row in publication["objects"]:
        url, observed = identity(row)
        if (url in received or row.get("verified") is not True
                or row.get("key") != "staging/objects/" + observed[0]):
            raise VerificationError("invalid_mall_publication_object")
        received[url] = observed
    if received != approved:
        raise VerificationError("mall_publication_revision_mismatch")
    descriptor = metadata(descriptor_path)
    if (not isinstance(descriptor, dict) or descriptor.get("format") != "avensky-shopping-mall-catalog"
            or descriptor.get("version") != 1 or type(descriptor.get("ready")) is not bool
            or not isinstance(descriptor.get("assets"), list) or len(descriptor["assets"]) != 1
            or not isinstance(descriptor["assets"][0], dict)
            or descriptor["assets"][0].get("id") != "shopping-mall-galleria"):
        raise VerificationError("invalid_mall_descriptor")
    url, expected = identity(descriptor.get("collision"))
    if not url.endswith(".bin") or expected[1] > MAX_COLLISION or approved.get(url) != expected:
        raise VerificationError("mall_collision_revision_mismatch")
    return Release(*expected)


def download_collision(client, release, output):
    if output.exists() or output.is_symlink():
        raise VerificationError("private_output_already_exists")
    body = None
    temporary = None
    try:
        try:
            response = client.get_object(Bucket=BUCKET, Key=release.key)
        except Exception as error:
            raise VerificationError(get_error_code(error)) from None
        body = response.get("Body")
        details = response.get("ResponseMetadata", {})
        if (details.get("HTTPStatusCode") != 200 or "ContentRange" in response
                or "content-range" in details.get("HTTPHeaders", {})):
            raise VerificationError("incomplete_collision_response")
        if type(response.get("ContentLength")) is not int or response["ContentLength"] != release.size:
            raise VerificationError("collision_content_length_mismatch")
        if body is None:
            raise VerificationError("missing_collision_body")
        digest = hashlib.sha256()
        size = 0
        with tempfile.NamedTemporaryFile(prefix=".mall-native-", dir=output.parent, delete=False) as destination:
            temporary = Path(destination.name)
            while True:
                limit = min(1024 * 1024, release.size + 1 - size)
                try:
                    block = body.read(limit)
                except Exception:
                    raise VerificationError("collision_read_failed") from None
                if not isinstance(block, bytes) or len(block) > limit:
                    raise VerificationError("invalid_collision_stream")
                if not block:
                    break
                size += len(block)
                if size > release.size:
                    raise VerificationError("collision_size_mismatch")
                digest.update(block)
                destination.write(block)
            if size != release.size or digest.hexdigest() != release.sha256:
                raise VerificationError("collision_digest_mismatch")
            destination.flush()
            os.fsync(destination.fileno())
        try:
            body.close()
        except Exception:
            raise VerificationError("collision_close_failed") from None
        body = None
        os.replace(temporary, output)
        return {"size": size, "sha256": digest.hexdigest()}
    finally:
        if body is not None:
            try:
                body.close()
            except Exception:
                pass
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "download"))
    parser.add_argument("--output", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--commit")
    parser.add_argument("--run-id")
    args = parser.parse_args(argv)
    report = {"schemaVersion": 1, "collection": "shopping-mall-native", "status": "error", "verified": False}
    try:
        release = published_collision()
        if args.command == "prepare":
            print(json.dumps(read_policy(release), separators=(",", ":")))
            return 0
        if (args.output is None or args.report is None or not re.fullmatch(r"[0-9a-f]{40}", args.commit or "")
                or not re.fullmatch(r"[0-9]{1,20}", args.run_id or "")):
            raise VerificationError("invalid_native_verification_arguments")
        report.update(sourceCommit=args.commit, workflowRunId=args.run_id,
                      expected={"sha256": release.sha256, "size": release.size})
        try:
            client = storage_client()
        except Exception:
            raise VerificationError("storage_client_unavailable") from None
        observed = download_collision(client, release, args.output)
        report.update(status="verified", verified=True, observed=observed)
        write_receipt(args.report, report)
        print("Verified the exact private mall collision for native replay.")
        return 0
    except VerificationError as error:
        report["errorCode"] = str(error)
    except Exception:
        report["errorCode"] = "native_collision_verification_failed"
    if args.report:
        write_receipt(args.report, report)
    print(report["errorCode"], file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
