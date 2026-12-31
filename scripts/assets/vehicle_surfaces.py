"""Offline texture and geometry evidence for a private, embedded truck GLB."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

from fleet_geometry import elements, view_bytes
from ninja_drive_maps import require, unpack


def pixels(uv, width, height, sampler):
    coords = np.empty(uv.shape, dtype=np.int64)
    for axis, (key, length) in enumerate([("wrapS", width), ("wrapT", height)]):
        value = uv[:, axis]
        mode = sampler.get(key, 10497)
        if mode == 10497:
            value = value % 1
        elif mode == 33648:
            value = 1 - np.abs(value % 2 - 1)
        else:
            require(mode == 33071, "unknown sampler")
        coords[:, axis] = np.clip(value * length, 0, length - 1)
    return coords


def probe(image, uv, indices, sampler):
    """Sample triangle interiors, not the overall variety of an unrelated atlas."""
    require(np.isfinite(uv).all(), "non-finite UV")
    tri = uv[indices.reshape(-1, 3)]
    u = tri[:, 1] - tri[:, 0]
    v = tri[:, 2] - tri[:, 0]
    area = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])
    valid = tri[area > 1e-12]
    if not len(valid):
        return dict(status="collapsed UV", mappedTriangles=0)
    # Include three asymmetric points so a two-triangle panel can show variation.
    samples = valid[::max(1, len(valid) // 8192)]
    points = (samples.sum(axis=1, keepdims=True) + 2 * samples) / 5
    xy = pixels(points.reshape(-1, 2), image.width, image.height, sampler)
    ids = np.unique(xy[:, 1]*image.width + xy[:, 0])
    values = np.asarray(image)[ids // image.width, ids % image.width, :]
    contrast = int(np.ptp(values[:, :3], axis=0).max())
    status = ("transparent" if not values[:, 3].any() else
              "tiny footprint" if len(ids) < 3 else "flat sample" if contrast == 0 else "varied sample")
    return dict(status=status, mappedTriangles=len(valid), sampledTexels=len(ids), rgbRange=contrast)


def audit(raw):
    doc, binary = unpack(raw)
    cache, parts = {}, []
    views = doc["bufferViews"]

    def array(i):
        acc = doc["accessors"][i]
        view = views[acc["bufferView"]]
        return elements(acc, view, view_bytes(view, binary))

    def texture(primitive, info, indices, count):
        if not info:
            return dict(status="no map")
        tex = doc["textures"][info["index"]]
        ext = info.get("extensions", {}).get("KHR_texture_transform", {})
        channel = ext.get("texCoord", info.get("texCoord", 0))
        uv_index = primitive["attributes"].get("TEXCOORD_"+str(channel))
        if uv_index is None:
            return dict(status="missing UV")
        uv = array(uv_index)
        require(uv.shape == (count, 2), "UV count")
        if uv.dtype.kind == "u":
            require(doc["accessors"][uv_index].get("normalized"), "unnormalized UV")
            uv = uv / np.iinfo(uv.dtype).max
        angle = ext.get("rotation", 0)
        c, s = np.cos(angle), np.sin(angle)
        uv = (uv * ext.get("scale", [1, 1])) @ np.array([[c, s], [-s, c]]) + ext.get("offset", [0, 0])
        sampler = doc["samplers"][tex["sampler"]] if "sampler" in tex else {}
        i = tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source", tex.get("source"))
        if i is None or "bufferView" not in doc["images"][i]:
            return dict(status="unsupported or external image")
        if i not in cache:
            data = view_bytes(views[doc["images"][i]["bufferView"]], binary)
            with Image.open(BytesIO(data), formats=["PNG", "JPEG", "WEBP"]) as im:
                cache[i] = im.convert("RGBA")
        return dict(image=i, resolution=cache[i].size, **probe(cache[i], uv, indices, sampler))

    todo = list(doc["scenes"][doc.get("scene", 0)]["nodes"])
    visited = set()
    while todo:
        i = todo.pop()
        require(i not in visited, "multiple node parents or cycle")
        visited.add(i)
        node = doc["nodes"][i]
        todo.extend(node.get("children", []))
        if "mesh" not in node:
            continue
        mesh = doc["meshes"][node["mesh"]]
        for idx, p in enumerate(mesh["primitives"]):
            require(p.get("mode", 4) == 4, "expected triangles")
            count = doc["accessors"][p["attributes"]["POSITION"]]["count"]
            indices = array(p["indices"]).ravel() if "indices" in p else np.arange(count)
            require(len(indices) > 0 and len(indices) % 3 == 0 and indices.min() >= 0
                    and indices.max() < count, "triangle indices")
            m = doc["materials"][p["material"]] if "material" in p else {}
            maps = {"color": m.get("pbrMetallicRoughness", {}).get("baseColorTexture"),
                    "normal": m.get("normalTexture"), "emission": m.get("emissiveTexture")}
            parts.append(dict(node=i, name=node.get("name", mesh.get("name", "")), primitive=idx,
                              material=m.get("name", ""), triangles=len(indices)//3,
                              maps={k: texture(p, info, indices, count) for k, info in maps.items()}))
    require(parts, "no visible geometry")
    return dict(sha256=sha256(raw).hexdigest(), bytes=len(raw), primitives=len(parts),
                triangles=sum(p["triangles"] for p in parts), parts=parts)


if __name__ == "__main__":
    print(json.dumps(audit(Path(sys.argv[1]).read_bytes()), indent=2))
