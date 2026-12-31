"""Publish only the reviewed boxer bank using the private garage transfer protocol."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from garage_audio_delivery import send
from staging_upload import AssetError
from wardrobe_delivery import BUCKET, REGION, issue, keys

NAME = "BRZ-Recordings.wav"
DIGEST = "a7e3ee4455cc7e8e93dae72266fff30eac8eb1f3b2b63528072270922e176eb4"
ROW = {"sha256": DIGEST, "size": 253100, "browsePath": f"audio/vehicle-engines/brz--{DIGEST[:12]}.wav"}
CERT = Path(__file__).with_name("boxer-audio-recipient.pem")


def policy(read_only=False):
    operations = ["s3:GetObject"]
    if not read_only:
        operations += ["s3:PutObject", "s3:PutObjectAcl"]
    return {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": operations,
        "Resource": [f"arn:aws:s3:::{BUCKET}/{key}" for key in keys(ROW)],
    }]}


def receipt(key):
    print(json.dumps({"key": key, "size": ROW["size"], "sha256": DIGEST, "verified": True}))


def verify(s3):
    for key in keys(ROW):
        response = s3.get_object(Bucket=BUCKET, Key=key)
        with response["Body"] as stream:
            data = stream.read(ROW["size"] + 1)
        if len(data) != ROW["size"] or hashlib.sha256(data).hexdigest() != DIGEST:
            raise AssetError("Unexpected boxer audio readback for " + key)
        receipt(key)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("policy").add_argument("--read-only", action="store_true")
    commands.add_parser("issue").add_argument("output", type=Path)
    commands.add_parser("verify")
    deliver = commands.add_parser("send")
    for arg in ("source", "key", "ticket"):
        deliver.add_argument(arg, type=Path)
    args = parser.parse_args()
    if args.command == "policy":
        print(json.dumps(policy(args.read_only), separators=(",", ":")))
    elif args.command == "send":
        send(args.source, args.key, args.ticket, {NAME: ROW})
        for key in keys(ROW):
            receipt(key)
    else:
        import boto3
        from botocore.config import Config

        s3 = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                          config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
        if args.command == "verify":
            verify(s3)
        else:
            subprocess.run(["openssl", "x509", "-in", str(CERT), "-noout", "-checkend", "900"], check=True)
            issue(s3, [ROW], CERT, args.output)


if __name__ == "__main__":
    try:
        main()
    except AssetError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        # Do not print signed request URLs from transport failures.
        sys.exit("Boxer audio delivery failed (" + type(exc).__name__ + ")")
