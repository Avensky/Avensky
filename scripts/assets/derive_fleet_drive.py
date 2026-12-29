"""Private read-only preflight and exact, create-only publication for four fleet GLBs."""
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from derive_mini_texture import BUCKET, checksum, digest, parse_size, require, stream_verified


@dataclass(frozen=True)
class Source:
    sha: str
    size: int
    prefix: int
    images: int
    first_view: int
    resize: tuple


SOURCES = {
    "sprinter": Source("294312cde319bd0895c4ed7a19ad6b100959f1511328fb160fc3ce5a7b0a0381",
                       37398900, 1252592, 9, 112, (0, 1, 2, 3, 4, 5, 6, 7, 8)),
    "camry": Source("f23c0c171ba7cee95b49efec9ed2a274195c0d2fabedaa9d8d1180aa76868690",
                    60849664, 36080820, 18, 1106, (0, 2)),
    "lc300": Source("6cc5dba76283c6790a46a66b221e2b304a3553a1724ef9f97883a37cadbf5891",
                    55356832, 30074956, 10, 6530, (0, 6)),
    "fortuner": Source("0091825e35c28b9b1254774ae5475f7048821fa10c8abcbf66557e65460b460d",
                       55069708, 44590096, 13, 1386, (0,)),
}
PREFIX = "staging/objects/"


def requests(env):
    require(env.get("GITHUB_REF") == "refs/heads/main", "main only")
    event = env.get("GITHUB_EVENT_NAME")
    require(event in ("push", "workflow_dispatch"), "trigger")
    pins = env.get("PINS", "")
    if env.get("MODE") == "dry-run":
        require(not pins, "unexpected pins")
        return dict.fromkeys(SOURCES)
    require(event == "workflow_dispatch" and env.get("MODE") == "publish", "manual only")
    plan = {}
    used = {src.sha for src in SOURCES.values()}
    for pin in pins.split(","):
        name, sha, length = pin.split(":")
        require(name in SOURCES and name not in plan, "unknown or duplicate vehicle")
        require(re.fullmatch("[0-9a-f]{64}", sha) and sha not in used, "digest")
        size = parse_size(length)
        require(SOURCES[name].prefix < size < SOURCES[name].size, "size")
        plan[name] = (sha, size)
        used.add(sha)
    return plan


def policy(plan):
    arn = "arn:aws:s3:::" + BUCKET + "/" + PREFIX
    rules = [dict(Effect="Allow", Action="s3:GetObject",
                  Resource=[arn + SOURCES[name].sha for name in plan])]
    outputs = [arn + pin[0] for pin in plan.values() if pin]
    if outputs:
        rules.append(dict(Effect="Allow", Action=["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"],
                          Resource=outputs))
    return {"Version": "2012-10-17", "Statement": rules}


def verify_candidate(name, pin, path, receipt):
    src = SOURCES[name]
    data = path.read_bytes()
    sha, size = digest(data), len(data)
    require(src.prefix < size < src.size and sha != src.sha, "no size reduction")
    require(pin is None or pin == (sha, size), "changed export")
    require(set(receipt) == {"vehicle", "sha256", "size", "geometry", "maps", "saved", "mib"} and
            receipt["vehicle"] == name and receipt["sha256"] == sha and receipt["size"] == size and
            receipt["maps"] == len(src.resize) and receipt["saved"] == src.size - size and
            receipt["mib"] == 48 * len(src.resize) - (28 if name == "lc300" else 0) and
            re.fullmatch("[0-9a-f]{64}", receipt["geometry"]), "receipt")


def publish(client, name, pin, path, receipt):
    from botocore.exceptions import ClientError

    require(pin is not None, "missing pin")
    verify_candidate(name, pin, path, receipt)
    sha, size = pin
    src = SOURCES[name]
    key = PREFIX + sha
    metadata = {"sha256": sha, "derived-from": src.sha, "derivation": "fleet-drive-linear-2k-v1",
                "geometry-sha256": receipt["geometry"]}
    try:
        client.put_object(Bucket=BUCKET, Key=key, Body=path.read_bytes(), IfNoneMatch="*",
                          ACL="bucket-owner-full-control", ServerSideEncryption="AES256",
                          ContentType="model/gltf-binary", ChecksumAlgorithm="SHA256",
                          ChecksumSHA256=checksum(sha), Metadata=metadata)
    except ClientError as exc:
        # A previously verified item from an interrupted batch is never overwritten.
        if exc.response.get("Error", {}).get("Code") not in ("412", "PreconditionFailed"):
            raise
    h = client.head_object(Bucket=BUCKET, Key=key, ChecksumMode="ENABLED")
    require(h.get("ContentLength") == size and h.get("ChecksumSHA256") == checksum(sha)
            and h.get("Metadata") == metadata and h.get("ServerSideEncryption") == "AES256", "readback")
    stream_verified(client, key, size, sha)


def run(plan):
    import boto3
    client = boto3.client("s3", region_name="us-west-2")
    converter = Path(__file__).resolve().with_name("fleet_drive_maps.py")
    with tempfile.TemporaryDirectory(prefix="fleet-drive-", dir=os.environ.get("RUNNER_TEMP")) as work:
        staged = {}
        for name, pin in plan.items():
            src = SOURCES[name]
            original = Path(work) / (name + ".glb")
            candidate = Path(work) / (name + "-2k.glb")
            stream_verified(client, PREFIX + src.sha, src.size, src.sha, original)
            print("Verified input " + name, flush=True)
            # Decode in an isolated process with no cloud or checkout environment.
            child = subprocess.run([sys.executable, "-I", str(converter), name, str(original), str(candidate)],
                                   cwd=work, capture_output=True, timeout=240, text=True,
                                   env={"LANG": "C.UTF-8", "OPENBLAS_NUM_THREADS": "1"})
            if child.returncode:
                code = child.stdout.strip()
                if re.fullmatch(r"stage=[0-9]{1,4}", code):
                    print(name + " " + code, flush=True)
                continue
            report = json.loads(child.stdout)
            verify_candidate(name, pin, candidate, report)
            staged[name] = (candidate, report)
            print("Checked " + json.dumps(report, separators=(",", ":"), sort_keys=True), flush=True)
        # No writes until the entire requested batch matches its reviewed pins.
        require(len(staged) == len(plan), "partial conversion")
        for name, (path, report) in staged.items():
            if plan[name]:
                publish(client, name, plan[name], path, report)
                print("Read back " + name + " " + report["sha256"], flush=True)


if __name__ == "__main__":
    try:
        plan = requests(os.environ)
        require(sys.argv[1:] in (["policy"], ["run"]), "invalid operation")
        if sys.argv[1] == "policy":
            print(json.dumps(policy(plan), separators=(",", ":")))
        else:
            run(plan)
    except Exception:
        print("Fleet check stopped. Verify any preceding readbacks before retry.", file=sys.stderr)
        sys.exit(1)
