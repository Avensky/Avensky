"""Send approved wardrobe models and eye textures from a private pack to staging."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree
from zipfile import ZipFile

from staging_upload import AssetError
from wardrobe_pack import CATALOG, pack_rows

BUCKET = "caring-vegan"
REGION = "us-west-2"
HOST = f"{BUCKET}.s3.{REGION}.amazonaws.com"
REPO = "Avensky/Avensky"
WORKFLOW = "wardrobe-upload.yml"
OWNER_ACL = "bucket-owner-full-control"


def keys(row):
    return ["staging/objects/" + row["sha256"], "staging/objects/" + row["browsePath"]]


def checksum(sha):
    return base64.b64encode(bytes.fromhex(sha)).decode("ascii")


def issue(s3, rows, recipient, output, *, content_only=False):
    grants = {}
    for row in rows:
        for key in (keys(row)[:1] if content_only else keys(row)):
            params = {"Bucket": BUCKET, "Key": key}
            put = s3.generate_presigned_url("put_object", ExpiresIn=900, Params={
                **params, "ACL": OWNER_ACL, "IfNoneMatch": "*", "ChecksumSHA256": checksum(row["sha256"]), "ContentLength": row["size"]})
            get = s3.generate_presigned_url("get_object", ExpiresIn=900, Params=params)
            grants[key] = {"put": put, "get": get, "acl": OWNER_ACL}
    subprocess.run(["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary", "-outform", "DER",
                    "-out", str(output), str(recipient)], input=json.dumps(grants).encode(), check=True)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def checked_url(url, key):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or parsed.netloc != HOST or parsed.path != "/" + key
            or parsed.fragment or not parsed.query):
        raise AssetError("Upload ticket has an unexpected destination")


def error_code(reply):
    # S3 messages may contain signing details. Report only a short service code.
    try:
        code = ElementTree.fromstring(reply.read(4096)).findtext("Code", "")
    except ElementTree.ParseError:
        code = ""
    return f" ({code})" if code.isascii() and code.isalnum() and len(code) <= 64 else ""


def transfer(data, row, key, grant, opener):
    for method in ("put", "get"):
        checked_url(grant[method], key)
    headers = {"If-None-Match": "*", "x-amz-checksum-sha256": checksum(row["sha256"])}
    if "acl" in grant:
        if grant["acl"] != OWNER_ACL:
            raise AssetError("Unexpected object ownership setting for " + key)
        headers["x-amz-acl"] = OWNER_ACL
    try:
        request = Request(grant["put"], data=data, headers=headers, method="PUT")
        with opener.open(request, timeout=90) as reply:
            if reply.status != 200:
                raise AssetError(f"Unexpected upload status {reply.status} for {key}")
    except HTTPError as exc:
        with exc:
            if exc.code != 412:
                raise AssetError(f"Upload returned HTTP {exc.code}{error_code(exc)} for {key}") from None
    # A manually uploaded or older object may lack a full SHA-256 in its metadata.
    try:
        with opener.open(grant["get"], timeout=90) as reply:
            if reply.status != 200 or int(reply.headers.get("Content-Length", -1)) != len(data):
                raise AssetError("Remote size differs for " + key)
            if hashlib.file_digest(reply, "sha256").hexdigest() != row["sha256"]:
                raise AssetError("Remote checksum differs for " + key)
    except HTTPError as exc:
        with exc:
            raise AssetError(f"Readback returned HTTP {exc.code}{error_code(exc)} for {key}") from None


def visit_pack(pack, rows, visit):
    with ZipFile(pack) as archive:
        entries = {}
        for member in archive.infolist():
            if member.filename in entries:
                raise AssetError("Duplicate ZIP member: " + member.filename)
            entries[member.filename] = member
        for row in rows:
            member = entries.get("objects/" + row["sha256"]) or entries.get(row["browsePath"])
            if member is None or member.file_size != row["size"]:
                raise AssetError("Missing or incorrectly sized asset: " + row["label"])
            data = archive.read(member)
            extension = Path(row["browsePath"]).suffix.lower()
            if extension == ".glb":
                valid_header = (data[:8] == b"glTF\x02\x00\x00\x00"
                                and int.from_bytes(data[8:12], "little") == len(data))
            elif extension == ".webp":
                valid_header = (len(data) >= 20 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
                                and int.from_bytes(data[4:8], "little") + 8 == len(data)
                                and data[12:16] in (b"VP8 ", b"VP8L", b"VP8X"))
            else:
                raise AssetError("Unsupported wardrobe asset type: " + row["label"])
            if hashlib.sha256(data).hexdigest() != row["sha256"] or not valid_header:
                raise AssetError("Asset differs from the release: " + row["label"])
            if visit:
                visit(row, data)


def open_ticket(key_file, ticket):
    payload = subprocess.run(["openssl", "cms", "-decrypt", "-binary", "-inform", "DER", "-in",
                              str(ticket), "-inkey", str(key_file)], capture_output=True)
    if payload.returncode:
        raise AssetError("This private key cannot open the staging ticket")
    return json.loads(payload.stdout)


def send(pack, key_file, ticket, rows, opener=None):
    grants = open_ticket(key_file, ticket)
    opener = opener or build_opener(NoRedirect())
    for row in rows:
        for key in keys(row):
            if key not in grants:
                raise AssetError("The ticket and local catalog differ at " + row["label"])
            for method in ("put", "get"):
                checked_url(grants[key][method], key)
    visit_pack(pack, rows, None)
    def publish(row, data):
        for dest in keys(row):
            transfer(data, row, dest, grants[dest], opener)
        print("Verified " + row["browsePath"], flush=True)
    visit_pack(pack, rows, publish)


def make_recipient(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    key, cert = directory / "private.pem", directory / "recipient.pem"
    if key.exists() or cert.exists():
        raise AssetError("Choose an empty recipient directory")
    subprocess.run(["openssl", "req", "-new", "-x509", "-newkey", "rsa:3072", "-nodes",
                    "-days", "30", "-subj", "/CN=Avensky private wardrobe delivery",
                    "-keyout", str(key), "-out", str(cert)], check=True, stderr=subprocess.DEVNULL)
    return key, cert


def publish_auto(pack, rows, *, workflow=WORKFLOW, title="Wardrobe upload ", artifact="wardrobe-ticket"):
    visit_pack(pack, rows, None)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        key, cert = make_recipient(work)
        ident = hashlib.sha256(cert.read_bytes()).hexdigest()[:20]
        def gh(*args):
            return subprocess.check_output(["gh", *args, "--repo", REPO], text=True)
        gh("workflow", "run", workflow, "--ref", "main", "-f", "request_id=" + ident,
           "-f", "recipient=" + base64.b64encode(cert.read_bytes()).decode())
        for _ in range(36):
            runs = json.loads(gh("run", "list", "--workflow", workflow, "--branch", "main", "--limit", "100",
                                 "--json", "databaseId,displayTitle"))
            run = next((r for r in runs if r["displayTitle"] == title + ident), None)
            if run:
                break
            time.sleep(5)
        else:
            raise AssetError("GitHub did not return the requested staging run")
        run_id = str(run["databaseId"])
        print("Waiting for upload authorization: https://github.com/" + REPO + "/actions/runs/" + run_id, flush=True)
        for _ in range(120):
            status = json.loads(gh("run", "view", run_id, "--json", "status,conclusion"))
            if status["status"] == "completed":
                if status["conclusion"] != "success":
                    raise AssetError("Upload authorization " + str(status["conclusion"]) + ". See the run linked above.")
                break
            time.sleep(5)
        else:
            raise AssetError("Timed out waiting for GitHub upload authorization")
        gh("run", "download", run_id, "--name", artifact, "--dir", str(work))
        send(pack, key, work / "ticket.cms", rows)
        return run_id


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="action", required=True)
    publish = sub.add_parser("publish")
    publish.add_argument("pack", type=Path)
    rec = sub.add_parser("recipient")
    rec.add_argument("directory", type=Path)
    issue_args = sub.add_parser("issue")
    issue_args.add_argument("cert", type=Path)
    issue_args.add_argument("output", type=Path)
    issue_args.add_argument("--only", action="append", metavar="ID", help="Limit the ticket to these current catalog items")
    deliver = sub.add_parser("send")
    deliver.add_argument("pack", type=Path)
    deliver.add_argument("key", type=Path)
    deliver.add_argument("ticket", type=Path)
    for cmd in (publish, deliver):
        cmd.add_argument("--pending", action="store_true", help="Deliver a reviewed replacement before activating it in the game")
        cmd.add_argument("--only", action="append", metavar="ID", help="Deliver only these catalog items (repeatable)")
    args = cli.parse_args()
    if args.action == "recipient":
        make_recipient(args.directory)
        return
    rows = pack_rows(getattr(args, "only", None), getattr(args, "pending", False),
                     include_installed=args.action == "issue")
    if args.action == "issue":
        import boto3
        from botocore.config import Config
        s3 = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                          config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        if not args.only and (CATALOG / "pending-wardrobe.json").is_file():
            rows += pack_rows(pending=True, include_installed=True)
        issue(s3, rows, args.cert, args.output)
    elif args.action == "send":
        send(args.pack, args.key, args.ticket, rows)
    else:
        publish_auto(args.pack, rows)


if __name__ == "__main__":
    try:
        main()
    except (AssetError, OSError, URLError, subprocess.CalledProcessError) as error:
        # Never include a signed URL from an HTTP or network exception in logs.
        sys.exit(str(error) if isinstance(error, AssetError) else "Staging delivery failed: " + type(error).__name__)
