"""Compute per-build quality decisions from the published catalog and private evidence."""
import hashlib
import json
from pathlib import Path
import re

from vehicle_standards import CHECKS, POLICY, required


def unique_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return obj


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def text(value):
    return isinstance(value, str) and bool(value.strip())


def sha(value):
    return isinstance(value, str) and bool(re.fullmatch("[0-9a-f]{64}", value))


def verified(record, folder, seen):
    if not isinstance(record, dict) or record.get("result") != "pass":
        return False
    if not all(text(record.get(k)) for k in ("reviewer", "observation", "file")):
        return False
    # A result needs a real, byte-matched private artifact. A single test run
    # can support several checks, but each must have its own review entry.
    name = record["file"]
    if not sha(record.get("sha256")) or Path(name).is_absolute() or "\x00" in name:
        return False
    try:
        path = (folder / name).resolve()
        if not path.is_relative_to(folder) or path == folder / "review.json":
            return False
        if path not in seen:
            if not path.is_file() or path.stat().st_size == 0:
                return False
            with path.open("rb") as stream:
                seen[path] = hashlib.file_digest(stream, "sha256").hexdigest()
        return seen[path] == record["sha256"]
    except (OSError, ValueError, RuntimeError):
        return False


def review(folder, key, gates):
    if folder is None or not (folder / "review.json").exists():
        return [], "unreviewed"
    try:
        if folder.is_symlink() or (folder / "review.json").is_symlink():
            return [], "invalid review location"
        data = load(folder / "review.json")
    except (OSError, ValueError):
        return [], "unreadable review"
    if not isinstance(data, dict) or data.get("build") != key:
        return [], "wrong build, source, revision or policy"
    checks = data.get("checks")
    if not isinstance(checks, dict) or checks.keys() - set(gates):
        return [], "invalid check list"
    seen = {}
    passed = [g for g in gates if verified(checks.get(g), folder.resolve(), seen)]
    return passed, "complete" if len(passed) == len(gates) else "missing, failed or unverified checks"


def evaluate(rows, catalog, publication, reviews=None, selected=()):
    """A family, donor or installed source can never attest for another build."""
    release = load(publication / "asset-release.json")
    bundle = load(publication / "bundle.json")
    receipt = load(publication / "published.json")
    revision = receipt.get("commit")
    if (not isinstance(revision, str) or not re.fullmatch("[0-9a-f]{40}", revision)
            or revision != bundle.get("commit")
            or any(doc.get("environment") != "staging" for doc in (bundle, receipt, release))
            or not sha(release.get("id")) or release["id"] != bundle.get("assetRelease")
            or release["id"] != catalog.get("release") or catalog.get("version") != 1
            or not isinstance(release.get("assets"), dict)):
        raise ValueError("Expected a matching staging publication and garage catalog")
    vehicles = catalog.get("vehicles")
    if not isinstance(vehicles, list) or not vehicles:
        raise ValueError("Empty vehicle catalog")
    by_id = {}
    for v in vehicles:
        if (not isinstance(v, dict) or not all(text(v.get(k)) for k in
                ("id", "name", "type", "category", "group", "access", "url"))
                or not re.fullmatch("[a-zA-Z0-9][a-zA-Z0-9_-]*", v["id"]) or v["id"] in by_id):
            raise ValueError("Invalid or duplicate build")
        by_id[v["id"]] = v
    if len(set(selected)) != len(selected) or set(selected) - by_id.keys():
        raise ValueError("Unknown or repeated vehicle selection")

    sources = {}
    for r in rows:
        if r["state"] in {"alias", "excluded", "retired"}:
            continue
        vehicle = r.get("vehicle") or r.get("previousVehicle")
        if vehicle:
            sources.setdefault(vehicle, []).append(r)

    decisions = []
    for model in selected or sorted(by_id):
        v = by_id[model]
        gates = required(v)
        blockers = []
        asset = release["assets"].get(v["url"])
        if not sha(v.get("sha256")) or not isinstance(asset, dict) or asset.get("sha256") != v.get("sha256"):
            blockers.append("missing or mismatched released model")
        if v["access"] not in {"garage", "trial"}:
            blockers.append("preview only or unrecognized access")
        linked = sources.get(model, [])
        if any(r.get("missing") or r["state"] != "installed" for r in linked):
            blockers.append("missing or unreconciled source")
        # Many heroes have no archive in the bridge. Their catalog model is
        # still covered, and the identity check still requires source review.
        signatures = [[r["source"], r["path"], r["signature"], r.get("sourceSha256")] for r in linked]
        key = dict(policy=POLICY, vehicle=model, revision=revision, release=release["id"],
                   modelSha256=v.get("sha256"), sources=digest(sorted(signatures)),
                   criteria=digest({g: CHECKS[g] for g in gates}))
        passed, status = review(reviews / model if reviews else None, key, gates)
        remaining = [g for g in gates if g not in passed]
        decisions.append(dict(build=key, passed=passed, remaining=remaining, review=status,
                              blockers=blockers, alpha="hold" if blockers or remaining else "pass"))
    return decisions
