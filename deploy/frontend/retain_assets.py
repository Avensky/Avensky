#!/usr/bin/env python3
"""Keep a bounded set of published staging chunks reachable after a symlink swap.

Only each release's original, hashed /assets files are inherited. Its older
inherited files are deliberately excluded, so repeated builds cannot accumulate
an unbounded history. This runs in Actions; the installed receiver is unchanged.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from functools import lru_cache, partial
from itertools import chain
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
from typing import Callable
import zlib


ARCHIVE_ERRORS = (ValueError, TypeError, OSError, EOFError, RecursionError, tarfile.TarError,
                  zlib.error, subprocess.SubprocessError)
MANIFEST = "frontend-assets.json"
MAX_RELEASES = 3
MAX_RUNS = 20
HISTORY_WORKERS = 4
# Limit speculative traffic on a cold runner. Normal newest-first selection
# can still inspect every eligible release within the history deadline.
PREFETCH_WORKERS = 3
MAX_PREFETCH = 8
MAX_INVENTORY_BYTES = 2 * 1024 * 1024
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
                if entry.size > MAX_INVENTORY_BYTES:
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


@dataclass(frozen=True)
class PublishedArchive:
    """A verified publication. Fetch its payload only if the plan needs bytes."""
    download: Callable[[], Path]
    index: Path | None

    def cached_assets(self, commit):
        if self.index is None:
            return None
        try:
            info = self.index.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_INVENTORY_BYTES:
                raise ValueError("unexpected inventory file")
            manifest = json.loads(self.index.read_bytes())
            if (not isinstance(manifest, dict) or manifest.get("schema") != 1
                    or manifest.get("commit") != commit):
                raise ValueError("wrong inventory version or commit")
            assets = manifest.get("assets")
            if not isinstance(assets, dict) or not assets or len(assets) > MAX_ENTRIES:
                raise ValueError("invalid inventory")
            for name, item in assets.items():
                if (not ASSET.fullmatch(name) or not isinstance(item, dict)
                        or set(item) != {"bytes", "sha256"} or type(item["bytes"]) is not int
                        or item["bytes"] < 0 or not isinstance(item["sha256"], str)
                        or not DIGEST.fullmatch(item["sha256"])):
                    raise ValueError("invalid inventory record")
            if sum(item["bytes"] for item in assets.values()) > MAX_ASSET_BYTES:
                raise ValueError("oversized inventory")
            return assets
        except FileNotFoundError:
            return None
        except (OSError, ValueError, RecursionError):
            warning(f"ignoring invalid cached inventory for {commit[:12]}")
            return None

    def remember(self, commit, assets):
        if self.index is None:
            return
        try:
            data = inventory_bytes({"schema": 1, "commit": commit, "assets": assets}, [])
            if len(data) <= MAX_INVENTORY_BYTES:
                # Replace corrupt hints without following a symlink.
                with tempfile.NamedTemporaryFile(dir=self.index.parent, delete=False) as output:
                    output.write(data)
                Path(output.name).replace(self.index)
        except OSError:
            warning(f"could not cache inventory for {commit[:12]}")


def prune_indexes(directory, published_indexes=()):
    # Artifact IDs identify immutable uploads, but are not chronological.
    # Keep verified publications in workflow order, then fill any spare slots
    # with other hints in case history lookup ended early. Reserve one upload.
    order = {path: rank for rank, path in enumerate(published_indexes)}
    indexes = [p for p in directory.glob("artifact-*.json") if p.stem[9:].isdecimal()]
    indexes.sort(key=lambda p: (order.get(p, len(published_indexes)), -int(p.stem[9:])))
    for old in indexes[MAX_RUNS - 1:]:
        try:
            old.unlink()
        except OSError:
            warning("could not prune an old inventory")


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
    available = dict(manifest["assets"])
    hits = downloads = 0
    for commit, archive in releases:
        if commit == manifest["commit"] or commit in retained:
            continue
        source = archive if isinstance(archive, PublishedArchive) else PublishedArchive(lambda path=archive: path, None)
        candidate_inventory = inventory_bytes(manifest, [*retained, commit])
        remaining = min(MAX_ASSET_BYTES - retained_bytes,
                        MAX_ARCHIVE_BYTES - base_bytes - retained_bytes - len(candidate_inventory))
        entries_left = MAX_ENTRIES - base_entries - len(plan)
        records = source.cached_assets(commit)
        if records is not None:
            hits += 1
            # Metadata can avoid a download, but cannot supply bytes or declare
            # a collision. Confirm any conflicting hash against the real archive.
            if all(name not in available or available[name] == item for name, item in records.items()):
                missing = records.keys() - available.keys()
                if len(missing) > entries_left or sum(records[name]["bytes"] for name in missing) > remaining:
                    warning(f"skipped {commit[:12]}: indexed release exceeds remaining staging budget")
                    continue
                if not missing:
                    retained.append(commit)
                    inventory = candidate_inventory
                    if len(retained) == MAX_RELEASES:
                        break
                    continue
        # Always re-plan from the verified original bytes after a download.
        try:
            downloads += 1
            files = read_release(source.download(), commit)
            if not files:
                raise ValueError("No original chunks")
        except ARCHIVE_ERRORS as error:
            warning(f"skipped {commit[:12]}: {error}")
            continue
        records = {name: record(data) for name, data in files.items()}
        source.remember(commit, records)
        for name, expected in records.items():
            if name in available and available[name] != expected:
                raise ValueError("Immutable frontend asset collision: " + name)
        missing = records.keys() - available.keys()
        size = sum(records[name]["bytes"] for name in missing)
        if size > remaining or len(missing) > entries_left:
            warning(f"skipped {commit[:12]}: staging archive would contain "
                    f"{base_bytes + retained_bytes + size + len(candidate_inventory)} bytes and "
                    f"{base_entries + len(plan) + len(missing)} entries")
            continue
        for name in sorted(missing):
            plan[name] = files[name]
        available.update(records)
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
    print(f"Staging history: {hits} inventory hits, {downloads} archive reads")
    print(f"Retained {len(plan)} chunks from {len(retained)} published staging releases ({retained_bytes} bytes)")
    return retained


def gh(*args, timeout=45):
    result = subprocess.run(["gh", *args], check=True, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout)
    return result.stdout.decode("utf-8")


def published_archives(repository, directory, cache=None, *, published_indexes=None):
    """Choose actual publications, not successful superseded build runs."""
    deadline = time.monotonic() + 180

    def request(*args):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired("staging release history", 180)
        return gh(*args, timeout=min(45, remaining))

    # Reuse only successful downloads in this job's temporary directory.
    @lru_cache(maxsize=MAX_RUNS)
    def download(run_id, target):
        request("run", "download", run_id, "--repo", repository, "--name", "staging-frontend",
                "--dir", str(target / "bundle"))
        return target / "bundle/staging.tar.gz"

    try:
        runs = json.loads(request("api", f"repos/{repository}/actions/workflows/deploy-staging.yml/runs?branch=main&status=success&per_page={MAX_RUNS}"))["workflow_runs"]
        if not isinstance(runs, list):
            raise ValueError("Invalid workflow history")
    except (ValueError, KeyError, TypeError, OSError, RecursionError, subprocess.SubprocessError):
        warning("release history is unavailable; current assets are still validated")
        return

    def verify(run):
        if not isinstance(run, dict):
            return None
        commit = run.get("head_sha", "")
        if (not isinstance(commit, str) or not SHA.fullmatch(commit) or run.get("head_branch") != "main"
                or run.get("status") != "completed" or run.get("conclusion") != "success"):
            return None
        try:
            run_id = str(int(run["id"]))
            artifacts = json.loads(request("api", f"repos/{repository}/actions/runs/{run_id}/artifacts?per_page=100"))["artifacts"]
            artifacts = {item["name"]: item for item in artifacts if isinstance(item, dict) and not item.get("expired")}
            if "staging-frontend" not in artifacts:
                return None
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
                publisher = next((job for job in jobs if isinstance(job, dict)
                                  and job.get("name") == "publish-staging" and job.get("conclusion") == "success"), None)
                if not publisher:
                    return None
                log = request("run", "view", run_id, "--repo", repository, "--job", str(int(publisher["id"])), "--log")
                if not re.search(r"\bPublished staging " + commit + r"(?:\s|$)", log):
                    return None
            artifact_id = artifacts["staging-frontend"].get("id")
            index = None
            if cache is not None and type(artifact_id) is int and artifact_id > 0:
                index = cache / f"artifact-{artifact_id}.json"
            return commit, PublishedArchive(partial(download, run_id, target), index)
        except (ValueError, KeyError, TypeError, OSError, RecursionError, subprocess.SubprocessError):
            warning(f"could not read published artifact {commit[:12]}; checking earlier releases")

    # map preserves newest-first order. Join each small batch before yielding
    # so early selection or a build failure leaves no work in the temp directory.
    runs = runs[:MAX_RUNS]
    for start in range(0, len(runs), HISTORY_WORKERS):
        if time.monotonic() >= deadline:
            warning("release history time budget ended; keeping the verified releases found so far")
            break
        with ThreadPoolExecutor(max_workers=HISTORY_WORKERS) as pool:
            verified = list(pool.map(verify, runs[start:start + HISTORY_WORKERS]))
        for commit, source in filter(None, verified):
            if published_indexes is not None and source.index is not None:
                published_indexes.append(source.index)
            yield commit, source


def build_staging():
    # Only gh may use the history credential. The builder and its subprocesses
    # get the same staging variables as before, without either token alias.
    env = {k: v for k, v in os.environ.items() if k not in {"GH_TOKEN", "GITHUB_TOKEN"}}
    started = time.monotonic()
    subprocess.run(["bash", str(Path(__file__).with_name("build-staging.sh"))], env=env, check=True)
    return time.monotonic() - started


def warm_inventory(commit, source):
    try:
        files = read_release(source.download(), commit)
        if files:
            source.remember(commit, {name: record(data) for name, data in files.items()})
            return True
    except ARCHIVE_ERRORS:
        # Optional prefetch. The normal planner can retry as needed.
        warning(f"could not prefetch inventory for {commit[:12]}")
    return False


def build_with_history(releases, current_commit):
    """Overlap verified history with Vite. Only retain() can change the new bundle."""
    pending = []
    discovered = []
    hits = 0
    started = time.monotonic()
    with (ThreadPoolExecutor(max_workers=1) as builds,
          ThreadPoolExecutor(max_workers=PREFETCH_WORKERS) as pool):
        builder = builds.submit(build_staging)
        history = iter(releases)
        while not builder.done():
            item = next(history, None)
            if item is None:
                break
            discovered.append(item)
            commit, source = item
            # Keep verifying receipts, but don't stall a warm build waiting
            # for older downloads once a complete window may already fit.
            # retain() still checks every candidate it needs, in order.
            if (commit == current_commit or source.index is None or hits >= MAX_RELEASES
                    or len(pending) >= MAX_PREFETCH or builder.done()):
                continue
            if source.cached_assets(commit) is not None:
                hits += 1
            else:
                pending.append(pool.submit(warm_inventory, commit, source))
        # A failed mandatory build must never be treated as optional history.
        try:
            build_seconds = builder.result()
        finally:
            for task in pending:
                task.cancel()
        warmed = sum(task.result() for task in pending if not task.cancelled())
    print(f"Staging frontend ready in {build_seconds:.1f}s. Discovered {len(discovered)} releases, "
          f"warmed {warmed} inventories in {time.monotonic() - started:.1f}s including overlap.")
    return chain(discovered, history)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-staging", action="store_true", help="Build the frontend during history lookup")
    parser.add_argument("--web", required=True, type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--include-file", dest="include_files", type=Path, action="append", default=[],
                        help="Count a top-level metadata file that will be packaged alongside web (repeatable)")
    parser.add_argument("--inventory-cache", type=Path, help="Optional inventory directory outside the web root")
    parser.add_argument("--repository", default=os.environ.get("GITHUB_REPOSITORY"))
    args = parser.parse_args()
    if not args.repository or not re.fullmatch(r"[\w.-]+/[\w.-]+", args.repository):
        parser.error("Supply the current GitHub repository")
    cache = args.inventory_cache
    if cache is not None:
        if cache.resolve().is_relative_to(args.web.resolve()) or cache.is_symlink():
            parser.error("Keep inventory cache outside the web root")
        try:
            cache.mkdir(parents=True, exist_ok=True)
        except OSError:
            warning("inventory cache unavailable, reading published archives")
            cache = None
    published_indexes = []
    with tempfile.TemporaryDirectory(prefix="staging-chunks-") as temp:
        releases = published_archives(args.repository, Path(temp), cache, published_indexes=published_indexes)
        if args.build_staging:
            releases = build_with_history(releases, args.commit)
        manifest = current_assets(args.web, args.commit)
        retain(args.web, manifest, releases, include_files=args.include_files)
    if cache is not None:
        prune_indexes(cache, published_indexes)


if __name__ == "__main__":
    main()
