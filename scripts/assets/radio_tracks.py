"""Verify or publish only the approved full-length staging radio recordings."""

import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re

from regional_payload_delivery import get_object, publish_object, read_object
from verify_rook_storage import BUCKET, VerificationError, storage_client, unique_object

ROOT = Path(__file__).resolve().parents[2] / "frontend"
PINS = "68883ca4241b2c69c85d9fd1fca6b4dceb92a9fa91c6d9aa7ba325ae82d2cd5c"
BATCHES = 6


@dataclass(frozen=True)
class Track:
    file: str
    sha256: str
    size: int

    @property
    def key(self):
        return "staging/objects/" + self.sha256

    def metadata(self):
        return {"file": self.file, "sha256": self.sha256, "size": self.size}

    @property
    def data(self):
        path = ROOT / "public/audio/radio" / self.file
        if path.is_symlink() or path.stat().st_size != self.size:
            raise VerificationError("invalid_radio_file")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != self.sha256:
            raise VerificationError("radio_digest_mismatch")
        return data


def tracks():
    rows = json.loads((ROOT / "scripts/radio-media.json").read_text(), object_pairs_hook=unique_object)
    result = [Track(r["file"], r["sha256"], r["bytes"]) for r in rows]
    if len(result) != 90 or len({t.sha256 for t in result}) != 90:
        raise VerificationError("unexpected_radio_count")
    for t in result:
        if (not re.fullmatch("[a-f0-9]{64}", t.sha256)
                or not re.fullmatch(r"[a-z0-9-]+-" + t.sha256[:12] + r"\.(mp3|m4a)", t.file)
                or type(t.size) is not int or not 0 < t.size <= 12 * 1024 * 1024):
            raise VerificationError("invalid_radio_manifest")
    if hashlib.sha256("".join(t.sha256 for t in result).encode()).hexdigest() != PINS:
        raise VerificationError("unapproved_radio_revision")
    return result


def policy(batch, *, write=False):
    # Fifteen exact digest keys per session fit within the STS policy limit.
    value = json.dumps({"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow",
        "Action": ["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"] if write else ["s3:GetObject"],
        "Resource": [f"arn:aws:s3:::{BUCKET}/{track.key}" for track in batch],
    }]}, separators=(",", ":"))
    if len(value) > 2048:
        raise VerificationError("session_policy_too_large")
    return value


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check", "scope", "read-scope", "read", "publish"])
    parser.add_argument("batch", type=int, choices=range(BATCHES))
    args = parser.parse_args()
    batch = tracks()[args.batch::BATCHES]
    scope = policy(batch, write=args.command in ("scope", "publish"))
    if args.command in ("scope", "read-scope"):
        print(scope)
    else:
        client = storage_client() if args.command in ("read", "publish") else None
        for track in batch:
            if client is None:
                if len(track.data) != track.size:
                    raise VerificationError("radio_size_mismatch")
            elif args.command == "read":
                _, data = read_object(get_object(client, track.key), track, retain=True)
                destination = ROOT / "public/audio/radio" / track.file
                destination.parent.mkdir(parents=True, exist_ok=True)
                # Require fresh storage bytes. Never reuse a local or downloaded file.
                with destination.open("xb") as stream:
                    stream.write(data)
            else:
                receipt = publish_object(client, track)
                print(json.dumps(receipt, separators=(",", ":")))
        print(f"{args.command} complete for {len(batch)} tracks, {sum(t.size for t in batch)} bytes")
