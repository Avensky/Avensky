"""Digest-pinned private Mini GLB derivation. Only manual runs may publish."""
import base64
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

BUCKET = "caring-vegan"
SOURCE_SHA = "b4bf7b1a364ce35d1f538b427bdb861935609afad01ac7704b00c6668098d93d"
SOURCE_BYTES = 15968192
IMAGE_SHA = "55a9b55306c40675fd99ed2d35aef88f89cadb63a604e80d1978611c33518145"
SOURCE_KEY = f"staging/objects/{SOURCE_SHA}"
ROOT = Path(__file__).resolve().parents[2]
DERIVER = ROOT / "frontend/scripts/derive-exact-glb-image.mjs"

def require(ok, message):
    if not ok:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def checksum(sha):
    return base64.b64encode(bytes.fromhex(sha)).decode("ascii")

def parse_size(value):
    require(re.fullmatch(r"[1-9][0-9]*", value or "") is not None, "invalid size")
    require(len(str(value)) <= 9, "size too large")
    return int(value)

@dataclass(frozen=True)
class Plan:
    mode: str
    source_sha: str
    source_bytes: int
    derived_sha: str = ""
    derived_bytes: int = 0

    @property
    def destination(self):
        return f"staging/objects/{self.derived_sha}" if self.mode == "publish" else None

    @classmethod
    def from_env(cls, env):
        mode = env.get("DERIVE_MODE", "")
        require(mode in {"dry-run", "publish"}, "explicit mode required")
        source_sha = env.get("DERIVE_SOURCE_SHA", "")
        source_size = parse_size(env.get("DERIVE_SOURCE_BYTES", ""))
        require(source_sha == SOURCE_SHA and source_size == SOURCE_BYTES, "unapproved source")
        sha = env.get("DERIVE_EXPECTED_SHA", "")
        size = env.get("DERIVE_EXPECTED_BYTES", "")
        if mode == "dry-run":
            require(not sha and not size, "dry-run must not specify destination")
            return cls(mode, source_sha, source_size)
        require(re.fullmatch(r"[a-f0-9]{64}", sha) is not None and sha != SOURCE_SHA, "derived digest required")
        n = parse_size(size)
        require(0 < n < SOURCE_BYTES, "derived size must be smaller than source")
        return cls(mode, source_sha, source_size, sha, n)

def session_policy(plan):
    def arn(key):
        return f"arn:aws:s3:::{BUCKET}/{key}"
    statements = [{"Effect": "Allow", "Action": "s3:GetObject", "Resource": arn(SOURCE_KEY)}]
    if plan.mode == "publish":
        statements.append({"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"], "Resource": arn(plan.destination)})
    return {"Version": "2012-10-17", "Statement": statements}

def stream_verified(client, key, size, sha, destination=None):
    response = client.get_object(Bucket=BUCKET, Key=key, ChecksumMode="ENABLED")
    require(response.get("ContentLength") == size, "remote size mismatch")
    if response.get("ChecksumSHA256"):
        require(response["ChecksumSHA256"] == checksum(sha), "remote checksum mismatch")
    h = hashlib.sha256()
    count = 0
    # Only the source is persisted, in the exclusive temporary runner directory.
    body = response["Body"]
    output = None
    try:
        if destination is not None:
            output = destination.open("xb")
        for chunk in body.iter_chunks(chunk_size=1024 * 1024):
            count += len(chunk)
            require(count <= size, "source too large")
            h.update(chunk)
            if output is not None:
                output.write(chunk)
        require(count == size and h.hexdigest() == sha, "remote byte verification failed")
    finally:
        body.close()
        if output is not None:
            output.close()

def validate_derived(plan, raw, report):
    actual_sha = digest(raw)
    actual_size = len(raw)
    require(0 < actual_size < plan.source_bytes, "no actual saving")
    expected = {
        "sourceSha256": plan.source_sha,
        "derivedSha256": actual_sha,
        "imageSha256": IMAGE_SHA,
        "canonicalImage": 2,
        "duplicateImage": 4,
        "imageMime": "image/jpeg",
        "sourceBytes": plan.source_bytes,
        "derivedBytes": actual_size,
        "removedBinBytes": 388764,
        "bytesSaved": plan.source_bytes - actual_size,
        "originalBufferViews": 184,
        "derivedBufferViews": 183,
    }
    require(all(report.get(k) == v for k, v in expected.items()), "invalid derivation receipt")
    if plan.mode == "publish":
        require(actual_sha == plan.derived_sha and actual_size == plan.derived_bytes, "unexpected derived digest or size")
    return expected

def upload_verified(client, plan, raw, report):
    require(plan.mode == "publish", "dry-run cannot write")
    receipt = validate_derived(plan, raw, report)
    destination = plan.destination
    require(destination != SOURCE_KEY, "source mutation refused")
    # Never read/write an arbitrary key. Exact session scope, no list, no wildcard,
    # and an atomic create-only precondition. Any exception stops, no retry.
    client.put_object(
        Bucket=BUCKET, Key=destination, Body=raw, IfNoneMatch="*",
        ACL="bucket-owner-full-control", ServerSideEncryption="AES256",
        ContentType="model/gltf-binary", ChecksumAlgorithm="SHA256",
        ChecksumSHA256=checksum(plan.derived_sha),
        Metadata={"sha256": plan.derived_sha, "derived-from": plan.source_sha,
                  "derivation": "exact-embedded-image-dedup-v1", "source-image-ids": "2,4"},
    )
    head = client.head_object(Bucket=BUCKET, Key=destination, ChecksumMode="ENABLED")
    require(head.get("ContentLength") == plan.derived_bytes and
            head.get("ChecksumSHA256") == checksum(plan.derived_sha) and
            head.get("ServerSideEncryption") == "AES256" and
            head.get("Metadata", {}).get("derived-from") == plan.source_sha, "destination HEAD verification failed")
    stream_verified(client, destination, plan.derived_bytes, plan.derived_sha)
    receipt["published"] = True
    receipt["readbackVerified"] = True
    return receipt

def run(plan):
    import boto3
    # Workspace is temporary and private; no upload-artifact, cache, or Git writes.
    client = boto3.client("s3", region_name="us-west-2")
    with tempfile.TemporaryDirectory(prefix="mini-derive-", dir=os.environ.get("RUNNER_TEMP")) as scratch:
        work = Path(scratch)
        source = work / "source.glb"
        output = work / "derived.glb"
        stream_verified(client, SOURCE_KEY, plan.source_bytes, plan.source_sha, source)
        # The deterministic GLB process does not receive AWS credentials or OIDC.
        process = subprocess.run(
            ["node", str(DERIVER), str(source), str(output), plan.source_sha, "2", "4"],
            cwd=work, env={"PATH": os.environ["PATH"], "LANG": "C.UTF-8"},
            check=False, capture_output=True, text=True, timeout=120)
        require(process.returncode == 0, "private GLB derivation failed")
        report = json.loads(process.stdout)
        raw = output.read_bytes()
        receipt = validate_derived(plan, raw, report)
        if plan.mode == "publish":
            return upload_verified(client, plan, raw, report)
        receipt["published"] = False
        return receipt
    # TemporaryDirectory cleans both private files even when validation fails.

def checked_plan(env):
    require(env.get("GITHUB_REF") == "refs/heads/main", "main branch required")
    event = env.get("GITHUB_EVENT_NAME")
    require(event in {"workflow_dispatch", "push"}, "unsupported event")
    plan = Plan.from_env(env)
    require(event == "workflow_dispatch" or plan.mode == "dry-run", "publish requires manual dispatch")
    return plan

def main():
    require(len(sys.argv) == 2 and sys.argv[1] in {"policy", "run"}, "usage: policy|run")
    plan = checked_plan(os.environ)
    if sys.argv[1] == "policy":
        print(json.dumps(session_policy(plan), separators=(",", ":")))
    else:
        print(json.dumps(run(plan), separators=(",", ":"), sort_keys=True))

if __name__ == "__main__":
    try:
        main()
    except Exception:
        # SDK/subprocess errors may contain private resource URLs or data. No details.
        print("Private Mini derivation failed. No automatic retry; inspect the authorized destination before another publish.", file=sys.stderr)
        sys.exit(1)
