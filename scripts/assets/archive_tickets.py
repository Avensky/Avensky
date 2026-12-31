"""Publish original ZIPs from a private workstation via short-lived GitHub tickets.

Run python3 scripts/assets/archive_tickets.py publish /path/to/game-only-ZIPs
with gh signed into github.com, Python 3.11+ and OpenSSL 3. Source files and
relative names travel directly to private storage. GitHub receives only a public
certificate, random request ID, object kind, SHA-256 and byte length.

For the Logan home, run archive_tickets.py logan-home EXPORT_DIRECTORY.
Add --upload only after main supports this ticket. The connected export host
needs gh, OpenSSL 3 and direct access to private S3. No game deployment.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import Request, build_opener

from marina_delivery import await_authorization, check_certificate, gh, github_ready
from original_archives import MAX_BYTES, PREFIX, SHA, scan, validate
from staging_upload import AssetError, locate_asset, read_manifest, verify_file
from verify_rook_storage import storage_client
from wardrobe_delivery import (
    BUCKET, NoRedirect, OWNER_ACL, REPO, checked_url, checksum, error_code,
    make_recipient, open_ticket,
)

FLOW = "archive-tickets.yml"
LIMIT = 6  # Exact-key GET and ACL-bound PUT policies must fit STS's 2048 bytes.
BATCH_BYTES = 512 * 1024 * 1024


INTERIOR = Path(__file__).resolve().parent / "manifests/gray-house-bed.json"


FINISHES = INTERIOR.with_name("gray-house-finishes.json")
FURNITURE = INTERIOR.with_name("gray-house-furniture.json")


LOGAN = INTERIOR.with_name("logan-home-05.json")
LOGAN_URL = "/models/world/logan-home-05.glb"


def logan_row():
    approved = read_manifest(LOGAN)
    if set(approved) != {LOGAN_URL}:
        raise AssetError("Expected only the Logan home model")
    digest, size = approved[LOGAN_URL]
    return {"kind": "logan-home", "sha256": digest, "size": size}


def interior_rows(manifest=INTERIOR):
    rows = {}
    for url, (digest, size) in read_manifest(manifest).items():
        if manifest == FINISHES:
            if not url.startswith("/textures/interiors/gray-house/") or not url.endswith(".jpg"):
                raise AssetError("Invalid finish URL")
        elif not url.startswith("/models/interiors/") or not url.endswith(".glb"):
            raise AssetError("Invalid interior model URL")
        rows[digest] = (url, size)
    return rows


def objects(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= LIMIT:
        raise AssetError("Invalid batch size")
    result = {}
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"kind", "sha256", "size"}:
            raise AssetError("Unexpected ticket metadata")
        kind, sha, size = row["kind"], row["sha256"], row["size"]
        if kind == "logan-home":
            if len(rows) != 1 or type(size) is not int or row != logan_row():
                raise AssetError("Unapproved Logan home ticket")
            return {"staging/objects/" + sha: row}
        if kind == "interior":
            if (not isinstance(sha, str) or type(size) is not int
                    or (interior_rows().get(sha, (None, None))[1] != size
                        and interior_rows(FINISHES).get(sha, (None, None))[1] != size
                        and interior_rows(FURNITURE).get(sha, (None, None))[1] != size)
                    or any(not isinstance(r, dict) or r.get("kind") != kind for r in rows)):
                raise AssetError("Unapproved interior ticket")
            key = "staging/objects/" + sha
            if key in result:
                raise AssetError("Repeated ticket key")
            result[key] = row
            continue
        if (kind not in ("zip", "json", "part") or not isinstance(sha, str) or not SHA.fullmatch(sha)
                or type(size) is not int or not 0 < size <= MAX_BYTES
                or (kind == "part" and size > 256 * 1024**2)
                or (kind == "json" and (len(rows) != 1 or size > 64 * 1024 * 1024))):
            raise AssetError("Invalid archive request")
        key = PREFIX + {"zip": "sha256/", "part": "parts/", "json": "indexes/"}[kind] + sha + "." + kind
        if key in result:
            raise AssetError("Repeated ticket key")
        result[key] = row
    return result


def policy(rows):
    resources = [f"arn:aws:s3:::{BUCKET}/{key}" for key in objects(rows)]
    data = {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Action": "s3:GetObject", "Resource": resources},
        {"Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"], "Resource": resources,
         "Condition": {"StringEquals": {"s3:x-amz-acl": OWNER_ACL}}},
    ]}
    encoded = json.dumps(data, separators=(",", ":"))
    if len(encoded) > 2048:
        raise AssetError("Archive policy exceeds session limit")
    return encoded


def issue(s3, rows, cert, output):
    check_certificate(cert)
    grants = {}
    for key, row in objects(rows).items():
        params = {"Bucket": BUCKET, "Key": key}
        grants[key] = {
            "get": s3.generate_presigned_url("get_object", ExpiresIn=900, Params=params),
            "put": s3.generate_presigned_url("put_object", ExpiresIn=900, Params={
                **params, "ACL": OWNER_ACL, "IfNoneMatch": "*",
                "ChecksumSHA256": checksum(row["sha256"]), "ContentLength": row["size"]}),
        }
    subprocess.run(["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary", "-outform", "DER",
                    "-out", str(output), str(cert)], input=json.dumps(grants).encode(), check=True)


def authorize(rows, key, public_cert):
    policy(rows)
    request_id = secrets.token_hex(12)
    gh("workflow", "run", FLOW, "--ref", "main", "-f", "request_id=" + request_id,
       "-f", "recipient=" + public_cert, "-f", "batch=" + json.dumps(rows, separators=(",", ":")))
    for _ in range(36):
        runs = json.loads(gh("run", "list", "--workflow", FLOW, "--branch", "main", "--event",
                             "workflow_dispatch", "--limit", "100", "--json", "databaseId,displayTitle"))
        run = next((r for r in runs if r["displayTitle"] == "Archive ticket " + request_id), None)
        if run:
            break
        time.sleep(5)
    else:
        raise AssetError("No matching archive authorization run")
    run_id = run["databaseId"]
    if type(run_id) is not int or run_id <= 0:
        raise AssetError("Invalid archive run")
    print(f"Waiting for https://github.com/{REPO}/actions/runs/{run_id}", flush=True)
    attempt = await_authorization(run_id)
    with tempfile.TemporaryDirectory() as tmp:
        gh("run", "download", str(run_id), "--name", f"archive-ticket-{run_id}-{attempt}", "--dir", tmp)
        grants = open_ticket(key, Path(tmp) / "ticket.cms")
    if not isinstance(grants, dict) or set(grants) != set(objects(rows)):
        raise AssetError("Archive ticket and requested batch differ")
    for path, grant in grants.items():
        if not isinstance(grant, dict) or set(grant) != {"get", "put"}:
            raise AssetError("Unexpected archive grant")
        for url in grant.values():
            checked_url(url, path)
    return grants


def verify(http, url, row, probe=False):
    try:
        with http.open(url, timeout=120) as response:
            if response.status != 200 or int(response.headers.get("Content-Length", -1)) != row["size"]:
                raise AssetError("Incorrect remote archive size")
            digest = hashlib.sha256()
            size = 0
            for chunk in iter(lambda: response.read(1024 * 1024), b""):
                digest.update(chunk)
                size += len(chunk)
            if size != row["size"] or digest.hexdigest() != row["sha256"]:
                raise AssetError("Remote archive verification failed")
            return True
    except HTTPError as exc:
        with exc:
            # Without ListBucket a missing object may return 403. Never overwrite it.
            if probe and exc.code in (403, 404):
                return False
            raise AssetError(f"Readback HTTP {exc.code}{error_code(exc)}") from None


def send(http, row, file, grant):
    # Avoid resending an existing multi-GB object, including when resuming.
    if verify(http, grant["get"], row, probe=True):
        return
    headers = {"Content-Length": str(row["size"]), "If-None-Match": "*",
               "x-amz-acl": OWNER_ACL, "x-amz-checksum-sha256": checksum(row["sha256"])}
    try:
        with file.open("rb") as stream:
            if os.fstat(stream.fileno()).st_size != row["size"]:
                raise AssetError("Source changed during transfer")
            req = Request(grant["put"], data=stream, headers=headers, method="PUT")
            with http.open(req, timeout=120) as response:
                if response.status != 200:
                    raise AssetError("Unexpected upload result")
    except HTTPError as exc:
        with exc:
            if exc.code != 412:
                raise AssetError(f"Upload HTTP {exc.code}{error_code(exc)}") from None
    verify(http, grant["get"], row)


def batches(unique):
    batch, size = [], 0
    for digest, item in unique.items():
        if batch and (len(batch) == LIMIT or size + item["size"] > BATCH_BYTES):
            yield batch
            batch, size = [], 0
        batch.append({"kind": "zip", "sha256": digest, "size": item["size"]})
        size += item["size"]
    if batch:
        yield batch


def publish(source):
    if not github_ready():
        raise AssetError("Sign into github.com using gh auth login on the source computer")
    index = scan(source)
    unique = validate(index)
    data = json.dumps(index, sort_keys=True, separators=(",", ":")).encode("ascii")
    idx = hashlib.sha256(data).hexdigest()
    final = [{"kind": "json", "sha256": idx, "size": len(data)}]
    objects(final)
    http = build_opener(NoRedirect())
    print(f"{len(index['files'])} ZIP paths, {len(unique)} unique archives", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        key, cert = make_recipient(Path(tmp))
        public = base64.b64encode(cert.read_bytes()).decode("ascii")
        for batch in batches(unique):
            grants = authorize(batch, key, public)
            for path, row in objects(batch).items():
                digest = row["sha256"]
                send(http, row, source / unique[digest]["path"], grants[path])
                print(f"Verified {digest} ({row['size']:,} bytes)", flush=True)
        if scan(source) != index:
            raise AssetError("Source changed during backup. Rescan before publishing an index")
        manifest = Path(tmp) / "index.json"
        manifest.write_bytes(data)
        grants = authorize(final, key, public)
        send(http, final[0], manifest, grants[next(iter(objects(final)))])
    print("Full readback passed. Save this private recovery index ID", idx)


def interiors(source, upload, manifest=INTERIOR):
    """Preflight the entire reviewed collection before requesting a ticket."""
    files = {}
    rows = []
    for digest, (url, size) in interior_rows(manifest).items():
        file = locate_asset(source, url, digest)
        if file is None:
            raise AssetError("Missing " + url)
        verify_file(file, url, (digest, size))
        files[digest] = file
        rows.append({"kind": "interior", "sha256": digest, "size": size})
    publish_reviewed(files, rows, upload, "interior models")


def logan_home(source, upload):
    row = logan_row()
    digest, size = row["sha256"], row["size"]
    file = locate_asset(source, LOGAN_URL, digest)
    if file is None:
        raise AssetError("Missing " + LOGAN_URL)
    verify_file(file, LOGAN_URL, (digest, size))
    publish_reviewed({digest: file}, [row], upload, "Logan home model")


def publish_reviewed(files, rows, upload, label):
    groups = [rows[i:i+LIMIT] for i in range(0, len(rows), LIMIT)]
    for group in groups:
        policy(group)
    print(f"Validated {len(rows)} {label} locally", flush=True)
    if not upload:
        return
    if not github_ready():
        raise AssetError("Sign into github.com with gh on the export host")
    http = build_opener(NoRedirect())
    with tempfile.TemporaryDirectory() as tmp:
        key, cert = make_recipient(Path(tmp))
        for group in groups:
            grants = authorize(group, key, base64.b64encode(cert.read_bytes()).decode("ascii"))
            for path, row in objects(group).items():
                send(http, row, files[row["sha256"]], grants[path])
                print("Verified remote", row["sha256"], row["size"], flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("publish").add_argument("source", type=Path)
    cmd = sub.add_parser("interiors", help="Validate Gray House GLBs and optionally publish")
    cmd.add_argument("source", type=Path)
    cmd.add_argument("--upload", action="store_true")
    group = cmd.add_mutually_exclusive_group()
    group.add_argument("--finishes", action="store_true", help="Send Gray House surface textures")
    group.add_argument("--furniture", action="store_true", help="Send the eight-item furniture and fixture pilot instead of the bed")
    cmd = sub.add_parser("logan-home", help="Validate the private Logan home and optionally publish")
    cmd.add_argument("source", type=Path)
    cmd.add_argument("--upload", action="store_true")
    for action in ("prepare", "issue"):
        cmd = sub.add_parser(action)
        cmd.add_argument("cert", type=Path)
        if action == "issue":
            cmd.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.action == "publish":
        return publish(args.source)
    if args.action == "logan-home":
        return logan_home(args.source, args.upload)
    if args.action == "interiors":
        return interiors(args.source, args.upload, FINISHES if args.finishes else FURNITURE if args.furniture else INTERIOR)
    batch = json.loads(os.environ["ARCHIVE_BATCH"])
    if args.action == "prepare":
        args.cert.write_bytes(base64.b64decode(os.environ["ARCHIVE_RECIPIENT"], validate=True))
        check_certificate(args.cert)
        print(policy(batch))
    else:
        issue(storage_client(), batch, args.cert, args.output)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Network and SDK exceptions can include presigned URLs and private local paths.
        reason = str(exc) if isinstance(exc, AssetError) else type(exc).__name__
        sys.exit("Archive backup unconfirmed. Keep the originals. " + reason)
