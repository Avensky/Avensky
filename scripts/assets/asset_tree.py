"""Inventory, back up and restore a dedicated game asset directory.

Large files use independent immutable parts. Small loose files share a part to
avoid a separate GitHub authorization for every texture. Names stay private.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import sys
import tempfile
import zipfile
from urllib.request import build_opener

import archive_tickets as tickets
import original_archives as legacy
from staging_upload import AssetError

PART = 256 * 1024**2
DIRECT_ZIP = 512 * 1024**2
SMALL = 8 * 1024**2
BUFFER = 1024**2
CITY = "american-city-packs.zip"
DISTRICTS = {"downtown_fbx.zip", "industrial_fbx.zip", "suburbs_fbx.zip"}


def safe(name):
    if (not isinstance(name, str) or not name or PureWindowsPath(name).drive
            or any(c in name for c in '\\:\x00<>"|?*')
            or any(not p or p.endswith((".", " ")) or PureWindowsPath(p).is_reserved()
                   for p in name.split("/"))):
        raise ValueError("Unsafe or nonportable asset path")


def inventory(root):
    if not root.is_dir() or legacy.linked(root):
        raise ValueError("Choose a dedicated local game folder")
    def fail(exc):
        raise exc
    result = {}
    for parent, folders, files in os.walk(root, onerror=fail):
        for n in folders + files:
            path = Path(parent) / n
            if legacy.linked(path):
                raise ValueError("Linked path in asset tree")
        for n in files:
            path = Path(parent) / n
            name = path.relative_to(root).as_posix()
            safe(name)
            if not path.is_file():
                raise ValueError("Non-regular source")
            s = path.stat()
            result[name] = (s.st_size, s.st_mtime_ns)
    if not result:
        raise ValueError("No files found")
    return dict(sorted(result.items()))


def describe(files):
    zips = [p for p in files if p.lower().endswith(".zip")]
    print(f"{len(files)} files ({len(zips)} ZIPs, {len(files)-len(zips)} loose files), "
          f"{sum(s for s, _ in files.values()):,} bytes before deduplication")
    for name, (size, _) in files.items():
        if size > legacy.MAX_BYTES or Path(name).name.lower() in DISTRICTS | {CITY}:
            label = "All-versions bundle" if Path(name).name.lower() == CITY else "Source"
            print(label, json.dumps(name), f"{size:,} bytes", flush=True)


def compare_city(root, files):
    # Compare nested ZIPs as raw bytes. Repacked folders may contain the same art.
    bundles = [p for p in files if Path(p).name.lower() == CITY]
    if len(bundles) != 1:
        raise ValueError("Select a folder containing exactly one american-city-packs.zip")
    with zipfile.ZipFile(root / bundles[0]) as archive:
        for name, (size, _) in files.items():
            if Path(name).name.lower() not in DISTRICTS:
                continue
            matches = [i for i in archive.infolist() if i.file_size == size and i.filename.lower().endswith(".zip")]
            same = False
            if matches:
                expected = legacy.fingerprint(root / name)[0]
                for entry in matches:
                    with archive.open(entry) as stream:
                        if hashlib.file_digest(stream, "sha256").hexdigest() == expected:
                            same = True
                            break
            print(json.dumps(name), "exact nested ZIP match" if same else "no exact nested ZIP confirmed")
    print("All source paths remain selected. This check never excludes files.")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encoded(index):
    return json.dumps(index, sort_keys=True, separators=(",", ":")).encode("ascii")


def ranges(size):
    for offset in range(0, size, PART):
        yield offset, min(PART, size-offset)


def local_blocks(root, name, offset, length):
    path = root / name
    if legacy.linked(path) or not path.resolve().is_relative_to(root.resolve()):
        raise ValueError("Source link changed")
    with path.open("rb") as src:
        src.seek(offset)
        while length:
            block = src.read(min(BUFFER, length))
            if not block:
                raise ValueError("Source truncated during backup")
            length -= len(block)
            yield block


def build(root, files, work, deliver, *, remote_blocks=None):
    """Buffer at most one batch plus one partial small-file pack on disk."""
    rows, seen, pending, pack = [], set(), [], []
    def queue(row, path):
        key = row["kind"], row["sha256"]
        if key in seen:
            path.unlink()
            return
        seen.add(key)
        if pending and (len(pending) >= tickets.LIMIT or
                        sum(r["size"] for r, _ in pending) + row["size"] > tickets.BATCH_BYTES):
            flush()
        pending.append((row, path))

    def flush():
        if pending:
            deliver(list(pending))
            for _, path in pending:
                path.unlink()
            pending.clear()

    def assemble(items, kind):
        sha = hashlib.sha256()
        with tempfile.NamedTemporaryFile(dir=work, delete=False) as out:
            for item, offset, length in items:
                name = item["path"]
                chunks = (remote_blocks(name, offset, length) if remote_blocks is not None
                          else local_blocks(root, name, offset, length))
                remaining = length
                for block in chunks:
                    if not block or len(block) > remaining:
                        raise ValueError("Unexpected source range")
                    remaining -= len(block)
                    sha.update(block)
                    item["hash"].update(block)
                    out.write(block)
                if remaining:
                    raise ValueError("Incomplete source range")
            obj = dict(kind=kind, sha256=sha.hexdigest(), size=out.tell())
        start = 0
        for item, _, length in items:
            item["parts"].append(dict(**obj, start=start, length=length))
            start += length
        queue(obj, Path(out.name))

    # Group by size first so duplicate candidates can share the same ranges.
    sizes, aliases = {}, {}
    for size, _ in files.values():
        sizes[size] = sizes.get(size, 0) + 1
    packed = 0
    for name, (size, _) in files.items():
        if remote_blocks is None and sizes[size] > 1 and size:
            key = legacy.fingerprint(root / name)
            if key in aliases:
                rows.append(dict(aliases[key], path=name))
                continue
        item = dict(path=name, size=size, hash=hashlib.sha256(), parts=[])
        rows.append(item)
        if not size:
            continue
        if remote_blocks is None and sizes[size] > 1:
            aliases[key] = item
        if name.lower().endswith(".zip") and size <= DIRECT_ZIP:
            assemble([(item, 0, size)], "zip")
        elif size <= SMALL:
            if packed + size > PART:
                assemble(pack, "part")
                pack, packed = [], 0
            pack.append((item, 0, size))
            packed += size
        else:
            for offset, length in ranges(size):
                assemble([(item, offset, length)], "part")
    if pack:
        assemble(pack, "part")
    flush()
    for row in rows:
        row["sha256"] = row.pop("hash").hexdigest()
    return {"version": 2, "files": rows}


def validate(index):
    if index.get("version") != 2 or not index.get("files"):
        raise ValueError("Expected a nonempty version 2 recovery index")
    names, objects = set(), {}
    for row in index["files"]:
        name = row["path"]
        safe(name)
        if (name in names or type(row["size"]) is not int or row["size"] < 0
                or not legacy.SHA.fullmatch(row["sha256"])):
            raise ValueError("Invalid recovery file")
        names.add(name)
        size = 0
        for part in row["parts"]:
            obj = {k: part[k] for k in ("sha256", "kind", "size")}
            if obj["kind"] not in ("zip", "part"):
                raise ValueError("Invalid component type")
            key = next(iter(tickets.objects([obj])))
            if (type(part["start"]) is not int or type(part["length"]) is not int
                    or part["start"] < 0 or part["length"] <= 0
                    or part["start"] + part["length"] > obj["size"]
                    or objects.setdefault(key, obj) != obj):
                raise ValueError("Invalid component range")
            size += part["length"]
        if size != row["size"]:
            raise ValueError("Incomplete recovery file")
    return objects


def ticket_sender(work):
    if not tickets.github_ready():
        raise AssetError("Sign in to the GitHub CLI on the source computer")
    key, cert = tickets.make_recipient(work)
    public = base64.b64encode(cert.read_bytes()).decode("ascii")
    http = build_opener(tickets.NoRedirect())
    def deliver(pairs):
        batch = [r for r, _ in pairs]
        grants = tickets.authorize(batch, key, public)
        for row, path in pairs:
            dest = next(iter(tickets.objects([row])))
            tickets.send(http, row, path, grants[dest])
            print("Verified", row["sha256"], row["size"], flush=True)
    return deliver


def finish(index, work, deliver):
    data = encoded(index)
    manifest = work / "index.json"
    manifest.write_bytes(data)
    deliver([(dict(kind="json", sha256=digest(data), size=len(data)), manifest)])
    print("Backup verified. Save this recovery index ID separately", digest(data))


def publish(root, files):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        if root.resolve() in work.resolve().parents:
            raise ValueError("Use a source directory outside the temporary workspace")
        deliver = ticket_sender(work)
        index = build(root, files, work, deliver)
        validate(index)
        changed = inventory(root) != files or any(
            legacy.fingerprint(root / r["path"]) != (r["sha256"], r["size"])
            for r in index["files"]
        )
        if changed or inventory(root) != files:
            raise ValueError("Source changed. Rerun before relying on this backup")
        finish(index, work, deliver)


def recover(index_id, dest, profile=None):
    if not legacy.SHA.fullmatch(index_id):
        raise ValueError("Expected the recovery index SHA-256")
    dest = dest.absolute()
    legacy.check_destination(dest)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        work = Path(tmp)
        index = legacy.transfer(work, profile, f"indexes/{index_id}.json", index_id)
        (work / "readback").unlink()
        validate(index)
        output = work / "files"
        output.mkdir()
        last = None
        for row in index["files"]:
            path = output / row["path"]
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as out:
                for p in row["parts"]:
                    key = ("parts/" + p["sha256"] + ".part" if p["kind"] == "part"
                           else "sha256/" + p["sha256"] + ".zip")
                    if last != key:
                        legacy.transfer(work, profile, key, p["sha256"], p["size"], keep=True)
                        (work / p["sha256"]).replace(work / "part")
                        last = key
                    with (work / "part").open("rb") as src:
                        src.seek(p["start"])
                        remaining = p["length"]
                        while remaining:
                            block = src.read(min(remaining, BUFFER))
                            if not block:
                                raise ValueError("Incomplete component")
                            remaining -= len(block)
                            out.write(block)
            if legacy.fingerprint(path) != (row["sha256"], row["size"]):
                raise ValueError("Original file verification failed")
        legacy.check_destination(dest)
        if dest.exists():
            # An empty existing directory is kept. Never replace any file.
            for row in index["files"]:
                path = dest / row["path"]
                path.parent.mkdir(parents=True, exist_ok=True)
                if not path.resolve().is_relative_to(dest.resolve()):
                    raise ValueError("Unexpected destination link")
                os.link(output / row["path"], path)
        else:
            output.rename(dest)
        print("Restored and verified", len(index["files"]), "files")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for command in ("inventory", "publish"):
        cmd = sub.add_parser(command)
        cmd.add_argument("root", type=Path)
        if command == "inventory":
            cmd.add_argument("--compare-city", action="store_true")
    cmd = sub.add_parser("restore")
    cmd.add_argument("index_id")
    cmd.add_argument("destination", type=Path)
    cmd.add_argument("--profile")
    args = parser.parse_args()
    if args.action == "restore":
        return recover(args.index_id, args.destination, args.profile)
    files = inventory(args.root)
    describe(files)
    if args.action == "publish":
        publish(args.root, files)
    elif args.compare_city:
        compare_city(args.root, files)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # SDK and HTTP exceptions may include signed URLs.
        reason = str(exc) if type(exc) in (ValueError, AssetError) else type(exc).__name__
        sys.exit("Operation unconfirmed. Keep the originals. " + reason)
