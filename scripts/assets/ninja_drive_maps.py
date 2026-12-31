"""Restore the Ninja's painted shell before exporting either texture size."""
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image

ORIGINAL = "91aa141131eb53269b8aa7931f9860fe821a9a5024a636e7424f1e50ad9de7a9"
ORIGINAL_BYTES = 141501840
PREFIX = 18151720
PREFIX_SHA = "4a113afecc2e0c1da94141ab025a2ec40b6b30f9dbd06d4fe9e8805de1205aa7"
ROLES = ("color", "normal", "linear", "blend", "normal", "linear",
         "shell", "normal", "linear", "emissive", "color", "normal", "linear")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def linear(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


# Scalar tables keep sRGB quantization stable between runner CPUs.
DECODE = np.array([linear(i / 255) for i in range(256)])
THRESHOLDS = np.array([linear((i + .5) / 255) for i in range(255)])


def reduce_map(source, role):
    """One mip step, area weighted in the map's own space."""
    h, w, channels = source.shape
    require(h % 2 == w % 2 == 0 and channels in (3, 4), "invalid image dimensions")
    require(role in ROLES and (channels == 4) == (role in ("color", "blend", "emissive", "shell")), "wrong channels")
    out = np.empty((h // 2, w // 2, channels), dtype=np.uint8)
    for y in range(0, h, 128):
        strip = source[y:y+128]
        pixels = strip.reshape(len(strip)//2, 2, w//2, 2, channels)
        dest = out[y//2:y//2+len(strip)//2]
        sums = pixels.sum(axis=(1, 3), dtype=np.int32)
        if role == "normal":
            vectors = sums.astype(np.float64) * 2 - 4 * 255
            length = np.sqrt((vectors * vectors).sum(axis=2))
            vectors[length == 0] = (0, 0, 1)
            unit = vectors / np.maximum(length[..., None], 1)
            dest[:] = np.floor((unit + 1) * 127.5 + .5).clip(0, 255)
        elif role == "linear":
            # glTF G = roughness, B = metalness. Keep R independent too.
            dest[:] = (sums + 2) // 4
        else:
            rgb = DECODE[pixels[..., :3]]
            if role == "blend":
                rgb *= pixels[..., 3:4]
                averaged = rgb.sum(axis=(1, 3)) / np.maximum(sums[..., 3:4], 1)
            else:
                averaged = rgb.sum(axis=(1, 3)) * .25
            dest[..., :3] = np.searchsorted(THRESHOLDS, averaged, side="right")
            dest[..., 3] = 255 if role == "shell" else (sums[..., 3] + 2) // 4
    return out


def export_png(raw, role, edge):
    require(edge in (2048, 4096), "invalid resolution")
    if edge == 4096 and role != "shell":
        return raw
    with Image.open(BytesIO(raw), formats=["PNG"]) as image:
        require(image.size == (4096, 4096) and image.mode in ("RGB", "RGBA"), "unexpected PNG")
        require(not image.is_animated and not set(image.info).intersection(
            ("icc_profile", "gamma", "srgb", "transparency")), "unexpected color management")
        source = np.asarray(image)
        # The 1003 atlas has RGB under zero alpha. Restore it before
        # filtering. Weighting RGB by coverage destroyed the driving paint.
        if role == "shell":
            require(image.mode == "RGBA" and np.count_nonzero(source[..., 3]) == 1292,
                    "unexpected shell coverage")
        if edge == 4096:
            small = source.copy()
            small[..., 3] = 255
        else:
            small = reduce_map(source, role)
    if role == "shell":
        require(np.all(small[..., 3] == 255) and np.any(small[..., :3]), "missing paint")
    if role == "blend":
        # Each 2x2 footprint must preserve coverage to within half an alpha code.
        total = source[..., 3].reshape(2048, 2, 2048, 2).sum(axis=(1,3), dtype=np.int32)
        require(np.max(np.abs(4 * small[..., 3].astype(np.int32) - total)) <= 2, "coverage")
    if role == "normal":
        length = np.linalg.norm(small.astype(np.float32) / 127.5 - 1, axis=2)
        require(np.max(np.abs(length - 1)) < .007, "normal length")
    stream = BytesIO()
    Image.fromarray(small).save(stream, format="PNG", compress_level=7)
    result = stream.getvalue()
    with Image.open(BytesIO(result), formats=["PNG"]) as check:
        require(check.size == (edge, edge) and np.array_equal(small, np.asarray(check)), "PNG round trip")
    return result


def unpack(data):
    tag, version, size, json_size, kind = struct.unpack_from("<4sIII4s", data)
    require(tag == b"glTF" and version == 2 and size == len(data) and kind == b"JSON", "header")
    position = 20 + json_size
    n, kind = struct.unpack_from("<I4s", data, position)
    require(kind == b"BIN\0" and n % 4 == json_size % 4 == 0 and position + n + 8 == size, "chunks")
    doc = json.loads(data[20:position])
    require(len(doc["buffers"]) == 1 and set(doc["buffers"][0]) == {"byteLength"}, "external buffer")
    real = doc["buffers"][0]["byteLength"]
    require(0 <= n - real < 4, "buffer padding")
    return doc, memoryview(data)[position+8:position+8+real]


def pack(doc, binary):
    meta = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    padded = bytes(binary) + bytes(-len(binary) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(meta) + len(padded), len(meta), b"JSON")
            + meta + struct.pack("<I4s", len(padded), b"BIN\0") + padded)


def layout(doc):
    require(len(doc["bufferViews"]) == 58 and len(doc["images"]) == len(doc["textures"]) == 13, "count")
    require(len(doc["materials"]) == 4 and not doc.get("samplers"), "materials")
    for i, (mat, base) in enumerate(zip(doc["materials"], [0, 3, 6, 10])):
        require(mat["name"] == str(1001 + i), "material order")
        pbr = mat["pbrMetallicRoughness"]
        require(mat.get("alphaMode", "OPAQUE") == ("BLEND" if i in (1,2) else "OPAQUE"), "alpha")
        require([pbr["baseColorTexture"]["index"], mat["normalTexture"]["index"],
                 pbr["metallicRoughnessTexture"]["index"]] == [base, base+1, base+2], "roles")
    require(doc["materials"][2]["emissiveTexture"]["index"] == 9, "emissive")
    for i, image in enumerate(doc["images"]):
        require(image["bufferView"] == 45+i and "uri" not in image and image["mimeType"] == "image/png"
                and doc["textures"][i]["source"] == i, "image binding")
    require(all(0 <= a["bufferView"] < 45 and "sparse" not in a for a in doc["accessors"]), "accessors")
    for v in doc["bufferViews"][:45]:
        require(v["buffer"] == 0 and 0 <= v.get("byteOffset", 0) < v.get("byteOffset", 0) + v["byteLength"] <= PREFIX, "geometry extent")


def derive(raw, edge=2048):
    require(len(raw) == ORIGINAL_BYTES and sha256(raw).hexdigest() == ORIGINAL, "source pin")
    before, source = unpack(raw)
    layout(before)
    require(sha256(source[:PREFIX]).hexdigest() == PREFIX_SHA, "geometry pin")
    # Preserve aliases (including overlapping color accessors), gaps and unused
    # views exactly. Only image spans and the 1003 alpha mode may change.
    after = deepcopy(before)
    after["materials"][2]["alphaMode"] = "OPAQUE"
    binary = bytearray(source[:PREFIX])
    cursor = PREFIX
    hashes = []
    for i, role in enumerate(ROLES):
        v = after["bufferViews"][45 + i]
        start = v["byteOffset"]
        require(v["buffer"] == 0 and start == cursor + (-cursor % 4), "noncontiguous image tail")
        cursor = start + v["byteLength"]
        image = export_png(source[start:cursor], role, edge)
        binary.extend(bytes(-len(binary) % 4))
        v.update(byteOffset=len(binary), byteLength=len(image))
        binary.extend(image)
        hashes.append(sha256(image).digest())
    require(cursor == len(source), "unaccounted tail")
    after["buffers"][0]["byteLength"] = len(binary)
    output = pack(after, binary)
    verified, encoded = unpack(output)
    require(encoded[:PREFIX] == source[:PREFIX] and len(encoded) == len(binary), "geometry parity")
    for i in range(13):
        v = verified["bufferViews"][45 + i]
        start = v["byteOffset"]
        require(sha256(encoded[start:start + v["byteLength"]]).digest() == hashes[i], "view mismatch")
        for field in ("byteOffset", "byteLength"):
            v[field] = before["bufferViews"][45+i][field]
    verified["buffers"][0]["byteLength"] = len(source)
    require(verified["materials"][2]["alphaMode"] == "OPAQUE", "shell blend")
    verified["materials"][2]["alphaMode"] = "BLEND"
    require(verified == before, "model parity")
    # Only a single PNG is re-encoded for the garage. Its encoder can
    # legitimately need more bytes even though its resolution is unchanged.
    ceiling = ORIGINAL_BYTES if edge == 2048 else ORIGINAL_BYTES + 4 * 1024 * 1024
    require(len(output) < ceiling, "export size")
    return output


if __name__ == "__main__":
    edge = int(sys.argv[3])
    candidate = derive(Path(sys.argv[1]).read_bytes(), edge)
    with Path(sys.argv[2]).open("xb") as stream:
        stream.write(candidate)
    print(json.dumps(dict(source=ORIGINAL, sha256=sha256(candidate).hexdigest(),
                          size=len(candidate), geometry=PREFIX_SHA, maps=13, edge=edge, blended=1)))
