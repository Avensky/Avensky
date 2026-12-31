"""Seed the two regional pilot digest keys from their existing pinned LFS sources."""
import argparse
from dataclasses import dataclass, field
import hashlib
import json

import regional_payload_delivery as regional


@dataclass(frozen=True)
class ModelSource(regional.ModelDependency):
    data: bytes = field(repr=False)

    @property
    def key(self):
        return f"staging/objects/{self.sha256}"


def sources(root=regional.ROOT):
    models = []
    for row in regional.load_dependencies(root):
        path = root / "frontend/public" / row.url.lstrip("/")
        with path.open("rb") as source:
            data = source.read(row.size + 1)
        if len(data) != row.size or hashlib.sha256(data).hexdigest() != row.sha256:
            raise regional.VerificationError("unverified_lfs_source")
        regional.validate_glb(data)
        models.append(ModelSource(**row.metadata(), data=data))
    if len(models) != 2:
        raise regional.VerificationError("unexpected_repair_scope")
    return models


def session_policy(models):
    resources = [f"arn:aws:s3:::{regional.BUCKET}/{m.key}" for m in models]
    return {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Action": "s3:GetObject", "Resource": resources},
        {"Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"],
         "Resource": resources, "Condition": {"StringEquals": {
             "s3:x-amz-acl": "bucket-owner-full-control"}}},
    ]}


def restore(client, models):
    for model in models:
        # The shared conditional uploader also requires a full matching GET on 412.
        result = regional.publish_object(client, model)
        state = "created" if result["created"] else "already present"
        print(f"{model.asset} {state}, verified {model.size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["prepare", "restore"])
    args = parser.parse_args()
    checked = sources()
    if args.mode == "prepare":
        print(json.dumps(session_policy(checked), separators=(",", ":")))
    else:
        restore(regional.storage_client(), checked)
