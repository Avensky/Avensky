"""Find and verify the existing River Mountains source without uploading.

Use the same AWS CLI operator profile as avensky_terrain_intake.py. This tool
only lists the established River prefix, reads object metadata, and streams a
selected object through SHA-256. It never writes or copies an S3 object.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading

BUCKET = "caring-vegan"
REGION = "us-west-2"
PREFIX = "staging/source/river-pass/"
KEY = re.compile(re.escape(PREFIX) + r"([a-f0-9]{64})/river pass\.zip\Z")
CHUNK = 4 * 1024 * 1024


class VerificationError(ValueError):
    def __init__(self, code, *, found=None):
        super().__init__(code)
        self.code, self.found = code, found


def selected_object(key, size, sha256=None):
    match = KEY.fullmatch(key) if isinstance(key, str) else None
    if not match or type(size) is not int or size < 22:
        raise VerificationError("invalid_source_locator")
    if sha256 is not None and sha256 != match[1]:
        raise VerificationError("receipt_digest_disagrees_with_key")
    return {"key": key, "bytes": size, "sha256": match[1]}


def from_receipt(path):
    """Accept the existing intake receipt, not arbitrary buckets or URLs."""
    if path.stat().st_size > 1024 * 1024:
        raise VerificationError("receipt_is_not_a_small_json_record")
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise VerificationError("receipt_is_not_a_json_object")
    row = data.get("river")
    if not isinstance(row, dict):
        raise VerificationError("receipt_has_no_river_source")
    prefix = f"s3://{BUCKET}/"
    uri = row.get("uri")
    if not isinstance(uri, str) or not uri.startswith(prefix):
        raise VerificationError("invalid_source_locator")
    return selected_object(uri[len(prefix):], row.get("bytes"), row.get("sha256"))


def aws_failure(stderr):
    if re.search(r"\((?:404|NoSuchKey|NotFound)\)", stderr):
        return VerificationError("source_missing", found=False)
    # AccessDenied can also mask a missing key. Never report it as absence.
    if re.search(r"AccessDenied|Forbidden|\(403\)", stderr):
        return VerificationError("storage_access_denied")
    return VerificationError("storage_read_failed")


class Reader:
    def __init__(self, profile):
        cli = shutil.which("aws")
        if not cli:
            raise VerificationError("aws_cli_unavailable_on_this_host")
        self.command = [cli, "--profile", profile, "--region", REGION,
                        "--no-cli-pager", "--cli-connect-timeout", "15",
                        "--cli-read-timeout", "90"]
        self.env = dict(os.environ, AWS_EC2_METADATA_DISABLED="true")

    def metadata(self, *args):
        try:
            result = subprocess.run(self.command + list(args), capture_output=True,
                                    text=True, timeout=120, env=self.env)
        except subprocess.TimeoutExpired as exc:
            raise VerificationError("storage_metadata_timeout") from exc
        if result.returncode:
            raise aws_failure(result.stderr)
        return json.loads(result.stdout)

    def locate(self):
        found, token = [], None
        # The source family is fixed; never enumerate another asset prefix.
        for _ in range(100):
            args = ["s3api", "list-objects-v2", "--bucket", BUCKET,
                    "--prefix", PREFIX, "--max-keys", "100", "--no-paginate",
                    "--output", "json"]
            if token:
                args += ["--continuation-token", token]
            page = self.metadata(*args)
            for row in page.get("Contents", []):
                if KEY.fullmatch(row.get("Key", "")):
                    found.append(selected_object(row["Key"], row["Size"]))
            if not page.get("IsTruncated"):
                return sorted(found, key=lambda row: row["key"])
            token = page.get("NextContinuationToken")
            if not isinstance(token, str) or not token:
                raise VerificationError("invalid_listing_continuation")
        raise VerificationError("source_listing_limit_reached")

    def head(self, key):
        return self.metadata("s3api", "head-object", "--bucket", BUCKET,
                             "--key", key, "--output", "json")

    def readback(self, row):
        uri = f"s3://{BUCKET}/{row['key']}"
        with tempfile.TemporaryFile() as errors:
            with subprocess.Popen(self.command + ["s3", "cp", uri, "-", "--only-show-errors"],
                                  stdout=subprocess.PIPE, stderr=errors, env=self.env) as process:
                expired = threading.Event()

                def stop():
                    expired.set()
                    process.kill()

                timer = threading.Timer(1800, stop)
                timer.daemon = True
                timer.start()
                try:
                    observed, header = read_source(process.stdout, row)
                    code = process.wait()
                except BaseException:
                    process.kill()
                    process.wait()
                    raise
                finally:
                    timer.cancel()
                if expired.is_set():
                    raise VerificationError("source_readback_timeout", found=True)
                if code:
                    errors.seek(0)
                    raise aws_failure(errors.read(16384).decode("utf-8", "replace"))
        return confirm_source(observed, header, row)


def read_source(stream, row):
    sha, length, header = hashlib.sha256(), 0, b""
    while block := stream.read(CHUNK):
        length += len(block)
        if length > row["bytes"]:
            raise VerificationError("source_longer_than_expected", found=True)
        if len(header) < 4:
            header += block[:4 - len(header)]
        sha.update(block)
    return {"bytes": length, "sha256": sha.hexdigest()}, header


def confirm_source(observed, header, row):
    if observed != {"bytes": row["bytes"], "sha256": row["sha256"]}:
        raise VerificationError("source_readback_mismatch", found=True)
    if header != b"PK\x03\x04":
        raise VerificationError("source_is_not_the_expected_zip", found=True)
    return observed


def hash_source(stream, row):
    return confirm_source(*read_source(stream, row), row)


def verify_metadata(reader, row):
    head = reader.head(row["key"])
    if head.get("ContentLength") != row["bytes"]:
        raise VerificationError("source_length_mismatch", found=True)
    claimed = head.get("Metadata", {}).get("sha256")
    if claimed and claimed != row["sha256"]:
        raise VerificationError("source_metadata_digest_mismatch", found=True)


def verify(reader, row):
    verify_metadata(reader, row)
    return reader.readback(row)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", default="avensky-lightsail",
                        help="existing operator profile used by the earlier terrain intake")
    choose = parser.add_mutually_exclusive_group()
    choose.add_argument("--receipt", type=Path, help="existing terrain-receipt.json; avoids bucket listing")
    choose.add_argument("--sha256", help="known River archive digest; avoids bucket listing")
    parser.add_argument("--list", action="store_true", help="only find source candidates; do not read archive bytes")
    parser.add_argument("--output", type=Path, help="write the small verification report outside the source folder")
    args = parser.parse_args()
    report = {"version": 1, "source_family": "river-pass", "bucket": BUCKET, "prefix": PREFIX,
              "status": "not_verified", "found": None, "verified": False,
              "runtime_activation": "not_checked", "candidates": [],
              "checked_at": datetime.now(timezone.utc).isoformat()}
    code = 1
    try:
        if args.receipt and args.output and args.receipt.resolve() == args.output.resolve():
            raise VerificationError("report_would_replace_original_receipt")
        reader = Reader(args.profile)
        if args.receipt:
            candidates = [from_receipt(args.receipt)]
        elif args.sha256:
            if not re.fullmatch(r"[a-f0-9]{64}", args.sha256):
                raise VerificationError("invalid_archive_digest")
            key = f"{PREFIX}{args.sha256}/river pass.zip"
            candidates = [selected_object(key, reader.head(key).get("ContentLength"), args.sha256)]
        else:
            candidates = reader.locate()
        report["candidates"] = candidates
        report["found"] = bool(candidates)
        if not candidates:
            raise VerificationError("no_source_candidate_in_this_prefix", found=False)
        if args.list:
            if args.receipt or args.sha256:
                verify_metadata(reader, candidates[0])
            report["status"], code = "located_not_verified", 0
        elif len(candidates) != 1:
            raise VerificationError("multiple_sources_choose_receipt_or_digest", found=True)
        else:
            report["observed"] = verify(reader, candidates[0])
            report.update(status="verified", found=True, verified=True)
            code = 0
    except VerificationError as exc:
        report.update(status="error", found=exc.found, error=exc.code)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        report.update(status="error", error="verification_not_completed")
    encoded = json.dumps(report, indent=2) + "\n"
    print(encoded, end="")
    if args.output and report.get("error") != "report_would_replace_original_receipt":
        args.output.write_text(encoded, encoding="utf-8")
    return code


if __name__ == "__main__":
    sys.exit(main())
