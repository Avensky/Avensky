#!/usr/bin/env python3
"""Verify the approved Rook upload, conditionally copy it, and read back both copies."""

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import re
import sys

import verify_rook_storage as verifier


ROOT = Path(__file__).resolve().parents[2]
PLAN_PATH = "scripts/assets/rook-storage-organization-plan.json"
REGISTRY_PATH = "frontend/scripts/staging-private-asset-catalogs.json"
PENDING_CATALOG_PATH = "frontend/scripts/pending-rook-character.json"
ACTIVE_CATALOG_PATH = "frontend/scripts/staging-rook-character.json"
SOURCE_PREFIX = "staging/objects/Avensky_Rook_Storage_Upload_v1/objects/"
OWNER_ACL = "bucket-owner-full-control"
BUCKET = verifier.BUCKET
REGION = verifier.REGION
MODEL_URL = verifier.MODEL_URL
OrganizationError = verifier.VerificationError


@dataclass(frozen=True)
class Plan:
    release: verifier.Release
    catalog: str
    request_id: str

    @property
    def source_key(self):
        return SOURCE_PREFIX + self.release.sha256

    @property
    def destination_keys(self):
        return (self.release.key,
                f"staging/objects/characters/rook/rook-dorian--{self.release.sha256[:12]}.glb")


def load_plan(root):
    registry = verifier.read_metadata(root / REGISTRY_PATH, "invalid_catalog_registry")
    if (not isinstance(registry, list) or not all(isinstance(path, str) for path in registry)
            or len(set(registry)) != len(registry) or PENDING_CATALOG_PATH in registry):
        raise OrganizationError("invalid_catalog_registry")
    # An active registration must never silently fall back to the pending release.
    catalog = ACTIVE_CATALOG_PATH if ACTIVE_CATALOG_PATH in registry else PENDING_CATALOG_PATH
    try:
        release = verifier.load_release(root / catalog)
    except verifier.VerificationError:
        raise OrganizationError("invalid_rook_catalog") from None
    metadata = verifier.read_metadata(root / PLAN_PATH, "invalid_organization_plan")
    if (not isinstance(metadata, dict) or type(metadata.get("schemaVersion")) is not int
            or type(metadata.get("size")) is not int
            or not isinstance(metadata.get("requestId"), str)
            or re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", metadata["requestId"]) is None):
        raise OrganizationError("invalid_organization_plan")
    plan = Plan(release, catalog, metadata["requestId"])
    expected = {
        "schemaVersion": 1, "requestId": plan.request_id, "asset": MODEL_URL,
        "bucket": BUCKET, "region": REGION, "sha256": release.sha256, "size": release.size,
        "sourceKey": plan.source_key, "destinationKeys": list(plan.destination_keys),
    }
    if metadata != expected:
        raise OrganizationError("invalid_organization_plan")
    return plan


def organization_policy(plan):
    destinations = [f"arn:aws:s3:::{BUCKET}/{key}" for key in plan.destination_keys]
    return {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Action": "s3:GetObject",
         "Resource": [f"arn:aws:s3:::{BUCKET}/{plan.source_key}", *destinations]},
        {"Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"],
         "Resource": destinations,
         "Condition": {"StringEquals": {"s3:x-amz-acl": OWNER_ACL}}},
    ]}


class ExactKeyReader:
    """Use the existing full-stream verifier without widening its storage interface."""

    def __init__(self, client, plan, key):
        if key not in (plan.source_key, *plan.destination_keys):
            raise OrganizationError("unapproved_object_key")
        self.client = client
        self.release = plan.release
        self.key = key
        self.etag = None

    def get_object(self, **kwargs):
        if kwargs != {"Bucket": BUCKET, "Key": self.release.key}:
            raise OrganizationError("unapproved_object_request")
        response = self.client.get_object(Bucket=BUCKET, Key=self.key)
        self.etag = response.get("ETag")
        return response


def verify_key(client, plan, key):
    reader = ExactKeyReader(client, plan, key)
    result = verifier.verify_object(reader, plan.release)
    return result, reader.etag


def precondition_failed(error):
    response = getattr(error, "response", None)
    if not isinstance(response, dict):
        return False
    metadata = response.get("ResponseMetadata")
    details = response.get("Error")
    return ((isinstance(metadata, dict) and metadata.get("HTTPStatusCode") == 412)
            or (isinstance(details, dict) and details.get("Code") in ("PreconditionFailed", "412")))


def organize(client, plan, receipt):
    destinations = receipt.get("destinations")
    if (not isinstance(destinations, list) or not all(isinstance(row, dict) for row in destinations)
            or [row.get("key") for row in destinations] != list(plan.destination_keys)):
        raise OrganizationError("invalid_destination_receipt")
    source, etag = verify_key(client, plan, plan.source_key)
    receipt["source"].update(source)
    if not source["verified"]:
        receipt["errorCode"] = "source_verification_failed"
        return
    # This tag comes from the exact complete GET above, never from a separate HEAD.
    if not isinstance(etag, str) or re.fullmatch(r'"[a-f0-9]{32}(?:-[1-9][0-9]*)?"', etag) is None:
        receipt["errorCode"] = "invalid_verified_source_etag"
        return
    receipt["source"]["etag"] = etag
    for destination in destinations:
        try:
            client.copy_object(
                Bucket=BUCKET, Key=destination["key"],
                CopySource={"Bucket": BUCKET, "Key": plan.source_key},
                CopySourceIfMatch=etag, IfNoneMatch="*", ACL=OWNER_ACL,
                ChecksumAlgorithm="SHA256", ContentType="model/gltf-binary",
                MetadataDirective="REPLACE", TaggingDirective="REPLACE",
                AnnotationDirective="EXCLUDE",
            )
            destination["copyOutcome"] = "created"
        except Exception as error:
            if not precondition_failed(error):
                destination.update(status="error", errorCode=verifier.get_error_code(error),
                                   copyOutcome="failed")
                receipt["errorCode"] = "destination_copy_failed"
                return
            # 412 can mean either source changed or destination exists. Only a full
            # matching destination readback is sufficient; never infer success here.
            destination["copyOutcome"] = "precondition_failed"
        result, _ = verify_key(client, plan, destination["key"])
        destination.update(result)
        if not result["verified"]:
            receipt["errorCode"] = "destination_verification_failed"
            return
    receipt.update(status="verified", verified=True)
    receipt.pop("errorCode", None)


def initial_receipt(commit, run_id):
    if (re.fullmatch(r"[0-9a-f]{40}", commit) is None
            or re.fullmatch(r"[0-9]{1,20}", run_id) is None):
        raise OrganizationError("invalid_run_metadata")
    return {
        "schemaVersion": 1, "status": "error", "verified": False,
        "errorCode": "organization_not_completed", "sourceCommit": commit,
        "workflowRunId": run_id, "asset": MODEL_URL, "plan": PLAN_PATH,
        "bucket": BUCKET, "region": REGION,
    }


def main(argv=None, client_factory=verifier.storage_client):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "organize"))
    parser.add_argument("--receipt", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--run-id", required=True)
    args = parser.parse_args(argv)
    receipt = {"schemaVersion": 1, "status": "error", "verified": False}
    try:
        receipt = initial_receipt(args.commit, args.run_id)
        plan = load_plan(ROOT)
        receipt.update(catalog=plan.catalog, requestId=plan.request_id,
                       expected={"size": plan.release.size, "sha256": plan.release.sha256},
                       source={"key": plan.source_key, "verified": False, "found": None},
                       destinations=[{"key": key, "verified": False, "found": None,
                                      "copyOutcome": "not_attempted"}
                                     for key in plan.destination_keys])
        # Leave explicit failure evidence if installation, authorization, or execution fails later.
        verifier.write_receipt(args.receipt, receipt)
        if args.command == "prepare":
            print(json.dumps(organization_policy(plan), separators=(",", ":")))
            return 0
        try:
            client = client_factory()
        except Exception:
            raise OrganizationError("storage_client_unavailable") from None
        organize(client, plan, receipt)
    except OrganizationError as error:
        receipt["errorCode"] = str(error)
    except Exception:
        receipt["errorCode"] = "organization_setup_failed"
    try:
        verifier.write_receipt(args.receipt, receipt)
    except OSError:
        print("Cannot write the organization receipt", file=sys.stderr)
        return 1
    print(json.dumps(receipt, sort_keys=True))
    return 0 if receipt["verified"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
