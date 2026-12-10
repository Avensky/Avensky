#!/usr/bin/env python3
"""Publish fixed public regional payloads and verify their two private models.

Only generated sector bytes may be written to storage. Model GETs use the same
three exact keys and fallback order as the game gateway; a corrupt response
never falls through. Private model bytes may survive only in the caller's fresh
temporary directory for the production browser smoke, never in an artifact.
"""

import argparse
import base64
from dataclasses import dataclass
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import struct
import sys

from verify_rook_storage import (
    BUCKET, REGION, VerificationError, get_error_code, storage_client,
    unique_object, write_receipt,
)

ROOT = Path(__file__).resolve().parents[2]
CATALOG = "frontend/scripts/staging-regional-payloads.json"
FIXTURE = "frontend/tests/fixtures/regional-remote-contract.json"
MODEL_FIXTURE = "frontend/tests/fixtures/regional-model-contract.json"
COASTAL_FIXTURE = "frontend/tests/fixtures/regional-coastal-route.json"
DEPENDENCY_CATALOG = "avenlab-server/src/assets/models/regional-model-dependencies.json"
ROAD_CATALOG = "avenlab-server/src/assets/roads/road-colliders.json"
MODEL_CATALOG = "avenlab-server/src/assets/models/commercial-buildings.json"
PAYLOADS = "frontend/tests/fixtures/regional-payloads"
WORLD = "avensky-u4-pilot"
MODEL_WORLD = "avensky-u4-model-pilot"
COASTAL_WORLD = "avensky-u4-coastal-route-pilot"
MAP = "road_precision"
SECTORS = {"u4-west", "u4-east"}
MODEL_SECTORS = {"u4-model-west", "u4-model-east"}
COASTAL_SECTORS = {"u4-coastal-harbor", "u4-coastal-bluffs", "u4-coastal-hillside"}
FIXTURES = {
    WORLD: (FIXTURE, 2, 1, SECTORS),
    MODEL_WORLD: (MODEL_FIXTURE, 3, 2, MODEL_SECTORS),
    COASTAL_WORLD: (COASTAL_FIXTURE, 3, 2, COASTAL_SECTORS),
}
MAX_BYTES = 8 * 1024 * 1024
MAX_RECEIPT_BYTES = 64 * 1024
SHA256 = re.compile(r"[a-f0-9]{64}")
MODEL_SCOPE = {
    ("road", "road_narrow"): {
        "lod": 0,
        "url": "/models/roads/Road_Narrow_Oneway/Road_Narrow_Oneway_LOD0.glb",
        "sha256": "ec46d4ea0adbab800e6793e0812807a9a11066b87ecb24f0ab24aafb168b1e0c",
        "size": 1234984,
    },
    ("model", "commercial-cafe-01-3x2"): {
        "lod": 0,
        "url": "/models/buildings/commercial/dining/cafe-01-3x2.glb",
        "sha256": "98b54aaa08a20d3c0cb364540468150a1e9c4eb8133bc13e3484f697194a70b9",
        "size": 581208,
    },
}
SMOKE_CHECKS = ("productionResourceParse", "productionDraws", "sharedResourceOwnership")


@dataclass(frozen=True)
class Payload:
    sector: str
    url: str
    sha256: str
    size: int
    data: bytes
    world: str = WORLD

    @property
    def key(self):
        return f"staging/objects/{self.sha256}"

    def metadata(self):
        return {"world": self.world, "sector": self.sector, "url": self.url,
                "sha256": self.sha256, "size": self.size}


@dataclass(frozen=True)
class ModelDependency:
    kind: str
    asset: str
    lod: int
    url: str
    sha256: str
    size: int
    catalog_hash: str

    def metadata(self):
        return dict(kind=self.kind, asset=self.asset, lod=self.lod, url=self.url,
                    sha256=self.sha256, size=self.size, catalog_hash=self.catalog_hash)

    def storage_keys(self):
        return [
            ("digest", f"staging/objects/{self.sha256}"),
            ("models-root", "staging" + self.url[len("/models"):]),
            ("flat", "staging" + self.url),
        ]


def invalid_constant(_):
    raise ValueError("non-finite")


def read_json(path, limit):
    try:
        with path.open("rb") as source:
            data = source.read(limit + 1)
        if len(data) > limit:
            raise ValueError("too large")
        return json.loads(data, object_pairs_hook=unique_object, parse_constant=invalid_constant)
    except (OSError, UnicodeError, ValueError, RecursionError):
        raise VerificationError("invalid_metadata") from None


def regional_canonical(value):
    """The shared contract's typed f32 tokens, including normalized signed zero."""
    if isinstance(value, list):
        return "[" + ",".join(regional_canonical(v) for v in value) + "]"
    if value is None or type(value) in (bool, str):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if type(value) in (int, float) and math.isfinite(value):
        try:
            encoded = struct.pack(">f", value)
            rounded = struct.unpack(">f", encoded)[0]
        except (OverflowError, struct.error):
            raise VerificationError("invalid_model_catalog") from None
        if not math.isfinite(rounded):
            raise VerificationError("invalid_model_catalog")
        return "f" + (b"\0" * 4 if rounded == 0 else encoded).hex()
    raise VerificationError("invalid_model_catalog")


def model_catalog_hash(kind, asset, lod):
    bounds, surface = asset["bounds"], asset.get("surface")
    classification = ("road-materials-v1" if kind == "road" else
                      "building-surfaces-v1" if asset.get("category") in ("buildings", "city-props")
                      else "garage-modules-v1")
    projection = [
        "avensky-regional-model-catalog-f32-v1", kind, asset["id"], classification,
        [lod["lod"], lod["url"], lod["sha256"]],
        asset.get("source_scale", 1), asset.get("source_yaw", 0),
        asset["origin"], asset["size"], [bounds["min"], bounds["max"]],
        [surface["min"], surface["max"]] if surface is not None else None,
        asset.get("pavement", False),
        [[path["width"], path["points"]] for path in asset.get("paths", [])],
        [[mesh["role"], mesh["vertices"], mesh["indices"]] for mesh in asset["colliders"]],
    ]
    return hashlib.sha256(regional_canonical(projection).encode("utf-8")).hexdigest()


def load_dependencies(root=ROOT):
    rows = read_json(root / DEPENDENCY_CATALOG, 16 * 1024)
    if not isinstance(rows, list) or len(rows) != len(MODEL_SCOPE):
        raise VerificationError("invalid_model_dependency_catalog")
    sources = {
        "road": read_json(root / ROAD_CATALOG, MAX_BYTES)["assets"],
        "model": read_json(root / MODEL_CATALOG, MAX_BYTES)["assets"],
    }
    result, seen = [], set()
    for row in rows:
        if not isinstance(row, dict) or set(row) != {
                "kind", "asset", "lod", "url", "sha256", "size", "catalog_hash"}:
            raise VerificationError("invalid_model_dependency_catalog")
        identity = (row["kind"], row["asset"])
        fixed = MODEL_SCOPE.get(identity)
        if (fixed is None or identity in seen or type(row["lod"]) is not int
                or type(row["size"]) is not int
                or any(row.get(k) != v for k, v in fixed.items())
                or not isinstance(row["catalog_hash"], str)
                or SHA256.fullmatch(row["catalog_hash"]) is None):
            raise VerificationError("invalid_fixed_model_dependency")
        seen.add(identity)
        matches = [a for a in sources[row["kind"]] if a.get("id") == row["asset"]]
        if len(matches) != 1:
            raise VerificationError("model_catalog_mismatch")
        asset = matches[0]
        lods = [lod for lod in asset["lods"] if lod.get("lod") == row["lod"]]
        if (len(lods) != 1 or lods[0].get("url") != row["url"]
                or lods[0].get("sha256") != row["sha256"]
                or model_catalog_hash(row["kind"], asset, lods[0]) != row["catalog_hash"]):
            raise VerificationError("model_catalog_mismatch")
        # Both selected models are existing tracked LFS assets. Their pointers
        # supply release byte counts; materialized checkouts require full hashes.
        path = root / "frontend/public" / row["url"].lstrip("/")
        with path.open("rb") as stream:
            data = stream.read(row["size"] + 1)
        pointer = (f"version https://git-lfs.github.com/spec/v1\n"
                   f"oid sha256:{row['sha256']}\nsize {row['size']}\n").encode()
        if data != pointer and (len(data) != row["size"]
                                or hashlib.sha256(data).hexdigest() != row["sha256"]):
            raise VerificationError("model_release_mismatch")
        result.append(ModelDependency(**row))
    return sorted(result, key=lambda item: (item.kind, item.asset, item.lod))


def dependency_rows(dependencies):
    return [dependency.metadata() for dependency in dependencies]


def same_dependencies(value, dependencies):
    if not isinstance(value, list) or len(value) != len(dependencies):
        return False
    expected = dependency_rows(dependencies)
    return all(isinstance(row, dict) for row in value) and sorted(
        value, key=lambda row: (str(row.get("kind")), str(row.get("asset")), str(row.get("lod")))
    ) == sorted(expected, key=lambda row: (row["kind"], row["asset"], str(row["lod"])))


def object_dependencies(objects, dependencies):
    found = set()
    for obj in objects:
        for kind in ("road", "model"):
            placement = obj.get(kind)
            if placement is None:
                continue
            if not isinstance(placement, dict):
                raise VerificationError("payload_dependency_mismatch")
            matched = [d for d in dependencies if d.kind == kind and d.asset == placement.get("asset")]
            if (len(matched) != 1 or placement.get("source_sha256") != matched[0].sha256
                    or (kind == "road" and placement.get("lod") != 0)):
                raise VerificationError("payload_dependency_mismatch")
            found.add((kind, matched[0].asset))
    return [d for d in dependencies if (d.kind, d.asset) in found]


def load_payloads(root=ROOT, dependencies=None):
    dependencies = load_dependencies(root) if dependencies is None else dependencies
    catalog = read_json(root / CATALOG, 16 * 1024)
    if not isinstance(catalog, list) or len(catalog) != sum(len(scope[3]) for scope in FIXTURES.values()):
        raise VerificationError("invalid_fixed_fixture")
    documents = {}
    for world, (fixture, version, payload_version, sector_ids) in FIXTURES.items():
        document = read_json(root / fixture, MAX_BYTES)
        manifest = document.get("regional_manifest", {}) if isinstance(document, dict) else {}
        sectors = manifest.get("sectors", [])
        if (document.get("map_id") != MAP or manifest.get("world_id") != world
                or manifest.get("version") != version or not isinstance(sectors, list)
                or len(sectors) != len(sector_ids) or any(not isinstance(s, dict) for s in sectors)
                or {s.get("id") for s in sectors} != sector_ids
                or (version == 3 and not same_dependencies(manifest.get("asset_dependencies"), dependencies))):
            raise VerificationError("invalid_fixed_fixture")
        documents[world] = (manifest, {s["id"]: s for s in sectors}, payload_version)
    result, seen = [], set()
    payload_root = (root / PAYLOADS).resolve(strict=True)
    for row in catalog:
        if (not isinstance(row, dict) or set(row) != {"url", "sha256", "size"}
                or not isinstance(row["sha256"], str) or SHA256.fullmatch(row["sha256"]) is None
                or type(row["size"]) is not int or not 0 < row["size"] <= MAX_BYTES
                or not isinstance(row["url"], str)):
            raise VerificationError("invalid_payload_catalog")
        match = re.fullmatch(
            r"/models/regional/([a-z0-9-]+)/([a-z0-9-]+)\.([a-f0-9]{64})\.bin",
            row["url"])
        if match is None or match[3] != row["sha256"] or match[1] not in documents:
            raise VerificationError("invalid_payload_url")
        world, sector_id = match[1], match[2]
        manifest, descriptors, payload_version = documents[world]
        if sector_id not in descriptors or (world, sector_id) in seen:
            raise VerificationError("duplicate_payload_sector")
        seen.add((world, sector_id))
        sector = descriptors[sector_id]
        if sector.get("payload") != {"format": "avensky-regional-sector", "version": payload_version, **row}:
            raise VerificationError("descriptor_catalog_mismatch")
        path = (payload_root / row["url"].rsplit("/", 1)[1]).resolve(strict=True)
        if path.parent != payload_root or not path.is_file():
            raise VerificationError("payload_path_escape")
        with path.open("rb") as source:
            data = source.read(row["size"] + 1)
        if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise VerificationError("local_payload_mismatch")
        try:
            envelope = json.loads(data, object_pairs_hook=unique_object)
        except (ValueError, UnicodeError, RecursionError):
            raise VerificationError("invalid_payload_envelope") from None
        fields = {"format", "version", "world_id", "map_id", "sector_id", "source_hash", "input_hash", "objects"}
        if payload_version == 2:
            fields.add("asset_dependencies")
        if (not isinstance(envelope, dict) or set(envelope) != fields
                or envelope["format"] != "avensky-regional-sector" or envelope["version"] != payload_version
                or envelope["world_id"] != world or envelope["map_id"] != MAP
                or envelope["sector_id"] != sector_id
                or envelope["source_hash"] != manifest.get("source_hash")
                or envelope["input_hash"] != sector.get("source_hash")
                or not isinstance(envelope["objects"], list)):
            raise VerificationError("invalid_payload_envelope")
        object_ids = [o.get("id") for o in envelope["objects"] if isinstance(o, dict)]
        expected_ids = sector["object_ids"] + sector["dependencies"]
        if len(object_ids) != len(envelope["objects"]) or sorted(object_ids) != sorted(expected_ids):
            raise VerificationError("payload_membership_mismatch")
        if payload_version == 2 and not same_dependencies(
                envelope["asset_dependencies"], object_dependencies(envelope["objects"], dependencies)):
            raise VerificationError("payload_dependency_mismatch")
        result.append(Payload(sector_id, row["url"], row["sha256"], row["size"], data, world))
    return sorted(result, key=lambda p: (p.world, p.sector))


def session_policy(payloads, dependencies):
    policy = {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"],
        "Resource": [f"arn:aws:s3:::{BUCKET}/{p.key}" for p in payloads],
    }, {
        "Effect": "Allow", "Action": "s3:GetObject",
        "Resource": [f"arn:aws:s3:::{BUCKET}/{key}" for d in dependencies for _, key in d.storage_keys()],
    }]}
    if len(json.dumps(policy, separators=(",", ":"))) > 2048:
        raise VerificationError("session_policy_too_large")
    return policy


def get_object(client, key):
    try:
        response = client.get_object(Bucket=BUCKET, Key=key)
    except Exception as error:
        raise VerificationError(get_error_code(error)) from None
    status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
    if status in (403, 404):
        try:
            if response.get("Body") is not None:
                response["Body"].close()
        except Exception:
            raise VerificationError("storage_close_failed") from None
        raise VerificationError("access_denied" if status == 403 else "object_missing")
    return response


def read_object(response, expected, *, retain=False):
    body = response.get("Body")
    try:
        metadata = response.get("ResponseMetadata", {})
        headers = metadata.get("HTTPHeaders", {})
        if (metadata.get("HTTPStatusCode") != 200 or "ContentRange" in response or "content-range" in headers):
            raise VerificationError("incomplete_object_response")
        if "ContentEncoding" in response or "content-encoding" in headers:
            raise VerificationError("encoded_object_response")
        if type(response.get("ContentLength")) is not int or response["ContentLength"] != expected.size:
            raise VerificationError("content_length_mismatch")
        if body is None:
            raise VerificationError("missing_response_body")
        digest, size, data = hashlib.sha256(), 0, bytearray()
        while True:
            limit = min(64 * 1024, expected.size + 1 - size)
            chunk = body.read(limit)
            if not isinstance(chunk, bytes) or len(chunk) > limit:
                raise VerificationError("invalid_stream_response")
            if not chunk:
                break
            size += len(chunk)
            if size > expected.size:
                raise VerificationError("object_size_mismatch")
            digest.update(chunk)
            if retain:
                data.extend(chunk)
        if size != expected.size:
            raise VerificationError("object_size_mismatch")
        if digest.hexdigest() != expected.sha256:
            raise VerificationError("object_sha256_mismatch")
    except VerificationError:
        raise
    except Exception:
        raise VerificationError("storage_read_failed") from None
    finally:
        if body is not None:
            try:
                body.close()
            except Exception:
                raise VerificationError("storage_close_failed") from None
    return {"sha256": digest.hexdigest(), "size": size}, bytes(data)


def publish_object(client, payload):
    """A failed condition means an existing immutable object, never overwrite it."""
    created = False
    try:
        response = client.put_object(
            Bucket=BUCKET, Key=payload.key, Body=payload.data, IfNoneMatch="*",
            ACL="bucket-owner-full-control", ContentType="application/octet-stream",
            ChecksumAlgorithm="SHA256",
            ChecksumSHA256=base64.b64encode(bytes.fromhex(payload.sha256)).decode("ascii"),
        )
        if response.get("ResponseMetadata", {}).get("HTTPStatusCode") != 200:
            raise VerificationError("incomplete_put_response")
        created = True
    except VerificationError:
        raise
    except Exception as error:
        details = getattr(error, "response", {})
        code = details.get("Error", {}).get("Code") if isinstance(details, dict) else None
        if code not in ("PreconditionFailed", "412"):
            raise VerificationError(get_error_code(error)) from None
    observed, _ = read_object(get_object(client, payload.key), payload)
    return {**payload.metadata(), "verified": True, "created": created, "observed": observed}


def validate_glb(data):
    """Bounded framing/resource inspection; the production loader supplies parse proof."""
    if len(data) < 28 or len(data) > MAX_BYTES:
        raise VerificationError("invalid_glb_header")
    magic, version, length = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise VerificationError("invalid_glb_header")
    chunks, offset = [], 12
    while offset < len(data):
        if offset + 8 > len(data):
            raise VerificationError("invalid_glb_chunks")
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        if size == 0 or size % 4 or offset + size > len(data) or len(chunks) >= 2:
            raise VerificationError("invalid_glb_chunks")
        chunks.append((kind, data[offset:offset + size]))
        offset += size
    if len(chunks) != 2 or [kind for kind, _ in chunks] != [0x4E4F534A, 0x004E4942]:
        raise VerificationError("invalid_glb_chunks")
    try:
        document = json.loads(chunks[0][1], object_pairs_hook=unique_object, parse_constant=invalid_constant)
    except (UnicodeError, ValueError, RecursionError):
        raise VerificationError("invalid_glb_json") from None
    if not isinstance(document, dict) or document.get("asset", {}).get("version") != "2.0":
        raise VerificationError("invalid_glb_json")
    buffers, views, images = (document.get(key, []) for key in ("buffers", "bufferViews", "images"))
    if (not isinstance(buffers, list) or len(buffers) != 1 or not isinstance(buffers[0], dict)
            or "uri" in buffers[0] or type(buffers[0].get("byteLength")) is not int
            or not 0 < buffers[0]["byteLength"] <= len(chunks[1][1])
            or len(chunks[1][1]) - buffers[0]["byteLength"] > 3
            or not isinstance(views, list) or not isinstance(images, list)):
        raise VerificationError("non_embedded_glb_resource")
    for view in views:
        if (not isinstance(view, dict) or type(view.get("buffer")) is not int or view["buffer"] != 0
                or type(view.get("byteOffset", 0)) is not int or view.get("byteOffset", 0) < 0
                or type(view.get("byteLength")) is not int or view["byteLength"] <= 0
                or view.get("byteOffset", 0) + view["byteLength"] > buffers[0]["byteLength"]):
            raise VerificationError("invalid_glb_buffer_view")
    for image in images:
        if (not isinstance(image, dict) or "uri" in image
                or type(image.get("bufferView")) is not int or not 0 <= image["bufferView"] < len(views)
                or image.get("mimeType") not in ("image/png", "image/jpeg", "image/webp")):
            raise VerificationError("non_embedded_glb_resource")
    extensions = {}
    for field in ("extensionsUsed", "extensionsRequired"):
        names = document.get(field, [])
        if (not isinstance(names, list) or len(names) > 32
                or any(not isinstance(name, str) or re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,79}", name) is None
                       for name in names) or len(set(names)) != len(names)):
            raise VerificationError("invalid_glb_extensions")
        extensions[field] = sorted(names)
    if not set(extensions["extensionsRequired"]).issubset(extensions["extensionsUsed"]):
        raise VerificationError("invalid_glb_extensions")
    meshes = document.get("meshes", [])
    if not isinstance(meshes, list) or not meshes:
        raise VerificationError("invalid_glb_meshes")
    if document.get("animations", []) or document.get("skins", []):
        raise VerificationError("non_static_glb")
    return {"version": 2, "selfContained": True, "jsonBytes": len(chunks[0][1]),
            "binBytes": len(chunks[1][1]), "buffers": 1, "bufferViews": len(views),
            "images": len(images), "meshes": len(meshes), **extensions}


def write_private_model(root, dependency, data):
    target = root / dependency.url.lstrip("/")
    current = root
    for part in target.relative_to(root).parts[:-1]:
        current /= part
        if not current.exists():
            current.mkdir(mode=0o700)
        if current.is_symlink() or not current.is_dir():
            raise VerificationError("invalid_private_model_directory")
    with os.fdopen(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as output:
        output.write(data)


def verify_model(client, dependency, model_root=None):
    checks = []
    for layout, key in dependency.storage_keys():
        try:
            response = get_object(client, key)
        except VerificationError as error:
            if str(error) not in ("object_missing", "access_denied"):
                raise
            checks.append({"layout": layout, "result": str(error)})
            continue
        # Only GET request errors above permit fallback. No bad response,
        # checksum, GLB framing, or resource declaration can try another key.
        observed, data = read_object(response, dependency, retain=True)
        glb = validate_glb(data)
        if model_root is not None:
            write_private_model(model_root, dependency, data)
        checks.append({"layout": layout, "result": "verified"})
        return {**dependency.metadata(), "verified": True, "layout": layout, "key": key,
                "checks": checks, "observed": observed, "glb": glb}
    # A denied key is unknown availability, even when another layout is absent.
    raise VerificationError("access_denied" if any(c["result"] == "access_denied" for c in checks)
                            else "object_missing")


def initial_receipt(commit, run_id, payloads, dependencies):
    if re.fullmatch(r"[a-f0-9]{40}", commit) is None or re.fullmatch(r"[0-9]{1,20}", run_id) is None:
        raise VerificationError("invalid_run_metadata")
    return {"schemaVersion": 2, "verified": False, "status": "error",
            "errorCode": "publication_not_completed", "sourceCommit": commit,
            "workflowRunId": run_id, "catalog": CATALOG,
            "fixtures": [scope[0] for scope in FIXTURES.values()],
            "dependencyCatalog": DEPENDENCY_CATALOG, "bucket": BUCKET, "region": REGION,
            "payloads": [{**p.metadata(), "verified": False} for p in payloads],
            "dependencies": [{**d.metadata(), "verified": False} for d in dependencies]}


def check_readbacks(receipt, payloads, dependencies, commit, run_id):
    expected = initial_receipt(commit, run_id, payloads, dependencies)
    if (not isinstance(receipt, dict) or any(receipt.get(k) != expected[k] for k in (
            "schemaVersion", "sourceCommit", "workflowRunId", "catalog", "fixtures",
            "dependencyCatalog", "bucket", "region"))
            or not isinstance(receipt.get("payloads"), list) or len(receipt["payloads"]) != len(payloads)
            or not isinstance(receipt.get("dependencies"), list) or len(receipt["dependencies"]) != len(dependencies)):
        raise VerificationError("unverified_publication_receipt")
    for field, objects in (("payloads", payloads), ("dependencies", dependencies)):
        for row, item in zip(receipt[field], objects):
            if (not isinstance(row, dict) or row.get("verified") is not True
                    or any(row.get(k) != v for k, v in item.metadata().items())
                    or row.get("observed") != {"sha256": item.sha256, "size": item.size}):
                raise VerificationError("payload_receipt_mismatch" if field == "payloads" else "model_receipt_mismatch")
            if field == "dependencies":
                keys = item.storage_keys()
                layouts = [layout for layout, _ in keys]
                layout, glb, checks = row.get("layout"), row.get("glb"), row.get("checks")
                if layout not in layouts or row.get("key") != dict(keys)[layout]:
                    raise VerificationError("model_receipt_mismatch")
                expected_layouts = layouts[:layouts.index(layout) + 1]
                if (not isinstance(checks, list) or len(checks) != len(expected_layouts)
                        or any(not isinstance(c, dict) or c.get("layout") != expected_layouts[i]
                               or c.get("result") not in (("verified",) if i == len(checks) - 1
                                                         else ("object_missing", "access_denied"))
                               for i, c in enumerate(checks))
                        or not isinstance(glb, dict) or glb.get("version") != 2
                        or glb.get("selfContained") is not True or glb.get("buffers") != 1
                        or any(type(glb.get(k)) is not int or glb[k] < 0
                               for k in ("jsonBytes", "binBytes", "bufferViews", "images", "meshes"))
                        or not glb["jsonBytes"] or not glb["binBytes"] or not glb["meshes"]):
                    raise VerificationError("model_receipt_mismatch")


def check_smoke(smoke, dependencies, commit, run_id):
    expected = [{"url": d.url, "sha256": d.sha256, "size": d.size} for d in dependencies]
    if (not isinstance(smoke, dict) or smoke.get("schemaVersion") != 1
            or smoke.get("status") != "verified" or smoke.get("verified") is not True
            or smoke.get("sourceCommit") != commit or smoke.get("workflowRunId") != run_id
            or not isinstance(smoke.get("dependencies"), list)
            or any(not isinstance(d, dict) for d in smoke["dependencies"])
            or sorted(smoke["dependencies"], key=lambda d: str(d.get("url"))) != sorted(expected, key=lambda d: d["url"])
            or not isinstance(smoke.get("checks"), dict)
            or any(smoke["checks"].get(check) is not True for check in SMOKE_CHECKS)):
        raise VerificationError("model_smoke_not_verified")
    # Keep the activation receipt bounded and free of browser paths or logs.
    return {key: smoke[key] for key in (
        "schemaVersion", "status", "verified", "sourceCommit", "workflowRunId", "dependencies", "checks")}


def check_receipt(receipt, payloads, dependencies, commit, run_id, bundle, release):
    if not isinstance(receipt, dict) or receipt.get("verified") is not True or receipt.get("status") != "verified":
        raise VerificationError("unverified_publication_receipt")
    check_readbacks(receipt, payloads, dependencies, commit, run_id)
    check_smoke(receipt.get("modelSmoke"), dependencies, commit, run_id)
    if (not isinstance(bundle, dict) or bundle.get("environment") != "staging"
            or bundle.get("commit") != commit or not isinstance(release, dict)
            or release.get("environment") != "staging" or release.get("version") != 1
            or not isinstance(release.get("id"), str) or bundle.get("assetRelease") != release["id"]
            or not isinstance(release.get("assets"), dict)):
        raise VerificationError("staging_bundle_mismatch")
    for item in [*payloads, *dependencies]:
        if release["assets"].get(item.url) != {"sha256": item.sha256, "size": item.size}:
            raise VerificationError("staging_catalog_mismatch")


def main(argv=None, client_factory=storage_client):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("prepare", "publish", "finalize", "check-receipt"))
    parser.add_argument("--receipt", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--asset-release", type=Path)
    parser.add_argument("--models-dir", type=Path)
    parser.add_argument("--smoke-receipt", type=Path)
    args = parser.parse_args(argv)
    receipt = {"schemaVersion": 2, "status": "error", "verified": False}
    private_root, succeeded = None, False
    try:
        dependencies = load_dependencies(ROOT)
        payloads = load_payloads(ROOT, dependencies)
        receipt = initial_receipt(args.commit, args.run_id, payloads, dependencies)
        if args.command in ("finalize", "check-receipt"):
            receipt = read_json(args.receipt, MAX_RECEIPT_BYTES)
            if args.command == "check-receipt":
                if args.bundle is None or args.asset_release is None:
                    raise VerificationError("missing_bundle_metadata")
                check_receipt(receipt, payloads, dependencies, args.commit, args.run_id,
                              read_json(args.bundle, 16 * 1024), read_json(args.asset_release, 16 * MAX_BYTES))
                print("Verified regional payload, model readbacks and browser smoke match this staging bundle")
                return 0
            check_readbacks(receipt, payloads, dependencies, args.commit, args.run_id)
            if args.smoke_receipt is None:
                raise VerificationError("model_smoke_not_verified")
            receipt["modelSmoke"] = check_smoke(read_json(args.smoke_receipt, MAX_RECEIPT_BYTES),
                                               dependencies, args.commit, args.run_id)
            receipt.pop("errorCode", None)
            receipt.update(status="verified", verified=True)
            succeeded = True
        else:
            write_receipt(args.receipt, receipt)
            policy = session_policy(payloads, dependencies)
            if args.command == "prepare":
                print(json.dumps(policy, separators=(",", ":")))
                return 0
            if args.models_dir is not None:
                path = args.models_dir
                if (not path.is_absolute() or path.exists() or path.is_symlink()
                        or path.resolve() == ROOT.resolve() or ROOT.resolve() in path.resolve().parents):
                    raise VerificationError("invalid_private_model_directory")
                path.mkdir(mode=0o700)
                private_root = path.resolve(strict=True)
            try:
                client = client_factory()
            except Exception:
                raise VerificationError("storage_client_unavailable") from None
            for index, dependency in enumerate(dependencies):
                try:
                    receipt["dependencies"][index] = verify_model(client, dependency, private_root)
                except VerificationError as error:
                    receipt["dependencies"][index]["errorCode"] = str(error)
                    raise
                write_receipt(args.receipt, receipt)
            for index, payload in enumerate(payloads):
                receipt["payloads"][index] = publish_object(client, payload)
                write_receipt(args.receipt, receipt)
            receipt.update(status="readback_verified", verified=False, errorCode="model_smoke_not_completed")
            succeeded = True
    except VerificationError as error:
        receipt.update(status="error", verified=False, errorCode=str(error))
    except Exception:
        receipt.update(status="error", verified=False, errorCode="publication_setup_failed")
    finally:
        if private_root is not None and not succeeded:
            shutil.rmtree(private_root, ignore_errors=True)
    if args.command == "check-receipt":
        print(receipt["errorCode"], file=sys.stderr)
        return 1
    try:
        write_receipt(args.receipt, receipt)
    except OSError:
        print("Cannot write the publication receipt", file=sys.stderr)
        return 1
    print(json.dumps(receipt, sort_keys=True))
    return 0 if succeeded else 1


if __name__ == "__main__":
    raise SystemExit(main())
