"""Deliver the reviewed marina pack from its export host using sealed staging tickets."""
import argparse
import base64
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import build_opener
from zipfile import BadZipFile

from staging_upload import AssetError
from verify_marina_storage import CATALOG, LODS, release_entries
from verify_rook_storage import BUCKET, storage_client
from wardrobe_delivery import (
    NoRedirect, OWNER_ACL, REPO, checked_url, issue, make_recipient, open_ticket, transfer, visit_pack,
)

WORKFLOW = "marina-upload.yml"
RECIPIENT_DIR = Path.home() / ".avensky" / "marina-delivery"
CERTIFICATE = re.compile(rb"-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END CERTIFICATE-----(?:\r?\n)?")


def rows_for(lod):
    return [{"browsePath": uri.lstrip("/"), "label": Path(uri).name, "sha256": entry.sha256, "size": entry.size}
            for uri, entry in release_entries(CATALOG, lod).items()]


def object_key(row):
    return "staging/objects/" + row["sha256"]


def policy(rows):
    keys = [f"arn:aws:s3:::{BUCKET}/{object_key(row)}" for row in rows]
    scope = {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Action": "s3:GetObject", "Resource": keys},
        {"Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"], "Resource": keys,
         "Condition": {"StringEquals": {"s3:x-amz-acl": OWNER_ACL}}},
    ]}
    encoded = json.dumps(scope, separators=(",", ":"))
    if len(encoded.encode()) > 2048:
        raise AssetError("Marina session policy exceeds the STS size limit")
    return encoded


def check_certificate(cert):
    data = cert.read_bytes()
    if len(data) > 8192 or not CERTIFICATE.fullmatch(data):
        raise AssetError("Supply one public PEM certificate")
    subprocess.run(["openssl", "x509", "-in", str(cert), "-noout", "-checkend", "900"],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return data


def recipient(directory):
    key = directory / "private.pem"
    cert = directory / "recipient.pem"
    try:
        directory.mkdir(mode=0o700, parents=True)
    except FileExistsError:
        if not (key.is_file() and cert.is_file()):
            raise AssetError("The recipient directory is incomplete. Select a new private directory.")
    else:
        make_recipient(directory)
    if sys.platform != "win32" and key.stat().st_mode & 0o077:
        raise AssetError("The recipient private key must be accessible only to its owner")
    checked = check_certificate(cert)
    cert_pub = subprocess.check_output(["openssl", "x509", "-pubkey", "-noout", "-in", str(cert)])
    key_pub = subprocess.check_output(["openssl", "pkey", "-in", str(key), "-passin", "pass:", "-pubout"])
    if cert_pub != key_pub:
        raise AssetError("The retained private key and public certificate do not match")
    return key, base64.b64encode(checked).decode("ascii")


def validate_ticket(grants, rows):
    if not isinstance(grants, dict) or set(grants) != {object_key(row) for row in rows}:
        raise AssetError("The ticket differs from the reviewed marina keys")
    for key, grant in grants.items():
        if not isinstance(grant, dict) or set(grant) != {"get", "put", "acl"} or grant["acl"] != OWNER_ACL:
            raise AssetError("Unexpected staging ticket grant")
        for method in ("put", "get"):
            if not isinstance(grant[method], str):
                raise AssetError("Invalid staging ticket destination")
            checked_url(grant[method], key)


def send(pack, key_path, tickets, batches, opener=None):
    grants, rows = {}, []
    for lod, batch in batches.items():
        group = open_ticket(key_path, tickets / f"{lod}.cms")
        validate_ticket(group, batch)
        grants.update(group)
        rows.extend(batch)
    # Check all 24 local files and all three tickets before the first storage write.
    visit_pack(pack, rows, None)
    http = opener or build_opener(NoRedirect())
    def verified(row, data):
        key = object_key(row)
        transfer(data, row, key, grants[key], http)
        print("Verified " + row["label"], flush=True)
    visit_pack(pack, rows, verified)
    print(f"Verified full remote bytes for all {len(rows)} marina files.", flush=True)


def gh(*args):
    # gh api takes an explicit repository path and supports --hostname, not --repo.
    target = ["--hostname", "github.com"] if args[0] == "api" else ["--repo", REPO]
    return subprocess.check_output(["gh", *args, *target], text=True, timeout=90)


def github_ready():
    return shutil.which("gh") and subprocess.run(
        ["gh", "auth", "status", "--hostname", "github.com"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=25,
    ).returncode == 0


def await_authorization(run_id):
    # run_attempt is part of the REST run record, including on older gh versions
    # whose 'run view --json' fields do not include attempt.
    for _ in range(120):
        run = json.loads(gh("api", f"repos/{REPO}/actions/runs/{run_id}"))
        if not isinstance(run, dict) or type(run.get("id")) is not int or run["id"] != run_id:
            raise AssetError("GitHub returned a different marina authorization run")
        if not isinstance(run.get("status"), str) or not run["status"]:
            raise AssetError("GitHub returned an invalid marina authorization status")
        if run["status"] == "completed":
            if run.get("conclusion") != "success":
                raise AssetError("Marina authorization failed. See the linked run.")
            attempt = run.get("run_attempt")
            if type(attempt) is not int or attempt < 1:
                raise AssetError("GitHub returned an invalid marina authorization attempt")
            return attempt
        time.sleep(5)
    raise AssetError("Timed out waiting for the marina authorization")


def publish(pack, directory, batches):
    rows = [row for batch in batches.values() for row in batch]
    visit_pack(pack, rows, None)
    key, public_cert = recipient(directory)
    if not github_ready():
        print("Public recipient certificate for the Avensky staging publisher:", flush=True)
        print(public_cert, flush=True)
        raise AssetError("Retain this recipient directory for the three encrypted tickets: " + str(directory))
    request_id = secrets.token_hex(12)
    title = "Marina upload " + request_id
    gh("workflow", "run", WORKFLOW, "--ref", "main", "-f", "request_id=" + request_id, "-f", "recipient=" + public_cert)
    for _ in range(36):
        runs = json.loads(gh("run", "list", "--workflow", WORKFLOW, "--branch", "main", "--event", "workflow_dispatch",
                             "--limit", "100", "--json", "databaseId,displayTitle"))
        if not isinstance(runs, list):
            raise AssetError("GitHub returned an invalid marina authorization run list")
        match = next((run for run in runs if isinstance(run, dict) and run.get("displayTitle") == title), None)
        if match:
            break
        time.sleep(5)
    else:
        raise AssetError("GitHub did not return the requested marina authorization run")
    run_id = match.get("databaseId")
    if type(run_id) is not int or run_id < 1:
        raise AssetError("GitHub returned an invalid marina authorization run ID")
    print(f"Waiting for https://github.com/{REPO}/actions/runs/{run_id}", flush=True)
    attempt = await_authorization(run_id)
    with tempfile.TemporaryDirectory() as work:
        for lod in batches:
            gh("run", "download", str(run_id), "--name", f"marina-ticket-{lod}-{run_id}-{attempt}", "--dir", work)
        send(pack, key, Path(work), batches)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    prepare = commands.add_parser("prepare")
    prepare.add_argument("lod", choices=LODS)
    prepare.add_argument("cert", type=Path)
    prepare.add_argument("--reviewed", action="store_true", help="Use the public recipient committed to main")
    issuing = commands.add_parser("issue")
    issuing.add_argument("lod", choices=LODS)
    issuing.add_argument("cert", type=Path)
    issuing.add_argument("output", type=Path)
    rec = commands.add_parser("recipient", help="Print the public certificate in the format for workflow dispatch")
    auto = commands.add_parser("publish", help="Use an existing gh login on the export host")
    auto.add_argument("pack", type=Path)
    manual = commands.add_parser("send")
    manual.add_argument("pack", type=Path)
    manual.add_argument("tickets", type=Path, help="Directory containing helm.cms, dock.cms and distance.cms")
    for command in (rec, auto, manual):
        command.add_argument("--recipient-directory", type=Path, default=RECIPIENT_DIR)
    args = parser.parse_args()
    if args.action == "recipient":
        _, cert = recipient(args.recipient_directory)
        print(cert)
        return
    if args.action in ("prepare", "issue"):
        rows = rows_for(args.lod)
        if args.action == "prepare":
            if args.reviewed:
                reviewed = Path(__file__).with_name("marina-upload-recipient.pem")
                args.cert.write_bytes(check_certificate(reviewed))
            else:
                encoded = os.environ.get("MARINA_RECIPIENT", "")
                if not 1 <= len(encoded) <= 12000:
                    raise AssetError("Invalid public certificate input size")
                args.cert.write_bytes(base64.b64decode(encoded, validate=True))
            check_certificate(args.cert)
            print(policy(rows))
        else:
            check_certificate(args.cert)
            try:
                issue(storage_client(), rows, args.cert, args.output, content_only=True)
            except Exception:
                raise AssetError("Could not issue encrypted staging grants") from None
        return
    batches = {lod: rows_for(lod) for lod in LODS}
    if args.action == "send":
        key = args.recipient_directory / "private.pem"
        send(args.pack, key, args.tickets, batches)
    else:
        publish(args.pack, args.recipient_directory, batches)


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, ValueError, BadZipFile, URLError, subprocess.SubprocessError) as exc:
        sys.exit(str(exc) if isinstance(exc, AssetError) else "Marina delivery failed: " + type(exc).__name__)
