"""Rebuild the four reviewed private Electra Glide exports on a hosted runner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import urllib.error
import urllib.parse
import urllib.request
import zipfile

from staging_upload import read_manifest, verify_file

BUCKET = "caring-vegan"
PREFIX = "staging/objects/"
TICKET = PREFIX + "private-build-handoffs/electra-glide-1028.json"
BRIDGE = "avensky-asset-bridge-385474888586"
KIT_SHA = "cdc1a43b97bc9bc9416b3bae2834a2bdaf5669ba3d7cd8291169477d4f6ce13e"
KIT_SIZE = 18_627
VIEWER_SIZE = 54_694_976
NAMES = dict(zip(("hp", "la", "dorian", "vesper"), ("13.glb", "14.glb", "Dorian.glb", "Vesper.glb")))


def pins(manifest):
    records = read_manifest(manifest)
    urls = {f"/models/staging-driving/electra-glide-{kind}.glb": name for kind, name in NAMES.items()}
    if records.keys() != urls.keys():
        raise ValueError("Expected the four reviewed release paths")
    return [(url, urls[url], records[url]) for url in urls]


def policy(manifest, mode):
    arn = f"arn:aws:s3:::{BUCKET}/"
    if mode == "reader-policy":
        rules = [{"Effect": "Allow", "Action": "s3:GetObject", "Resource": arn + TICKET}]
    else:
        keys = [arn + PREFIX + digest for _, _, (digest, _) in pins(manifest)]
        rules = [
            {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"], "Resource": keys},
            {"Effect": "Allow", "Action": "s3:PutObjectAcl", "Resource": keys, "Condition":
                {"StringEquals": {"s3:x-amz-acl": "bucket-owner-full-control"}}},
        ]
    return {"Version": "2012-10-17", "Statement": rules}


def valid_bridge_url(url):
    try:
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https" or not parts.query or parts.fragment:
            return False
        hosts = ("s3.us-west-2.amazonaws.com", "s3-us-west-2.amazonaws.com", "s3.amazonaws.com")
        if parts.netloc in hosts:
            path = parts.path.removeprefix("/" + BRIDGE)
            if path == parts.path:
                return False
        elif parts.netloc in [BRIDGE + "." + host for host in hosts]:
            path = parts.path
        else:
            return False
        return re.fullmatch(r"/cache/pc-props/[0-9a-f]{32}/asset", path) is not None
    except (TypeError, ValueError):
        return False


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch_input(url, destination, expected_size):
    if not isinstance(url, str) or not valid_bridge_url(url):
        raise ValueError("Unexpected private bridge endpoint")
    try:
        with urllib.request.build_opener(NoRedirect).open(url, timeout=45) as stream:
            if stream.status != 200 or stream.headers.get("Content-Length") != str(expected_size):
                raise ValueError("Input size mismatch")
            remaining = expected_size
            with destination.open("xb") as out:
                while remaining:
                    block = stream.read(min(1 << 20, remaining))
                    if not block:
                        raise ValueError("Incomplete input")
                    out.write(block)
                    remaining -= len(block)
                if stream.read(1):
                    raise ValueError("Oversized input")
    except (OSError, ValueError, urllib.error.URLError) as error:
        # urllib exceptions can contain the complete signed URL.
        raise RuntimeError(f"Private bridge download failed for {destination.name} ({type(error).__name__})") from None


def s3_get(key, destination):
    subprocess.run(["aws", "s3api", "get-object", "--region", "us-west-2",
                    "--bucket", BUCKET, "--key", key, str(destination)], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def receive(work):
    work.mkdir(mode=0o700, parents=True, exist_ok=True)
    with TemporaryDirectory(dir=work) as scratch:
        ticket = Path(scratch) / "transfer"
        s3_get(TICKET, ticket)
        if ticket.stat().st_size > 32_768:
            raise ValueError("Oversized transfer ticket")
        links = json.loads(ticket.read_bytes())
        if not isinstance(links, dict) or set(links) != {"kit", "viewer"}:
            raise ValueError("Expected two private bridge inputs")
        archive = Path(scratch) / "kit.zip"
        fetch_input(links["kit"], archive, KIT_SIZE)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != KIT_SHA:
            raise ValueError("Private rebuild kit digest mismatch")
        with zipfile.ZipFile(archive) as kit:
            if sum(item.file_size for item in kit.infolist()) > 1 << 20:
                raise ValueError("Unexpected expanded kit size")
            kit.extractall(work / "kit")
        fetch_input(links["viewer"], work / "viewer.html", VIEWER_SIZE)


def prepare(work, manifest):
    source = work / "out"
    files = []
    for url, name, expected in pins(manifest):
        verify_file(source / name, url, expected)
        files.append((source / name, Path(url).name))
    target = work / "export"
    target.mkdir()
    for local, name in files:
        os.link(local, target / name)


def readback(work, manifest):
    with TemporaryDirectory(dir=work) as scratch:
        for url, name, (digest, size) in pins(manifest):
            local = Path(scratch) / name
            s3_get(PREFIX + digest, local)
            verify_file(local, url, (digest, size))
            print(f"{Path(url).name}  {size} bytes  sha256={digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["reader-policy", "publisher-policy", "receive", "prepare", "readback"])
    parser.add_argument("manifest", type=Path)
    parser.add_argument("work", type=Path, nargs="?")
    args = parser.parse_args()
    if args.action.endswith("-policy"):
        print(json.dumps(policy(args.manifest, args.action), separators=(",", ":")))
    elif args.work is None:
        parser.error("a work directory is required")
    elif args.action == "receive":
        receive(args.work)
    elif args.action == "prepare":
        prepare(args.work, args.manifest)
    else:
        readback(args.work, args.manifest)
