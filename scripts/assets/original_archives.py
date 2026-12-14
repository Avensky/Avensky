#!/usr/bin/env python3
"""Back up a dedicated folder of Avensky source ZIPs. No writes without --upload.

Run on the computer holding the originals. Keep the printed recovery index ID.
The private index maps relative file names to exact ZIPs, including duplicates.
Verification downloads and hashes each unique ZIP without extracting its contents.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

PREFIX = "staging/objects/originals/"
MAX_BYTES = 5_000_000_000  # Single PUT only. Never silently skip an oversized source.
SHA = re.compile("[0-9a-f]{64}")


def linked(path):
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def fingerprint(path):
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            size += len(chunk)
            digest.update(chunk)
    return digest.hexdigest(), size


def scan(root):
    if not root.is_dir():
        raise ValueError("Choose a dedicated local folder containing Avensky ZIPs")

    def fail(exc):
        raise exc  # os.walk otherwise silently skips inaccessible directories.

    files = []
    for directory, folders, names in os.walk(root, onerror=fail):
        for name in folders + [n for n in names if n.lower().endswith(".zip")]:
            path = Path(directory) / name
            if linked(path):
                raise ValueError("Refusing linked files or folders in the archive source")
            if name in folders:
                continue
            if not path.is_file():
                raise ValueError("Expected a regular ZIP file")
            before = path.stat()
            if before.st_size > MAX_BYTES:
                raise ValueError(f"{name!r} exceeds the 5 GB single upload limit. Multipart backup required")
            with zipfile.ZipFile(path) as archive:
                if not archive.infolist():
                    raise ValueError(f"Empty ZIP {name!r}")
            digest, size = fingerprint(path)
            if size != before.st_size or before.st_mtime_ns != path.stat().st_mtime_ns:
                raise ValueError("A ZIP changed during inventory. Wait for local sync and retry")
            files.append({"path": path.relative_to(root).as_posix(), "size": size, "sha256": digest})
    return {"version": 1, "files": sorted(files, key=lambda f: f["path"])}


def validate(index):
    if (not isinstance(index, dict) or index.get("version") != 1
            or not isinstance(index.get("files"), list) or not index["files"]):
        raise ValueError("Expected a nonempty ZIP inventory")
    unique, paths = {}, set()
    for item in index["files"]:
        if not isinstance(item, dict):
            raise ValueError("Invalid recovery entry")
        name, digest, size = (item.get(k) for k in ("path", "sha256", "size"))
        if (not isinstance(name, str) or not name.lower().endswith(".zip")
                or any(c in name for c in "\\\x00:") or PureWindowsPath(name).drive
                or any(not part or part.endswith((".", " ")) for part in name.split("/"))
                or any(re.fullmatch(r"(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])", part.split(".")[0].strip(), re.I)
                       for part in name.split("/")) or name in paths
                or not isinstance(digest, str) or not SHA.fullmatch(digest)
                or type(size) is not int or not 0 < size <= MAX_BYTES):
            raise ValueError("Invalid recovery entry")
        paths.add(name)
        if unique.setdefault(digest, item)["size"] != size:
            raise ValueError("Conflicting sizes for one digest")
    return unique


def transfer(work, profile, key, digest, size=None, source=None, keep=False):
    """Conditional create if requested. Always verify bytes, including on a retry."""
    cmd = ["aws"] + (["--profile", profile] if profile else []) + ["s3api"]
    opts = ["--bucket", "caring-vegan", "--key", PREFIX + key, "--region", "us-west-2", "--no-cli-pager"]

    def call(operation, *args):
        result = subprocess.run([*cmd, operation, *opts, *args], capture_output=True, text=True)
        if result.returncode:
            if operation == "put-object" and "(PreconditionFailed)" in result.stderr:
                return
            code = re.search(r"\(([A-Za-z0-9]+)\)", result.stderr)
            raise ValueError(f"{operation} failed for {digest} ({code[1] if code else 'AWS CLI error'})")

    if source:
        call("put-object", "--body", str(source), "--if-none-match", "*",
             "--acl", "bucket-owner-full-control", "--checksum-algorithm", "SHA256",
             "--checksum-sha256", base64.b64encode(bytes.fromhex(digest)).decode("ascii"))
    downloaded = work / "readback"
    call("get-object", str(downloaded))
    actual, length = fingerprint(downloaded)
    if actual != digest or (size is not None and size != length):
        raise ValueError("Remote SHA-256 or size mismatch for " + digest)
    if key.startswith("indexes/"):
        return json.loads(downloaded.read_bytes())
    if keep:
        downloaded.rename(work / digest)
    else:
        downloaded.unlink()
    print(f"Verified {digest} ({length:,} bytes)", flush=True)


def check_destination(folder):
    if ".." in folder.parts or any(linked(p) for p in (folder, *folder.parents)):
        raise ValueError("Choose a restore folder without links or parent traversal")
    if not folder.parent.is_dir() or (folder.exists() and (not folder.is_dir() or any(folder.iterdir()))):
        raise ValueError("Restore into a new or empty folder under an existing directory")


def restore(work, index, folder):
    # Download and verify every distinct blob before creating any restored files.
    check_destination(folder)
    folder.mkdir(mode=0o700, exist_ok=True)
    for item in index["files"]:
        parent = folder
        *parts, name = item["path"].split("/")
        for part in parts:
            parent = parent / part
            if linked(parent):
                raise ValueError("Refusing a link inside the restore folder")
            parent.mkdir(mode=0o700, exist_ok=True)
        path = parent / name
        if linked(path) or not path.resolve().is_relative_to(folder.resolve()):
            raise ValueError("Unsafe restore path")
        with (work / item["sha256"]).open("rb") as src, path.open("xb") as out:
            shutil.copyfileobj(src, out, 1024 * 1024)
        if fingerprint(path) != (item["sha256"], item["size"]):
            raise ValueError("Restored file failed verification")
    print("Restored and checked", len(index["files"]), "ZIPs")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--source", type=Path, help="Game-only folder of ZIPs, recursively scanned")
    group.add_argument("--verify-index", help="Read back a private recovery index SHA-256 and all ZIPs")
    parser.add_argument("--upload", action="store_true", help="Create missing archives and a private recovery index")
    parser.add_argument("--show-files", action="store_true", help="Print private relative paths, sizes and hashes locally")
    parser.add_argument("--restore", type=Path, help="With --verify-index, restore ZIPs into a new or empty folder")
    parser.add_argument("--profile", help="AWS CLI profile, default uses the existing operator identity")
    args = parser.parse_args(argv)
    if args.upload and not args.source:
        parser.error("--upload requires --source")
    if args.verify_index is not None and not SHA.fullmatch(args.verify_index):
        parser.error("Expected an index SHA-256")
    if args.restore:
        if not args.verify_index:
            parser.error("--restore requires --verify-index")
        args.restore = args.restore.absolute()
        check_destination(args.restore)
    with tempfile.TemporaryDirectory(dir=args.restore.parent if args.restore else None) as tmp:
        work = Path(tmp)
        if args.source:
            index = scan(args.source)
            data = json.dumps(index, sort_keys=True, separators=(",", ":")).encode("ascii")
            idx = hashlib.sha256(data).hexdigest()
        else:
            idx = args.verify_index
            index = transfer(work, args.profile, f"indexes/{idx}.json", idx)
            (work / "readback").unlink()
        unique = validate(index)
        if args.show_files:
            for item in index["files"]:
                print(json.dumps(item, sort_keys=True))
        print(f"{len(index['files'])} ZIP paths, {len(unique)} unique, "
              f"{sum(item['size'] for item in unique.values()):,} unique bytes", flush=True)
        if args.source and not args.upload:
            print("Local scan only. No uploads or remote checks. Proposed index ID", idx)
            return
        for digest, item in unique.items():
            path = args.source / item["path"] if args.upload else None
            transfer(work, args.profile, f"sha256/{digest}.zip", digest, item["size"], path, keep=bool(args.restore))
        if args.restore:
            restore(work, index, args.restore)
        if args.upload:
            if scan(args.source) != index:
                raise ValueError("Source changed during backup. Rescan before publishing the recovery index")
            manifest = work / "index.json"
            manifest.write_bytes(data)
            transfer(work, args.profile, f"indexes/{idx}.json", idx, len(data), manifest)
        print("Full readback passed. Save this private recovery index ID", idx)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        sys.exit(f"Archive backup unconfirmed. Keep all originals. {error}")
