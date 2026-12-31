"""Aggregate decoded alpha coverage for verified recovered tree GLBs.

The command is deliberately local-only. It verifies the six existing Birch 1
and Pine 3 catalog files, decodes their embedded base-color images with Pillow
and emits aggregate counts and one digest of the public six-member roster.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import re
import struct
import sys
from pathlib import Path
from typing import Callable

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/scripts/staging-world-models.json"
TREE_LABELS = ("Birch 1", "Pine 3")
TREE_URL = re.compile(
    r"^/models/staging-evaluation/world/trees/[\w-]+/[\w-]+/lod([0-2])\.glb$"
)


def _choice(value: object, choices: tuple[str, ...], message: str) -> str:
    if value not in choices:
        raise ValueError(message)
    return str(value)


def _factor(value: object) -> tuple[float, float, float, float]:
    if (
        not isinstance(value, list)
        or len(value) != 4
        or any(
            isinstance(item, bool)
            or not isinstance(item, (int, float))
            or not math.isfinite(item)
            or item < 0
            or item > 1
            for item in value
        )
    ):
        raise ValueError("Invalid base color factor")
    return tuple(float(item) for item in value)  # type: ignore[return-value]


def _index(items: object, value: object, message: str) -> dict:
    if (
        not isinstance(items, list)
        or isinstance(value, bool)
        or not isinstance(value, int)
        or value < 0
        or value >= len(items)
        or not isinstance(items[value], dict)
    ):
        raise ValueError(message)
    return items[value]


def _glb(payload: bytes, row: dict) -> tuple[dict, bytes]:
    expected_size = row.get("size")
    expected_digest = row.get("sha256")
    if (
        isinstance(expected_size, bool)
        or not isinstance(expected_size, int)
        or expected_size <= 0
        or len(payload) != expected_size
        or not isinstance(expected_digest, str)
        or not re.fullmatch(r"[0-9a-f]{64}", expected_digest)
        or hashlib.sha256(payload).hexdigest() != expected_digest
    ):
        raise ValueError("Unverified tree bytes")
    if len(payload) < 28:
        raise ValueError("Invalid GLB header")
    magic, version, declared = struct.unpack_from("<III", payload)
    json_length, json_kind = struct.unpack_from("<II", payload, 12)
    json_end = 20 + json_length
    if (
        magic != 0x46546C67
        or version != 2
        or declared != len(payload)
        or json_kind != 0x4E4F534A
        or json_length % 4
        or json_end + 8 > len(payload)
    ):
        raise ValueError("Invalid GLB header")
    binary_length, binary_kind = struct.unpack_from("<II", payload, json_end)
    binary_start = json_end + 8
    if binary_kind != 0x004E4942 or binary_start + binary_length != len(payload):
        raise ValueError("Invalid GLB chunk layout")
    try:
        model = json.loads(payload[20:json_end].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError("Invalid GLB JSON") from error
    buffers = model.get("buffers")
    if not isinstance(buffers, list) or len(buffers) != 1 or not isinstance(buffers[0], dict):
        raise ValueError("Expected one embedded buffer")
    buffer_length = buffers[0].get("byteLength")
    if (
        "uri" in buffers[0]
        or isinstance(buffer_length, bool)
        or not isinstance(buffer_length, int)
        or buffer_length < 1
        or buffer_length > binary_length
        or binary_length - buffer_length > 3
    ):
        raise ValueError("Expected one embedded buffer")
    return model, payload[binary_start : binary_start + buffer_length]


def _images(model: dict, binary: bytes) -> list[dict]:
    images = model.get("images")
    if not isinstance(images, list) or not images:
        raise ValueError("Missing tree images")
    output: list[dict] = []
    spans: list[tuple[int, int]] = []
    for image in images:
        if not isinstance(image, dict) or "uri" in image:
            raise ValueError("Expected embedded image")
        view = _index(model.get("bufferViews"), image.get("bufferView"), "Invalid image range")
        start = view.get("byteOffset", 0)
        size = view.get("byteLength")
        if (
            view.get("buffer") != 0
            or isinstance(start, bool)
            or not isinstance(start, int)
            or start < 0
            or isinstance(size, bool)
            or not isinstance(size, int)
            or size <= 0
            or start + size > len(binary)
        ):
            raise ValueError("Invalid image range")
        spans.append((start, start + size))
        output.append({"mimeType": image.get("mimeType"), "payload": binary[start : start + size]})
    # Distinct image definitions may intentionally alias one physical range.
    # Reject partial overlap, but keep one decoded identity for an exact alias.
    ordered = sorted(set(spans))
    if any(current[0] < previous[1] for previous, current in zip(ordered, ordered[1:])):
        raise ValueError("Overlapping image ranges")
    return output


def _decode(image: dict) -> dict:
    mime = image["mimeType"]
    if mime not in ("image/png", "image/jpeg"):
        raise ValueError("Unsupported embedded image")
    try:
        with Image.open(io.BytesIO(image["payload"])) as source:
            if source.format != ("PNG" if mime == "image/png" else "JPEG"):
                raise ValueError("Image MIME mismatch")
            has_alpha = "A" in source.getbands() or "transparency" in source.info
            rgba = source.convert("RGBA")
            width, height = rgba.size
            histogram = rgba.getchannel("A").histogram()
    except (OSError, SyntaxError) as error:
        raise ValueError("Undecodable embedded image") from error
    if width < 1 or height < 1 or sum(histogram) != width * height:
        raise ValueError("Invalid decoded image")
    return {
        "mimeType": mime,
        "encodedBytes": len(image["payload"]),
        "width": width,
        "height": height,
        "hasAlpha": has_alpha,
        "histogram": histogram,
    }


def _blank_report() -> dict:
    return {
        "verifiedFiles": 0,
        "materials": {
            "total": 0,
            "opaque": 0,
            "mask": 0,
            "blend": 0,
            "doubleSided": 0,
            "baseColorAlphaBelowOne": 0,
            "ignoredCutoff": 0,
            "baseColorBindings": 0,
        },
        "images": {
            "distinct": 0,
            "encodedBytes": 0,
            "decodedRgba8Bytes": 0,
            "withAlpha": 0,
            "withoutAlpha": 0,
        },
        "opaque": {"bindings": 0, "texels": 0},
        "mask": {"bindings": 0, "texels": 0, "visible": 0, "discarded": 0, "uniformBindings": 0},
        "blend": {"bindings": 0, "texels": 0, "transparent": 0, "partial": 0, "opaque": 0},
    }


def alpha_coverage(rows: list[dict], read: Callable[[dict], bytes]) -> dict:
    """Verify rows and return an identifier-free decoded alpha receipt."""
    report = _blank_report()
    files: set[str] = set()
    decoded: dict[str, dict] = {}
    for row in rows:
        digest = row.get("sha256")
        payload = read(row)
        model, binary = _glb(payload, row)
        if digest in files:
            continue
        files.add(digest)
        report["verifiedFiles"] += 1
        source_images = _images(model, binary)
        image_stats = []
        for image in source_images:
            digest = hashlib.sha256(image["payload"]).hexdigest()
            stats = decoded.get(digest)
            if stats is None:
                stats = _decode(image)
                decoded[digest] = stats
            elif stats["mimeType"] != image["mimeType"]:
                raise ValueError("Image MIME mismatch")
            image_stats.append(stats)

        materials = model.get("materials", [])
        if not isinstance(materials, list):
            raise ValueError("Invalid materials")
        for material in materials:
            if not isinstance(material, dict):
                raise ValueError("Invalid material")
            alpha_mode = _choice(material.get("alphaMode", "OPAQUE"), ("OPAQUE", "MASK", "BLEND"), "Invalid alpha mode")
            double_sided = material.get("doubleSided", False)
            cutoff = material.get("alphaCutoff", 0.5)
            if not isinstance(double_sided, bool) or isinstance(cutoff, bool) or not isinstance(cutoff, (int, float)) or not math.isfinite(cutoff) or cutoff < 0:
                raise ValueError("Invalid material transparency")
            pbr = material.get("pbrMetallicRoughness", {})
            if not isinstance(pbr, dict):
                raise ValueError("Invalid material")
            factor = _factor(pbr.get("baseColorFactor", [1, 1, 1, 1]))
            report["materials"][alpha_mode.lower()] += 1
            report["materials"]["total"] += 1
            if double_sided:
                report["materials"]["doubleSided"] += 1
            if factor[3] < 1:
                report["materials"]["baseColorAlphaBelowOne"] += 1
            if alpha_mode != "MASK" and "alphaCutoff" in material:
                report["materials"]["ignoredCutoff"] += 1
            slot = pbr.get("baseColorTexture")
            if slot is None:
                continue
            if not isinstance(slot, dict):
                raise ValueError("Invalid base color texture")
            texture = _index(model.get("textures"), slot.get("index"), "Missing texture binding")
            image_index = texture.get("source")
            if isinstance(image_index, bool) or not isinstance(image_index, int) or image_index < 0 or image_index >= len(image_stats):
                raise ValueError("Missing texture image")
            stats = image_stats[image_index]
            histogram = stats["histogram"]
            texels = stats["width"] * stats["height"]
            report["materials"]["baseColorBindings"] += 1
            bucket = report[alpha_mode.lower()]
            bucket["bindings"] += 1
            bucket["texels"] += texels
            if alpha_mode == "OPAQUE":
                continue
            if alpha_mode == "MASK":
                visible = sum(count for alpha, count in enumerate(histogram) if alpha * factor[3] >= cutoff * 255)
                discarded = texels - visible
                bucket["visible"] += visible
                bucket["discarded"] += discarded
                if visible == 0 or discarded == 0:
                    bucket["uniformBindings"] += 1
                continue
            transparent = texels if factor[3] == 0 else histogram[0]
            fully_opaque = histogram[255] if factor[3] == 1 else 0
            bucket["transparent"] += transparent
            bucket["opaque"] += fully_opaque
            bucket["partial"] += texels - transparent - fully_opaque

    report["images"].update(
        {
            "distinct": len(decoded),
            "encodedBytes": sum(item["encodedBytes"] for item in decoded.values()),
            "decodedRgba8Bytes": sum(item["width"] * item["height"] * 4 for item in decoded.values()),
            "withAlpha": sum(bool(item["hasAlpha"]) for item in decoded.values()),
            "withoutAlpha": sum(not item["hasAlpha"] for item in decoded.values()),
        }
    )
    return report


def compare_material_coverage(declared: dict, decoded: dict) -> dict:
    """Fail closed unless both aggregate audits describe the same tree set."""

    def mapping(value: object, message: str) -> dict:
        if not isinstance(value, dict):
            raise ValueError(message)
        return value

    def count(value: object, message: str) -> int:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise ValueError(message)
        return value

    river = mapping(declared.get("riverImages"), "Missing declared image audit")
    roster = mapping(declared.get("river"), "Missing catalog roster").get("rosterSha256")
    if not isinstance(roster, str) or not re.fullmatch(r"[0-9a-f]{64}", roster) or \
            river.get("rosterSha256") != roster or decoded.get("rosterSha256") != roster:
        raise ValueError("Catalog, declared and decoded tree rosters differ")
    bindings = mapping(river.get("bindings"), "Missing declared material audit")
    declared_materials = mapping(bindings.get("materials"), "Missing declared material counts")
    decoded_materials = mapping(decoded.get("materials"), "Missing decoded material counts")
    material_keys = (
        "total",
        "opaque",
        "mask",
        "blend",
        "doubleSided",
        "baseColorAlphaBelowOne",
        "ignoredCutoff",
    )
    material_counts = {}
    for key in material_keys:
        before = count(declared_materials.get(key), "Invalid declared material counts")
        after = count(decoded_materials.get(key), "Invalid decoded material counts")
        if before != after:
            raise ValueError("Declared and decoded material counts differ")
        material_counts[key] = after
    if material_counts["opaque"] + material_counts["mask"] + material_counts["blend"] != material_counts["total"]:
        raise ValueError("Invalid material mode totals")

    declared_files = count(river.get("verifiedFiles"), "Invalid declared file count")
    decoded_files = count(decoded.get("verifiedFiles"), "Invalid decoded file count")
    if declared_files != decoded_files:
        raise ValueError("Declared and decoded file counts differ")
    images = mapping(decoded.get("images"), "Missing decoded image counts")
    image_counts = {key: count(images.get(key), "Invalid decoded image counts") for key in (
        "distinct", "encodedBytes", "decodedRgba8Bytes", "withAlpha", "withoutAlpha"
    )}
    if image_counts["withAlpha"] + image_counts["withoutAlpha"] != image_counts["distinct"]:
        raise ValueError("Invalid decoded alpha image totals")
    if count(river.get("distinctImages"), "Invalid declared image count") != image_counts["distinct"] or \
            count(river.get("distinctBytes"), "Invalid declared image bytes") != image_counts["encodedBytes"]:
        raise ValueError("Declared and decoded image identities differ")

    slots = count(bindings.get("slots"), "Invalid declared binding count")
    base_color_bindings = count(decoded_materials.get("baseColorBindings"), "Invalid decoded binding count")
    buckets = {}
    for mode in ("opaque", "mask", "blend"):
        bucket = mapping(decoded.get(mode), "Missing decoded coverage bucket")
        buckets[mode] = {key: count(value, "Invalid decoded coverage count") for key, value in bucket.items()}
        if buckets[mode].get("bindings", 0) > material_counts[mode]:
            raise ValueError("Decoded bindings exceed declared materials")
    if sum(bucket.get("bindings", 0) for bucket in buckets.values()) != base_color_bindings or base_color_bindings > slots:
        raise ValueError("Decoded base-color bindings do not fit the declared slots")
    if buckets["mask"].get("visible", 0) + buckets["mask"].get("discarded", 0) != buckets["mask"].get("texels", 0) or \
            buckets["mask"].get("uniformBindings", 0) > buckets["mask"].get("bindings", 0):
        raise ValueError("Invalid decoded mask coverage")
    if buckets["blend"].get("transparent", 0) + buckets["blend"].get("partial", 0) + \
            buckets["blend"].get("opaque", 0) != buckets["blend"].get("texels", 0):
        raise ValueError("Invalid decoded blend coverage")

    reuse = {key: count(bindings.get(key), "Invalid declared sharing count") for key in (
        "matching", "conflicting", "withheld", "unsupportedFiles"
    )}
    return {
        "rosterSha256": roster,
        "verifiedFiles": decoded_files,
        "materials": material_counts,
        "images": image_counts,
        "baseColorBindings": base_color_bindings,
        "declaredTextureSlots": slots,
        "reuseCandidates": reuse,
        "coverage": buckets,
    }


def audit_recovered(root: Path, catalog: list[dict] | None = None) -> dict:
    """Read the six verified local tree files without exposing their identities."""
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("Invalid recovery root")
    if catalog is None:
        catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    rows = [row for row in catalog if row.get("family") == "Animated trees" and row.get("label") in TREE_LABELS]
    if len(rows) != 6:
        raise ValueError("Expected six recovered tree files")
    for label in TREE_LABELS:
        levels = sorted(row.get("lod") for row in rows if row.get("label") == label)
        if levels != [0, 1, 2]:
            raise ValueError("Expected complete recovered tree LODs")

    def read(row: dict) -> bytes:
        match = TREE_URL.fullmatch(str(row.get("url", "")))
        if not match or int(match.group(1)) != row.get("lod"):
            raise ValueError("Unexpected tree identity")
        path = (root / str(row["url"])[1:]).resolve(strict=True)
        try:
            path.relative_to(root)
        except ValueError as error:
            raise ValueError("Tree path leaves recovery root") from error
        if not path.is_file():
            raise ValueError("Invalid local tree")
        return path.read_bytes()

    report = alpha_coverage(rows, read)
    # Match catalogAudit's design and ascending LOD order, independent of input order.
    ordered = sorted(rows, key=lambda row: (TREE_LABELS.index(row["label"]), row["lod"]))
    members = [[row[key] for key in ("label", "lod", "url", "size", "sha256")] for row in ordered]
    encoded = json.dumps(members, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    report["rosterSha256"] = hashlib.sha256(encoded).hexdigest()
    return report


if __name__ == "__main__":
    try:
        if len(sys.argv) == 4 and sys.argv[1] == "--compare":
            declared = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
            decoded = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
            print(json.dumps(compare_material_coverage(declared, decoded), indent=2, sort_keys=True))
        elif len(sys.argv) == 2:
            print(json.dumps(audit_recovered(Path(sys.argv[1])), indent=2, sort_keys=True))
        else:
            raise ValueError("Expected one recovery root or two aggregate receipts")
    except Exception:
        print(
            "Tree alpha audit failed. Check the authorized recovery root or both aggregate receipts.",
            file=sys.stderr,
        )
        raise SystemExit(1)
