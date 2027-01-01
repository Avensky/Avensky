"""Height lookup for the hash-pinned Cays normal room; resolve only local source-backed faces."""
from collections import defaultdict
import hashlib
import json
import struct

import numpy as np

MANIFEST_PIN = "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f"
COLLISION_PIN = "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"
NATIVE_SEARCH_DATUM_M = 2


def read_layers(root, origin, xy):
    manifest = (root / "manifest.json").read_bytes()
    raw = (root / "collision.bin").read_bytes()
    if (hashlib.sha256(manifest).hexdigest() != MANIFEST_PIN or
            hashlib.sha256(raw).hexdigest() != COLLISION_PIN or
            json.loads(manifest)["collision_sha256"] != COLLISION_PIN):
        raise ValueError("Expected the pinned frozen normal-room collision and manifest.")
    magic, east, negative_north, pages, links = struct.unpack_from("<8sddII", raw)
    if (magic, east, negative_north) != (b"AVMIX001", origin[0], -origin[1]):
        raise ValueError("Unexpected room coordinates.")

    # Each 10 m source page can reference geometry owned by a neighbor.
    lo, hi = xy.min(axis=0) - 50., xy.max(axis=0) + 50.
    layers = {1: [], 2: []}
    pos = 32
    for _ in range(pages):
        page_east, page_north, flags = struct.unpack_from("<iiI", raw, pos)
        pos += 12
        x, z = page_east-east, -negative_north-page_north
        include = lo[0] <= x <= hi[0] and lo[1] <= z <= hi[1]
        for kind in (1, 2):
            if not flags & kind:
                continue
            n_vertices, n_faces = struct.unpack_from("<II", raw, pos)
            pos += 8
            if include and n_faces:
                vertices = np.frombuffer(raw, "<f4", n_vertices * 3, pos).reshape(-1, 3)
                faces = np.frombuffer(raw, "<u4", n_faces * 3, pos+n_vertices*12).reshape(-1, 3)
                layers[kind].append(vertices[faces].astype(float))
            pos += 12*(n_vertices+n_faces)
    if pos + 16*links != len(raw):
        raise ValueError("Unexpected collision length.")
    return {k: HeightIndex(triangles) for k, triangles in layers.items()}


class HeightIndex:
    """Barycentric surface rays on a 10 m grid. Preserve missing triangles."""
    def __init__(self, pieces):
        triangles = np.concatenate(pieces) if pieces else np.empty((0, 3, 3))
        a = triangles[:, 0]
        b, c = triangles[:, 1]-a, triangles[:, 2]-a
        normal = np.cross(b, c)
        norm = np.linalg.norm(normal, axis=1)
        ok = (norm > 1e-8) & (abs(normal[:, 1]) > .9 * norm)
        triangles, a, b, c = triangles[ok], a[ok], b[ok], c[ok]
        self.basis = (a, b, c, b[:, 0]*c[:, 2]-b[:, 2]*c[:, 0])
        lo = np.floor(triangles[:, :, ::2].min(axis=1)/10).astype(int)
        hi = np.floor(triangles[:, :, ::2].max(axis=1)/10).astype(int)
        self.tiles = defaultdict(list)
        for i, ((x0, z0), (x1, z1)) in enumerate(zip(lo, hi)):
            for x in range(x0, x1+1):
                for z in range(z0, z1+1):
                    self.tiles[x, z].append(i)

    def query(self, xy):
        groups = defaultdict(list)
        for i, key in enumerate(np.floor(xy/10).astype(int)):
            groups[tuple(key)].append(i)
        output = np.full(len(xy), np.nan)
        for key, rows in groups.items():
            indices = self.tiles.get(key)
            if not indices:
                continue
            a, b, c, denom = (field[indices] for field in self.basis)
            dx = xy[rows, 0, None] - a[:, 0]
            dz = xy[rows, 1, None] - a[:, 2]
            u = (dx*c[:, 2]-dz*c[:, 0])/denom
            v = (dz*b[:, 0]-dx*b[:, 2])/denom
            inside = (u >= -1e-8) & (v >= -1e-8) & (u+v <= 1+1e-8)
            hits = np.where(inside, a[:, 1]+u*b[:, 1]+v*c[:, 1], -np.inf).max(axis=1)
            output[rows] = np.where(np.isfinite(hits), hits, np.nan)
        return output

