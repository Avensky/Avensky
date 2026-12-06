#!/usr/bin/env python3
"""Keep a bounded set of published staging chunks reachable after a symlink swap.

Only each release's original, hashed /assets files are inherited. Its older
inherited files are deliberately excluded, so repeated builds cannot accumulate
an unbounded history. This runs in Actions; the installed receiver is unchanged.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import tarfile
import tempfile
import time


MANIFEST = "frontend-assets.json"
MAX_RELEASES = 3
MAX_RUNS = 20
MAX_ASSET_BYTES = 128 * 1024 * 1024
MAX_ARCHIVE_BYTES = 512 * 1024 * 1024
MAX_ENTRIES = 20_000
SHA = re.compile(r"[a-f0-9]{40}")
DIGEST = re.compile(r"[a-f0-9]{64}")
# Vite's content-addressed output only. Public files, models and HTML never join
# this lifetime extension, even if someone puts them beside the build chunks.
ASSET = re.compile(r"assets/[\w.-]+-[\w-]{8,}\.(?:js|css|json|wasm|png|jpe?g|webp|avif|svg|woff2?|ttf|otf|mp3|ogg|wav|m4a)", re.ASCII)


def warning(message):
    print("::warning::Staging chunk retention: " + message)


def record(data):
    return {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}


def current_assets(web, commit):
    if not SHA.fullmatch(commit):
        raise ValueError("Expected a full current commit SHA")
    if not (web / "index.html").is_file() or (web / MANIFEST).exists():
        raise ValueError("Chunk retention requires a fresh frontend build")
    if (web / "assets").is_symlink():
        raise ValueError("The current build contains an asset symlink")
    assets = {}
    total = 0
    for file in sorted((web / "assets").rglob("*")):
        if file.is_symlink():
            raise ValueError("The current build contains an asset symlink")
        if file.is_dir():
            continue
        name = file.relative_to(web).as_posix()
        if not file.is_file() or not ASSET.fullmatch(name):
            raise ValueError("The current build has a non-hashed or unsupported asset: " + name)
        total += file.stat().st_size
        if total > MAX_ASSET_BYTES or len(assets) >= MAX_ENTRIES:
            raise ValueError("The current build exceeds the frontend asset budget")
        assets[name] = record(file.read_bytes())
    if not assets:
        raise ValueError("The current build has no hashed frontend assets")
    return {"schema": 1, "commit": commit, "assets": assets}


def read_release(archive, commit):
    """Validate in memory; never extract an old archive over the current build."""
    files = {}
    metadata = manifest = None
    count = total = asset_bytes = 0
    seen = set()
    with tarfile.open(archive, "r|gz") as source:
        for entry in source:
            count += 1
            total += entry.size
            path = PurePosixPath(entry.name)
            name = path.as_posix()
            if (count > MAX_ENTRIES or total > MAX_ARCHIVE_BYTES or path.is_absolute()
                    or ".." in path.parts or "\\" in entry.name or not path.parts
                    or name in seen or (path.parts[0] != "web" and name not in {"bundle.json", "asset-release.json"})
                    or not (entry.isdir() or entry.isfile()) or path.suffix.lower() == ".glb"
                    or ".asset-release" in path.parts):
                raise ValueError("Unsafe or oversized prior staging archive")
            seen.add(name)
            if not entry.isfile():
                continue
            if name in {"bundle.json", "web/" + MANIFEST}:
                if entry.size > 2 * 1024 * 1024:
                    raise ValueError("Oversized prior release metadata")
                value = json.load(source.extractfile(entry))
                if name == "bundle.json":
                    metadata = value
                else:
                    manifest = value
            elif name.startswith("web/assets/"):
                asset = name.removeprefix("web/")
                if not ASSET.fullmatch(asset):
                    raise ValueError("Prior release has a non-hashed frontend asset")
                asset_bytes += entry.size
                if asset_bytes > 2 * MAX_ASSET_BYTES:
                    raise ValueError("Prior release exceeds the frontend asset budget")
                files[asset] = source.extractfile(entry).read()
    if not isinstance(metadata, dict) or metadata.get("commit") != commit or metadata.get("environment") != "staging":
        raise ValueError("Prior archive does not match its published staging commit")
    if metadata.get("frontendAssets") not in {None, MANIFEST}:
        raise ValueError("Unknown prior frontend asset inventory")
    if manifest is None:
        if metadata.get("frontendAssets"):
            raise ValueError("Prior bundle is missing its original-asset manifest")
        # Migration: old workflow archives contain only their own build output.
        return files
    if (not isinstance(manifest, dict) or manifest.get("schema") != 1 or manifest.get("commit") != commit
            or not isinstance(manifest.get("assets"), dict) or not manifest["assets"]):
        raise ValueError("Invalid prior original-asset manifest")
    originals = {}
    for name, expected in manifest["assets"].items():
        if (not ASSET.fullmatch(name) or name not in files or not isinstance(expected, dict)
                or not isinstance(expected.get("sha256"), str) or not DIGEST.fullmatch(expected["sha256"])
                or expected != record(files[name])):
            raise ValueError("Prior original-asset digest or size mismatch")
        originals[name] = files[name]
    return originals


def current_archive_usage(web, include_files):
    """Count the extracted bytes and members the receiver sees before inheritance."""
    if web.is_symlink() or not web.is_dir():
        raise ValueError("The current web root must be a directory")
    size, entries = 0, 1  # tar includes the web directory itself
    for path in web.rglob("*"):
        info = path.lstat()
        if stat.S_ISREG(info.st_mode):
            size += info.st_size
        elif not stat.S_ISDIR(info.st_mode):
            raise ValueError(f"The current staging archive contains a non-regular member: {path}")
        entries += 1
    for path in include_files:
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode):
            raise ValueError(f"Staging release metadata must be a regular file: {path}")
        size += info.st_size
        entries += 1
    return size, entries


def inventory_bytes(manifest, retained):
    return (json.dumps({**manifest, "retained_releases": retained}, sort_keys=True) + "\n").encode("utf-8")


def retain(web, manifest, releases, *, include_files=()):
    plan = {}
    retained = []
    retained_bytes = 0
    base_bytes, base_entries = current_archive_usage(web, include_files)
    inventory = inventory_bytes(manifest, retained)
    base_entries += 1  # web/frontend-assets.json
    if base_bytes + len(inventory) > MAX_ARCHIVE_BYTES or base_entries > MAX_ENTRIES:
        raise ValueError(f"Current staging bundle exceeds the receiver limits before retention: "
                         f"{base_bytes + len(inventory)} bytes, {base_entries} entries")
    for commit, archive in releases:
        if commit == manifest["commit"] or commit in retained:
            continue
        try:
            assets = read_release(archive, commit)
            if not assets:
                raise ValueError("No original chunks")
        except (ValueError, TypeError, OSError, tarfile.TarError) as error:
            warning(f"skipped {commit[:12]}: {error}")
            continue
        additional = {}
        for name, data in assets.items():
            existing = manifest["assets"].get(name) or (record(plan[name]) if name in plan else None)
            if existing and existing != record(data):
                # A content-addressed URL must never change its bytes. Failing
                # the build is safer than choosing which open tab should break.
                raise ValueError("Immutable frontend asset collision: " + name)
            if not existing:
                additional[name] = data
        size = sum(len(data) for data in additional.values())
        if retained_bytes + size > MAX_ASSET_BYTES:
            warning(f"skipped {commit[:12]}: retained asset budget is full")
            continue
        candidate_inventory = inventory_bytes(manifest, [*retained, commit])
        # The approved inherited names are direct children of the existing assets directory.
        total_entries = base_entries + len(plan) + len(additional)
        total_bytes = base_bytes + retained_bytes + size + len(candidate_inventory)
        if total_bytes > MAX_ARCHIVE_BYTES or total_entries > MAX_ENTRIES:
            warning(f"skipped {commit[:12]}: staging archive would contain "
                    f"{total_bytes} bytes and {total_entries} entries")
            continue
        plan.update(additional)
        retained_bytes += size
        retained.append(commit)
        inventory = candidate_inventory
        if len(retained) == MAX_RELEASES:
            break
    for name, data in plan.items():
        output = web / name
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("xb") as file:
            file.write(data)
    # This inventory always describes the new build BEFORE inheritance.
    (web / MANIFEST).write_bytes(inventory)
    print(f"Retained {len(plan)} chunks from {len(retained)} published staging releases ({retained_bytes} bytes)")
    return retained


def gh(*args):
    result = subprocess.run(["gh", *args], check=True, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=45)
    return result.stdout.decode("utf-8")


def published_archives(repository, directory):
    """Choose actual publications, not successful superseded build runs."""
    deadline = time.monotonic() + 180

    def request(*args):
        if time.monotonic() >= deadline:
            raise subprocess.TimeoutExpired("staging release history", 180)
        return gh(*args)

    try:
        runs = json.loads(request("api", f"repos/{repository}/actions/workflows/deploy-staging.yml/runs?branch=main&status=success&per_page={MAX_RUNS}"))["workflow_runs"]
        if not isinstance(runs, list):
            raise ValueError("Invalid workflow history")
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
        warning("release history is unavailable; current assets are still validated")
        return
    for run in runs[:MAX_RUNS]:
        if time.monotonic() >= deadline:
            warning("release history time budget ended; keeping the verified releases found so far")
            break
        if not isinstance(run, dict):
            continue
        commit = run.get("head_sha", "")
        if (not isinstance(commit, str) or not SHA.fullmatch(commit) or run.get("head_branch") != "main"
                or run.get("status") != "completed" or run.get("conclusion") != "success"):
            continue
        try:
            run_id = str(int(run["id"]))
            artifacts = json.loads(request("api", f"repos/{repository}/actions/runs/{run_id}/artifacts?per_page=100"))["artifacts"]
            artifacts = {item["name"]: item for item in artifacts if not item.get("expired")}
            if "staging-frontend" not in artifacts:
                continue
            target = directory / run_id
            target.mkdir()
            if "staging-published" in artifacts:
                receipt = target / "receipt"
                request("run", "download", run_id, "--repo", repository, "--name", "staging-published", "--dir", str(receipt))
                published = json.loads((receipt / "published.json").read_text(encoding="utf-8"))
                if published != {"environment": "staging", "commit": commit}:
                    raise ValueError("Published receipt does not match its workflow")
            else:
                # Only older workflows lack receipts. Their successful job can
                # also mean "superseded": require the receiver's success line.
                jobs = json.loads(request("api", f"repos/{repository}/actions/runs/{run_id}/jobs?per_page=100"))["jobs"]
                publisher = next((job for job in jobs if job.get("name") == "publish-staging" and job.get("conclusion") == "success"), None)
                if not publisher:
                    continue
                log = request("run", "view", run_id, "--repo", repository, "--job", str(int(publisher["id"])), "--log")
                if not re.search(r"\bPublished staging " + commit + r"(?:\s|$)", log):
                    continue
            request("run", "download", run_id, "--repo", repository, "--name", "staging-frontend", "--dir", str(target / "bundle"))
            yield commit, target / "bundle/staging.tar.gz"
        except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
            warning(f"could not read published artifact {commit[:12]}; checking earlier releases")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--web", required=True, type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--include-file", dest="include_files", type=Path, action="append", default=[],
                        help="Count a top-level metadata file that will be packaged alongside web (repeatable)")
    parser.add_argument("--repository", default=os.environ.get("GITHUB_REPOSITORY"))
    args = parser.parse_args()
    manifest = current_assets(args.web, args.commit)
    if not args.repository or not re.fullmatch(r"[\w.-]+/[\w.-]+", args.repository):
        parser.error("Supply the current GitHub repository")
    with tempfile.TemporaryDirectory(prefix="staging-chunks-") as temp:
        retain(args.web, manifest, published_archives(args.repository, Path(temp)), include_files=args.include_files)


if __name__ == "__main__":
    main()
