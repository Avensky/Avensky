"""Rebuild only reviewed image views in approved normalized models."""
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

# Isolated mode ignores sys.path from the environment. Load only the adjacent,
# reviewed helpers, never code from the private model's working directory.
if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from derive_fleet_drive import DETAIL, ROAD, SOURCES, memory_reduction
import fleet_detail_maps as detail
from ninja_drive_maps import DECODE, THRESHOLDS, pack, reduce_map, require, unpack


def role(name, index):
    if name in DETAIL or name in ROAD:
        return detail.layout(name, index)[2]
    if name == "sprinter":
        if index == 7:
            return "normal"
        if index in (0, 6, 8):
            return "blend"
    return "color"


def two_thirds(rgb):
    """An exact linear-light box filter for the LC300's 3072 to 2048 map.

    Each group of three texels contributes 2:1 to the first output and
    1:2 to the second. Apply that footprint in both axes.
    """
    h, w, c = rgb.shape
    require(h % 3 == w % 3 == 0 and c == 3, "three-to-two layout")
    out = np.empty((h // 3 * 2, w // 3 * 2, 3), dtype=np.uint8)
    for y in range(0, h, 96):
        strip = DECODE[rgb[y:y+96]]
        dest = out[y//3*2:y//3*2+len(strip)//3*2]
        for row, start in enumerate((0, 2)):
            vertical = 2 * strip[start::3] + strip[1::3]
            for col, edge in enumerate((0, 2)):
                values = (2 * vertical[:, edge::3] + vertical[:, 1::3]) / 9
                dest[row::2, col::2] = np.searchsorted(THRESHOLDS, values, side="right")
    return out


def encode(small, profile):
    stream = BytesIO()
    small.save(stream, format="PNG", compress_level=8, icc_profile=profile)
    return stream.getvalue()


def convert_png(raw, name, index):
    kind = role(name, index)
    edge = 3072 if (name, index) == ("lc300", 6) else 4096
    palette = index == 0 and name in ("camry", "fortuner")
    expected = "P" if palette else "RGBA" if kind == "blend" else "RGB"
    with Image.open(BytesIO(raw), formats=["PNG"]) as img:
        require(img.mode == expected and img.size == (edge, edge) and not img.is_animated
                and "transparency" not in img.info and img.getexif().get(274, 1) == 1, "PNG layout")
        # Preserve profile bytes. Do not let a palette index, alpha, or normal
        # vector pass through a color space transformation.
        profile = img.info.get("icc_profile")
        if edge == 3072:
            data = two_thirds(np.asarray(img))
        elif kind == "normal":
            data = reduce_map(np.asarray(img), "normal")
            lengths = np.linalg.norm(data.astype(np.float32) / 127.5 - 1, axis=2)
            require(np.max(np.abs(lengths - 1)) < .007, "unit normals")
        else:
            pixels = np.asarray(img.convert("RGBA"))
            data = reduce_map(pixels, kind)
            if kind == "blend":
                total = pixels[..., 3].reshape(2048, 2, 2048, 2).sum(axis=(1, 3), dtype=np.int32)
                require(np.max(np.abs(4 * data[..., 3].astype(np.int32) - total)) <= 2, "coverage")
            else:
                data = data[..., :3]
    small = Image.fromarray(data)
    encoded = encode(small, profile)
    # Flat indexed artwork can grow when expanded into RGB. Keep a palette
    # only when needed to avoid growth, and bound the error before WebGL QA.
    if palette and len(encoded) >= len(raw):
        indexed = small.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        decoded = np.asarray(indexed.convert("RGB"))
        error = np.abs(decoded.astype(np.int16) - data)
        require(error.mean() <= 2 and np.mean(error > 16) < .005, "palette precision")
        encoded = encode(indexed, profile)
        data = decoded
    with Image.open(BytesIO(encoded), formats=["PNG"]) as check:
        require(check.size == (2048, 2048) and check.info.get("icc_profile") == profile
                and np.array_equal(np.asarray(check.convert(expected if not palette else "RGB")), data),
                "PNG round trip")
    return encoded


# Five distinct Civic image slots reuse complete, untouched PNG ranges.
# Preserve both the independent bindings and the shared bytes after relocation.
ALIASES = {"spoon": {18: 16, 25: 4, 28: 1, 46: 1, 53: 52}}


def check_layout(doc, binary, spec, name):
    views = doc["bufferViews"]
    require(len(views) == spec.first_view + spec.images and len(doc["images"]) == spec.images, "layout")
    require(all(0 <= a["bufferView"] < spec.first_view and "sparse" not in a
                for a in doc["accessors"]), "accessors")
    for v in views[:spec.first_view]:
        start = v.get("byteOffset", 0)
        require(v["buffer"] == 0 and 0 <= start < start + v["byteLength"] <= spec.prefix, "geometry")
    cursor = spec.prefix
    for i, image in enumerate(doc["images"]):
        require("uri" not in image and image["bufferView"] == spec.first_view + i, "image")
        v = views[image["bufferView"]]
        donor = ALIASES.get(name, {}).get(i)
        if donor is not None:
            require(0 <= donor < i and donor not in spec.resize and i not in spec.resize and
                    image["mimeType"] == doc["images"][donor]["mimeType"] == "image/png" and
                    v == views[spec.first_view + donor], "shared PNG range")
            continue
        require(v["buffer"] == 0 and v["byteOffset"] == cursor + (-cursor % 4), "alignment")
        cursor = v["byteOffset"] + v["byteLength"]
        if i in spec.resize:
            mime = detail.layout(name, i)[1] if name in DETAIL or name in ROAD else "image/png"
            require(image["mimeType"] == mime, "type")
    require(cursor == len(binary), "unclaimed bytes")
    roles = {i: set() for i in spec.resize}
    for material in doc["materials"]:
        pbr = material.get("pbrMetallicRoughness", {})
        alpha = material.get("alphaMode", "OPAQUE")
        base = {"MASK": "mask", "BLEND": "blend", "OPAQUE": "color"}[alpha]
        if name in ("zx6r", "rubicon", "sport_s") and alpha == "MASK" and \
                "baseColorTexture" in pbr and doc["textures"][pbr["baseColorTexture"]["index"]]["source"] in roles:
            require(material.get("alphaCutoff", .5) == .5 and
                    pbr.get("baseColorFactor", [1, 1, 1, 1])[3] == 1, "unexpected alpha threshold")
        slots = [(pbr.get("baseColorTexture"), base),
                 (material.get("normalTexture"), "normal"), (material.get("occlusionTexture"), "other"),
                 (material.get("emissiveTexture"), "emissive"), (pbr.get("metallicRoughnessTexture"), "linear")]
        for binding, use in slots:
            if binding:
                source = doc["textures"][binding["index"]]["source"]
                if source in roles:
                    roles[source].add(use)
    require(all(kinds == {role(name, i)} for i, kinds in roles.items()), "unexpected texture use")


def derive(name, raw, masks=None):
    if masks is None:
        masks = {}
    spec = SOURCES[name]
    require(len(raw) == spec.size and sha256(raw).hexdigest() == spec.sha, "source")
    before, source = unpack(raw)
    check_layout(before, source, spec, name)
    after = deepcopy(before)
    binary = bytearray(source[:spec.prefix])
    for i, v in enumerate(after["bufferViews"][spec.first_view:]):
        donor = ALIASES.get(name, {}).get(i)
        if donor is not None:
            v["byteOffset"] = after["bufferViews"][spec.first_view + donor]["byteOffset"]
            continue
        p = v["byteOffset"]
        part = source[p:p+v["byteLength"]]
        if i in spec.resize:
            part = (detail.convert(part, name, i, masks) if name in DETAIL or name in ROAD else convert_png(part, name, i))
        binary.extend(bytes(-len(binary) % 4))
        v.update(byteOffset=len(binary), byteLength=len(part))
        binary.extend(part)
    after["buffers"][0]["byteLength"] = len(binary)
    output = pack(after, binary)
    parsed, result = unpack(output)
    check_layout(parsed, result, spec, name)
    require(result == binary and result[:spec.prefix] == source[:spec.prefix], "geometry changed")
    for i, v in enumerate(parsed["bufferViews"][spec.first_view:]):
        original = before["bufferViews"][spec.first_view+i]
        if i not in spec.resize:
            p, q = v["byteOffset"], original["byteOffset"]
            require(result[p:p+v["byteLength"]] == source[q:q+original["byteLength"]], "untouched image")
        for key in ("byteOffset", "byteLength"):
            v[key] = original[key]
    parsed["buffers"][0]["byteLength"] = len(source)
    require(parsed == before and len(output) < spec.size, "model parity or size")
    return output, sha256(result[:spec.prefix]).hexdigest()


if __name__ == "__main__":
    try:
        model, src, dst = sys.argv[1:]
        masks = {}
        glb, geometry = derive(model, Path(src).read_bytes(), masks)
        with Path(dst).open("xb") as f:
            f.write(glb)
        spec = SOURCES[model]
        report = dict(vehicle=model, sha256=sha256(glb).hexdigest(), size=len(glb), geometry=geometry,
                      maps=len(spec.resize), saved=spec.size-len(glb), mib=memory_reduction(model))
        if masks:
            report["masks"] = masks
        print(json.dumps(report))
    except Exception as exc:
        # Report a line number in this reviewed module, never image or vendor data.
        tb = exc.__traceback__
        line = detail_line = 0
        while tb:
            if tb.tb_frame.f_code.co_filename == __file__:
                line = tb.tb_lineno
            if tb.tb_frame.f_code.co_filename == detail.__file__:
                detail_line = tb.tb_lineno
            tb = tb.tb_next
        print("stage=" + str(line) + " detail=" + str(detail_line))
        sys.exit(1)
