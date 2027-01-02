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
from html.parser import HTMLParser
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
MAX_MENU_RELEASES = 8
MENU = re.compile(r"assets/(?:SocialPanel|FleetVehiclePreview|CareerMenu|SettingsMenu|MissionsMenu)-[\w-]{8,}\.js", re.ASCII)
# Priority within each group is publication order. An already mounted
# GameUI can use its own static imports, even if another copy won't fit.
GROUPS = {
    "actions": ("FleetProfile", "HeroSelection", "LobbyChat", "GarageEditor", "driveIntoOpenWorld"),
    "workshop": ("VehiclePreview", "CharacterPage", "HeroWorkshop", "LiveGarage"),
    "startup": ("GameUI",),
    "driving": ("preloadWorldApproach", "WorldContents", "DrivingHUD", "RegionalRoadCamera"),
}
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


class PageModules(HTMLParser):
    def __init__(self):
        super().__init__()
        self.entries = set()

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "script" and attributes.get("type") == "module":
            src = (attributes.get("src") or "").removeprefix("/")
            if ASSET.fullmatch(src) and src.endswith(".js"):
                self.entries.add(src)


def menu_assets(files, entries, roots):
    """Select a whole menu graph, never a selection of individual JS files by size."""
    modules = {name: data.decode("utf-8") for name, data in files.items() if name.endswith(".js")}
    groups = {}
    for key, stems in GROUPS.items():
        prefixes = tuple(f"assets/{stem}-" for stem in stems)
        groups[key] = sorted(n for n in modules if n.startswith(prefixes))
    query = {"roots": roots, "groups": groups, "entries": sorted(entries), "modules": modules}
    result = subprocess.run(
        ["node", "--experimental-vm-modules", str(Path(__file__).with_name("menu_modules.mjs"))],
        input=json.dumps(query, ensure_ascii=False).encode(), capture_output=True, timeout=15, check=True,
        env={k: v for k, v in os.environ.items() if k not in {"GH_TOKEN", "GITHUB_TOKEN"}})
    graphs = json.loads(result.stdout)
    names = set(graphs["menus"])
    if not set(roots) <= names <= modules.keys():
        raise ValueError("Incomplete menu graph")
    # Vite can put the stylesheet preload list in a different chunk from
    # the lazy module. Preserve the original styles, fonts and images together.
    names.update(name for name in files if not name.endswith((".js", ".mp3", ".ogg", ".wav", ".m4a")))
    extras = {}
    for key, starts in groups.items():
        group = set(graphs.get(key, []))
        if set(starts) <= group <= modules.keys():
            extras[key] = group - names
        elif starts:
            warning(f"skipping incomplete {key} graph")
    return names, extras


def read_release(archive, commit, *, page=None):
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
            elif name == "web/index.html" and page is not None and entry.size <= MAX_INVENTORY_BYTES:
                page.feed(source.extractfile(entry).read().decode("utf-8"))
                page.close()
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


def inventory_bytes(manifest, retained, menus=()):
    inventory = {**manifest, "retained_releases": retained}
    if menus:
        inventory["retained_menus"] = list(menus)
    return (json.dumps(inventory, sort_keys=True) + "\n").encode("utf-8")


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
    menus = []
    deferred = []
    garage_sets = {key: [] for key in GROUPS}
    hits = downloads = menu_candidates = 0

    def fits(records, names, candidate):
        missing = names - available.keys()
        size = sum(records[name]["bytes"] for name in missing)
        return (base_entries + len(plan) + len(missing) <= MAX_ENTRIES
                and retained_bytes + size <= MAX_ASSET_BYTES
                and base_bytes + retained_bytes + size + len(candidate) <= MAX_ARCHIVE_BYTES)

    def keep(commit, records, files, names, *, menu_only=False):
        nonlocal inventory, retained_bytes
        if menu_only:
            full = retained
            partial = menus if commit in menus else [*menus, commit]
        else:
            full = [*retained, commit]
            partial = [c for c in menus if c != commit]
        candidate = inventory_bytes(manifest, full, partial)
        if not fits(records, names, candidate):
            return False
        for name in sorted(names):
            if name in available:
                if available[name] != records[name]:
                    raise ValueError("Immutable frontend asset collision: " + name)
                continue
            plan[name] = files[name]
            available[name] = records[name]
            retained_bytes += len(files[name])
        retained[:] = full
        menus[:] = partial
        inventory = candidate
        return True

    def finish_full_releases():
        # Reserve room for the other tabs before expanding a menu into a
        # full release. Only the still-missing bytes of possible fits are held.
        for commit, records, files in deferred:
            if len(retained) == MAX_RELEASES:
                break
            keep(commit, records, files, records.keys())
        deferred.clear()

    seen = {manifest["commit"]}
    for commit, archive in releases:
        if commit in seen:
            continue
        seen.add(commit)
        if menu_candidates == MAX_MENU_RELEASES and deferred:
            finish_full_releases()
        if len(retained) == MAX_RELEASES:
            break
        source = archive if isinstance(archive, PublishedArchive) else PublishedArchive(lambda path=archive: path, None)
        records = source.cached_assets(commit)
        if records is not None:
            hits += 1
            # Only verified original bytes can establish a collision or a menu graph.
            if all(name not in available or available[name] == item for name, item in records.items()):
                if records.keys() <= available.keys():
                    if deferred:
                        deferred.append((commit, records, {}))
                    elif keep(commit, records, {}, records.keys()) and len(retained) == MAX_RELEASES:
                        break
                    continue
                can_try_menu = menu_candidates < MAX_MENU_RELEASES and any(MENU.fullmatch(n) for n in records)
                candidate = inventory_bytes(manifest, [*retained, commit], menus)
                if not can_try_menu and not fits(records, records.keys(), candidate):
                    warning(f"skipped {commit[:12]}: indexed release exceeds remaining staging budget")
                    continue
        try:
            downloads += 1
            page = PageModules()
            files = read_release(source.download(), commit, page=page)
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
        roots = sorted(name for name in records if MENU.fullmatch(name))
        if roots and menu_candidates < MAX_MENU_RELEASES:
            menu_candidates += 1
            try:
                names, extras = menu_assets(files, page.entries, roots)
            except ARCHIVE_ERRORS as error:
                warning(f"could not resolve menu imports for {commit[:12]}: {error}")
            else:
                if keep(commit, records, files, names, menu_only=True):
                    print(f"Verified menu assets {commit[:12]}: {len(names)} files including {', '.join(roots)}")
                    candidate = inventory_bytes(manifest, [*retained, commit], menus[:-1])
                    if fits(records, records.keys(), candidate):
                        deferred.append((commit, records, {n: files[n] for n in records.keys() - available.keys()}))
                    for key, group in extras.items():
                        if group and fits(records, group, inventory):
                            missing = {n: files[n] for n in group - available.keys()}
                            garage_sets[key].append((commit, records, missing, group))
                    continue
                warning(f"menu graph for {commit[:12]} needs "
                        f"{sum(records[n]['bytes'] for n in names - available.keys())} additional bytes")
        finish_full_releases()
        if len(retained) == MAX_RELEASES:
            break
        if not keep(commit, records, files, records.keys()):
            warning(f"skipped {commit[:12]}: staging archive would exceed the remaining budget")
        if len(retained) == MAX_RELEASES:
            break
    finish_full_releases()
    for key, candidates in garage_sets.items():
        for commit, records, files, group in candidates:
            if commit in menus and keep(commit, records, files, group, menu_only=True):
                print(f"Also verified {key} for {commit[:12]} ({len(group)} modules)")
    for name, data in plan.items():
        output = web / name
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("xb") as file:
            file.write(data)
    for name in plan:
        if record((web / name).read_bytes()) != available[name]:
            raise ValueError("Retained asset readback failed: " + name)
    # This inventory always describes the new build BEFORE inheritance.
    (web / MANIFEST).write_bytes(inventory)
    print(f"Staging history: {hits} inventory hits, {downloads} archive reads")
    print(f"Menu-only coverage: {len(menus)} publications. "
          f"Remaining budget: {MAX_ARCHIVE_BYTES - base_bytes - retained_bytes - len(inventory)} bytes")
    print(f"Retained {len(plan)} chunks from {len(retained)} full and {len(menus)} menu-only "
          f"published staging releases ({retained_bytes} bytes)")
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
    def download(run_id, target, compact):
        artifact = "staging-chunks" if compact else "staging-frontend"
        request("run", "download", run_id, "--repo", repository, "--name", artifact,
                "--dir", str(target / "bundle"))
        return target / "bundle" / ("staging-chunks.tar.gz" if compact else "staging.tar.gz")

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
            return commit, PublishedArchive(partial(download, run_id, target, "staging-chunks" in artifacts), index)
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
