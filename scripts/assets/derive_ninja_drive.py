"""Derive both private Ninja models. Each manual publish pins one exact output."""
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import tempfile

from derive_mini_texture import BUCKET, checksum, digest, parse_size, require, stream_verified

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "91aa141131eb53269b8aa7931f9860fe821a9a5024a636e7424f1e50ad9de7a9"
SIZE = 141501840
GEOMETRY = "4a113afecc2e0c1da94141ab025a2ec40b6b30f9dbd06d4fe9e8805de1205aa7"
SOURCE_KEY = "staging/objects/" + SOURCE
GARAGE_LIMIT = SIZE + 4 * 1024 * 1024


def destination(env):
    require(env.get("GITHUB_REF") == "refs/heads/main", "main only")
    event = env.get("GITHUB_EVENT_NAME")
    require(event in ("push", "workflow_dispatch"), "invalid trigger")
    sha = env.get("EXPECTED_SHA", "")
    size = env.get("EXPECTED_BYTES", "")
    if env.get("MODE") == "dry-run":
        require(not sha and not size, "unexpected target")
        return None
    require(event == "workflow_dispatch" and env.get("MODE") == "publish", "manual publish only")
    require(re.fullmatch("[0-9a-f]{64}", sha) and sha != SOURCE, "invalid target")
    length = parse_size(size)
    require(18151720 < length < GARAGE_LIMIT and length != SIZE, "invalid size")
    return sha, length


def policy(target):
    root = "arn:aws:s3:::" + BUCKET + "/"
    rules = [dict(Effect="Allow", Action="s3:GetObject", Resource=root + SOURCE_KEY)]
    if target:
        rules.append(dict(Effect="Allow", Action=["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"],
                          Resource=root + "staging/objects/" + target[0]))
    return {"Version": "2012-10-17", "Statement": rules}


def finish(client, target, data, report, edge=2048):
    sha = digest(data)
    length = len(data)
    require(report == dict(source=SOURCE, sha256=sha, size=length, geometry=GEOMETRY,
                           maps=13, edge=edge, blended=1), "receipt mismatch")
    ceiling = SIZE if edge == 2048 else GARAGE_LIMIT
    require(18151720 < length < ceiling and length != SIZE, "invalid file length")
    if target is not None:
        require(target == (sha, length) and sha != SOURCE, "dry-run pin changed")
        key = "staging/objects/" + sha
        client.put_object(Bucket=BUCKET, Key=key, Body=data, IfNoneMatch="*",
                          ACL="bucket-owner-full-control", ServerSideEncryption="AES256",
                          ContentType="model/gltf-binary", ChecksumAlgorithm="SHA256",
                          ChecksumSHA256=checksum(sha), Metadata={"sha256": sha, "derived-from": SOURCE,
                          "derivation": f"ninja-opaque-1003-{edge}-v2", "geometry-sha256": GEOMETRY})
        h = client.head_object(Bucket=BUCKET, Key=key, ChecksumMode="ENABLED")
        require(h.get("ContentLength") == length and h.get("ChecksumSHA256") == checksum(sha)
                and h.get("Metadata", {}).get("derived-from") == SOURCE
                and h.get("ServerSideEncryption") == "AES256", "written metadata mismatch")
        stream_verified(client, key, length, sha)
    return dict(report, saved=SIZE-length, published=target is not None, readback=target is not None)


def run(target):
    import boto3
    client = boto3.client("s3", region_name="us-west-2")
    with tempfile.TemporaryDirectory(prefix="fleet-2k-", dir=os.environ.get("RUNNER_TEMP")) as scratch:
        src = Path(scratch) / "in.glb"
        stream_verified(client, SOURCE_KEY, SIZE, SOURCE, src)
        print("Verified approved full-resolution input.", flush=True)
        receipts = []
        for edge in (4096, 2048):
            dst = Path(scratch) / f"out-{edge}.glb"
            # Isolate image decoding from the credentials and checkout imports.
            child = subprocess.run([sys.executable, "-I", str(ROOT / "scripts/assets/ninja_drive_maps.py"),
                                    str(src), str(dst), str(edge)], env={"LANG": "C.UTF-8", "OPENBLAS_NUM_THREADS": "1"},
                                   cwd=scratch, capture_output=True, timeout=360, text=True)
            if child.returncode:
                # Restrict diagnostics to constant labels, never raw decoder output.
                reasons = ("model parity", "unexpected shell coverage", "missing paint",
                           "export size", "PNG round trip", "material order", "shell blend")
                reason = next((s for s in reasons if child.stderr.rstrip().endswith("ValueError: " + s)),
                              "conversion failed")
                print(f"{edge}px: {reason}", file=sys.stderr)
                raise ValueError(reason)
            print(f"Verified {edge}px model, {dst.stat().st_size} bytes.", flush=True)
            if target and dst.stat().st_size != target[1]:
                continue
            receipts.append(finish(client, target, dst.read_bytes(), json.loads(child.stdout), edge))
            if target:
                break
        require(len(receipts) == (1 if target else 2), "unexpected output count")
        return receipts


if __name__ == "__main__":
    try:
        target = destination(os.environ)
        require(sys.argv[1:] in (["policy"], ["run"]), "invalid command")
        receipt = policy(target) if sys.argv[1] == "policy" else run(target)
        print(json.dumps(receipt, separators=(",", ":"), sort_keys=True))
    except Exception:
        print("Ninja export stopped. Verify the destination before any further publish.", file=sys.stderr)
        sys.exit(1)
