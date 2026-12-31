"""Exact-key storage checks for approved World Builder GLBs. No object listing."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import urllib.request
import zipfile

BUCKET = "caring-vegan"
REGION = "us-west-2"
ROOT = "staging/objects/"
ARCHIVES = ROOT + "originals/sha256/"
CITY = "/models/buildings/tricities/"
ACL = "bucket-owner-full-control"
# Only reviewed private archives can be a source for runtime files.
PACKS = [
    ("Avensky-TriCity.zip", 86835817, "69ed01b0941a5b6470b04433939e2fe747dd1fdd7e2a73ab44c8b0b9dff21b12", "assets/"),
    ("Avensky-American-Cities.zip", 463087569, "c67fdb3f482ffc2ef5d22739592210d63379f5e9bd5d3fd9259c44dd0e3ffac8",
     "Avensky-American-Cities/assets/"),
]
RAIN = ("Rainy Urban City.zip", 911833594, "2b2d3557ba35b99959f0c8be9042948e62c9f0f826d1d589fb2bfb8da52d86e4")


def layouts(row):
    path = row["url"]
    if (not re.fullmatch(r"/models/[A-Za-z0-9._/-]+\.glb", path)
            or set(path[1:].split("/")) & {"", ".", ".."}
            or not re.fullmatch("[a-f0-9]{64}", row["sha256"])
            or type(row["size"]) is not int or not 12 <= row["size"] <= 536870912):
        raise ValueError("Invalid model metadata")
    return [ROOT + row["sha256"], "staging" + path[len("/models"):], "staging" + path]


def policy(read, write=()):
    def arns(keys):
        if not keys or any(not re.fullmatch(r"staging/[ A-Za-z0-9._/-]+", key)
                           or set(key.split("/")) & {"", ".", ".."} for key in keys):
            raise ValueError("Unsafe storage key")
        return ["arn:aws:s3:::" + BUCKET + "/" + key for key in sorted(set(keys))]
    statements = [{"Effect": "Allow", "Action": "s3:GetObject", "Resource": arns(read)}]
    if write:
        if any(not re.fullmatch(ROOT + "[a-f0-9]{64}", key) or key not in read for key in write):
            raise ValueError("Only runtime digest destinations can be created")
        statements.append({"Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"],
                           "Resource": arns(write), "Condition": {"StringEquals": {"s3:x-amz-acl": ACL}}})
    encoded = json.dumps({"Version": "2012-10-17", "Statement": statements}, separators=(",", ":"))
    if len(encoded) > 2048:
        raise ValueError("Session policy too large")
    return encoded


def session(read, write=()):
    """Mint short-lived credentials scoped to this batch, never the full publisher role."""
    import boto3
    from botocore import UNSIGNED
    from botocore.config import Config
    if os.environ.get("GITHUB_REPOSITORY") != "Avensky/Avensky" or os.environ.get("GITHUB_REF") != "refs/heads/main":
        raise ValueError("Trusted main required")
    scoped = policy(read, write)
    endpoint = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    req = urllib.request.Request(endpoint + ("&" if "?" in endpoint else "?") + "audience=sts.amazonaws.com",
                                 headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(req, timeout=20) as response:
        jwt = json.load(response)["value"]
    sts = boto3.client("sts", region_name=REGION, config=Config(signature_version=UNSIGNED))
    creds = sts.assume_role_with_web_identity(RoleArn=os.environ["ROLE"], WebIdentityToken=jwt,
            RoleSessionName="world-" + os.environ["GITHUB_RUN_ID"], DurationSeconds=900, Policy=scoped)["Credentials"]
    return boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com", aws_access_key_id=creds["AccessKeyId"],
                        aws_secret_access_key=creds["SecretAccessKey"], aws_session_token=creds["SessionToken"])


def error_code(exc):
    code = getattr(exc, "response", {}).get("Error", {}).get("Code", "")
    return code if re.fullmatch("[a-zA-Z0-9]+", code) else type(exc).__name__


def read_file(client, key, size, digest, destination=None):
    try:
        obj = client.get_object(Bucket=BUCKET, Key=key)
    except Exception as exc:
        code = error_code(exc)
        if code in ("NoSuchKey", "404", "AccessDenied", "403"):
            return code
        raise
    stream = obj["Body"]
    try:
        if obj["ContentLength"] != size:
            return "SizeMismatch"
        sha, length = hashlib.sha256(), 0
        while block := stream.read(1024 * 1024):
            length += len(block)
            sha.update(block)
            if destination is not None:
                destination.write(block)
        return "Verified" if length == size and sha.hexdigest() == digest else "HashMismatch"
    finally:
        stream.close()


def probe(client, row):
    checks = []
    for key in layouts(row):
        result = read_file(client, key, row["size"], row["sha256"])
        checks.append(result)
        # Mirror the gateway. A wrong file shadows later layouts.
        if result not in ("NoSuchKey", "404", "AccessDenied", "403"):
            break
    return checks


def download_pack(work, packs):
    for name, size, digest, *extra in packs:
        keys = [ARCHIVES + digest + ".zip", ROOT + name]
        client = session(keys)
        for key in keys:
            file = work / "source.zip"
            with file.open("wb") as out:
                result = read_file(client, key, size, digest, out)
            if result == "Verified":
                print("Verified archive", key, size, digest, flush=True)
                return file, extra
            print("Archive check", key, result, flush=True)
    return None


def repair(rows, z, prefix):
    def member(row):
        item = z.getinfo(prefix + Path(row["url"]).name)
        if item.file_size != row["size"]:
            raise ValueError("Unapproved member size")
        data = z.read(item)
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("Unapproved member digest")
        return data
    for row in rows:
        if not row["url"].startswith(CITY):
            raise ValueError("Unexpected model outside Three Cities")
        member(row)
    for start in range(0, len(rows), 6):
        batch = rows[start:start+6]
        keys = [layouts(r)[0] for r in batch]
        client = session(keys, keys)
        for row, key in zip(batch, keys):
            try:
                client.put_object(Bucket=BUCKET, Key=key, Body=member(row), IfNoneMatch="*", ACL=ACL,
                                  ChecksumSHA256=base64.b64encode(bytes.fromhex(row["sha256"])).decode())
            except Exception as exc:
                if error_code(exc) != "PreconditionFailed":
                    raise
            if read_file(client, key, row["size"], row["sha256"]) != "Verified":
                raise ValueError("Runtime readback failed")
            print("Confirmed runtime", key, row["size"], flush=True)


def audit(rows):
    results = []
    for i in range(0, len(rows), 4):
        batch = rows[i:i+4]
        client = session([key for r in batch for key in layouts(r)])
        for row in batch:
            checks = probe(client, row)
            results.append({**row, "checks": checks})
            print(row["url"], *checks, flush=True)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("--repair", action="store_true")
    parser.add_argument("--validate", action="store_true")
    parser.add_argument("--check-sources", action="store_true")
    args = parser.parse_args()
    rows = json.loads(args.catalog.read_bytes())
    if not rows or len({r["url"] for r in rows}) != len(rows):
        raise ValueError("Empty or duplicate model scope")
    for i in range(0, len(rows), 4):
        policy([k for r in rows[i:i+4] for k in layouts(r)])
    city = [r for r in rows if r["url"].startswith(CITY)]
    for i in range(0, len(city), 6):
        keys = [layouts(r)[0] for r in city[i:i+6]]
        policy(keys, keys)
    print(len(rows), "models for", len({item for r in rows for item in r["items"]}), "placements", flush=True)
    if args.validate:
        return 0
    results = audit(rows)
    gaps = [r for r in results if r["url"].startswith(CITY) and len(r["checks"]) == 3
            and r["checks"][-1] in ("NoSuchKey", "404", "AccessDenied", "403")]
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        if (args.repair or args.check_sources) and gaps:
            source = download_pack(work, PACKS)
            if source and args.repair:
                path, (prefix,) = source
                with zipfile.ZipFile(path) as z:
                    repair(gaps, z, prefix)
                fresh = {r["url"]: r for r in audit(gaps)}
                results = [fresh.get(r["url"], r) for r in results]
            elif not source:
                print("No verified Three Cities input. Keep existing models unchanged.")
        rain = bool(download_pack(work, [RAIN])) if args.check_sources else None
    failures = [r for r in results if r["checks"][-1] != "Verified"]
    alt = sum(r["checks"][-1] == "Verified" and len(r["checks"]) > 1 for r in results)
    summary = f"{len(results)-len(failures)}/{len(results)} models verified, {alt} via alternate paths. Rainy ZIP verified: {rain if rain is not None else 'skipped'}"
    print(summary)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            print("## World asset delivery\n\n" + summary + "\n", file=out)
            for row in failures:
                print(f"- {row['url']}  —  {' / '.join(row['checks'])}", file=out)
    Path("world-delivery.json").write_text(json.dumps({"commit": os.getenv("GITHUB_SHA"),
        "models": results, "rainyZipVerified": rain}, indent=2))
    return int(bool(failures) or rain is False)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.exit("Storage operation failed at line " + str(exc.__traceback__.tb_lineno) + " (" + error_code(exc) + ")")
