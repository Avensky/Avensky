#!/usr/bin/env python3
"""Prepare open boarding docks from a privately supplied Landing Stage pontoon.

No licensed bytes are contained in this script. Supply the private pontoon LOD0
and the small gltfkit.py helper from the licensed asset preparation workspace.
Python 3 and NumPy are required. Source files are read-only. Deck boards retain
their source UV density: the script repeats individual planks and crops their
ends, rather than stretching an 18 m pontoon to fit a marina.
"""
from __future__ import annotations
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import sys
import numpy as np

ASSEMBLIES = [
    ("lsp-marina-deck", "Open marina deck · 6 × 3 m", 6, 3),
    ("lsp-marina-finger", "Open marina finger · 3.6 × 1.4 m", 3.6, 1.4),
    ("lsp-marina-guest-quay", "Yacht club guest quay · 93 × 3 m", 93, 3),
    ("lsp-marina-member-spine", "Yacht club member dock · 86 × 3 m", 86, 3),
    ("lsp-marina-finger-14-25", "Yacht club finger · 14.25 × 1.4 m", 14.25, 1.4),
    ("lsp-marina-finger-11-4", "Yacht club finger · 11.4 × 1.4 m", 11.4, 1.4),
    ("lsp-marina-regional-spine-48", "Regional yacht club dock · 48 × 2.1 m", 48, 2.1),
    ("lsp-marina-regional-spine-46", "Regional yacht club dock · 46 × 2.1 m", 46, 2.1),
    ("lsp-marina-regional-finger-7", "Regional yacht club finger · 7 × 1.3 m", 7, 1.3),
]


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def dump(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def source_boards(source):
    """Recover disconnected source plank boxes, including both UV channels."""
    mesh = next(m for m in source.doc["meshes"]
                if any(source.doc["materials"][p["material"]]["name"] == "LSP_Deck_Wood"
                       for p in m["primitives"]))
    primitive = next(p for p in mesh["primitives"]
                     if source.doc["materials"][p["material"]]["name"] == "LSP_Deck_Wood")
    attrs = {k: source.accessor(a).astype(float).copy() for k, a in primitive["attributes"].items()}
    # The prepared pontoon stores its local origin in the parent wrapper.
    attrs["POSITION"] += [-10.35, 5.3, 47]
    attrs["POSITION"][:, 1] -= attrs["POSITION"][:, 1].max()
    positions = attrs["POSITION"]
    triangles = source.accessor(primitive["indices"]).reshape(-1, 3).astype(int)
    unique, inverse = np.unique(np.round(positions, 5), axis=0, return_inverse=True)
    parents = list(range(len(unique)))

    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    for tri in triangles:
        a, b, c = [root(int(inverse[i])) for i in tri]
        parents[b] = a
        parents[c] = a
    groups = {}
    for i in range(len(positions)):
        groups.setdefault(root(int(inverse[i])), []).append(i)
    result = []
    for indices in sorted(groups.values(), key=lambda g: positions[g, 0].min()):
        mapping = {old: new for new, old in enumerate(indices)}
        selected = triangles[np.isin(triangles[:, 0], indices)]
        if any(int(i) not in mapping for tri in selected for i in tri):
            raise ValueError("Source plank has connected geometry outside its recovered component")
        board = {k: v[indices].copy() for k, v in attrs.items()}
        board["POSITION"][:, 0] -= board["POSITION"][:, 0].mean()
        result.append((board, np.array([[mapping[int(i)] for i in tri] for tri in selected])))
    if len(result) != 85:
        raise ValueError("Expected the audited 85-plank Landing Stage pontoon")
    return result, primitive["material"]


def fit_board(board, length, width):
    """Move the source box ends and evaluate its affine face UVs at each cut."""
    original, triangles = board
    attrs = {k: v.copy() for k, v in original.items()}
    old = original["POSITION"]
    new = attrs["POSITION"]
    new[:, 0] = np.where(new[:, 0] < 0, -length / 2, length / 2)
    new[:, 2] = np.where(new[:, 2] < 0, -width / 2, width / 2)
    # Every source plank is a box with independent face vertices. Solve only
    # the two axes on each face; this preserves UV density even on end caps.
    normals = np.round(original["NORMAL"], 5)
    for normal in np.unique(normals, axis=0):
        mask = np.all(normals == normal, axis=1)
        axes = [i for i in range(3) if abs(normal[i]) < .5]
        before = np.column_stack([old[mask][:, axes], np.ones(mask.sum())])
        after = np.column_stack([new[mask][:, axes], np.ones(mask.sum())])
        for channel in ("TEXCOORD_0", "TEXCOORD_1"):
            if channel in attrs:
                fit = np.linalg.lstsq(before, original[channel][mask], rcond=None)[0]
                attrs[channel][mask] = after @ fit
    return attrs, triangles


def box_geometry(center, size, uv_scale=1):
    """Closed six-face box; dimensions alter UV span, not texture density."""
    center, half = np.array(center), np.array(size) / 2
    positions, normals, uv, triangles = [], [], [], []
    faces = [(0, 1, 1, 2), (0, -1, 2, 1), (1, 1, 2, 0),
             (1, -1, 0, 2), (2, 1, 0, 1), (2, -1, 1, 0)]
    for axis, sign, u, v in faces:
        normal = [0., 0., 0.]
        normal[axis] = sign
        start = len(positions)
        for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
            p = center.copy().astype(float)
            p[axis] += sign * half[axis]
            p[u] += a * half[u]
            p[v] += b * half[v]
            positions.append(p)
            normals.append(normal)
            uv.append([p[u] * uv_scale, p[v] * uv_scale])
        triangles.extend([[start, start + 1, start + 2], [start, start + 2, start + 3]])
    return {"POSITION": np.array(positions), "NORMAL": np.array(normals),
            "TEXCOORD_0": np.array(uv), "TEXCOORD_1": np.array(uv)}, np.array(triangles)


def combine(parts):
    attrs, triangles, offset = {}, [], 0
    for data, faces in parts:
        for key, value in data.items():
            attrs.setdefault(key, []).append(value)
        triangles.append(faces + offset)
        offset += len(data["POSITION"])
    return {k: np.concatenate(v) for k, v in attrs.items()}, np.concatenate(triangles)


class Exporter:
    def __init__(self, path, out, GLB, BOX_VERTICES, BOX_TRIANGLES):
        self.source, self.out = GLB(path), Path(out)
        self.boards, self.wood = source_boards(self.source)
        self.materials = {m["name"]: i for i, m in enumerate(self.source.doc["materials"])}
        self.corners, self.triangles = BOX_VERTICES, BOX_TRIANGLES

    def write(self, aid, length, width, lod, destination=None):
        source = self.source
        doc = source.empty_scene(aid)
        doc["asset"]["generator"] = "Avensky open marina adapter v1; private Landing Stage Pier source"
        doc["asset"]["extras"] = {"deckY": 0, "draftM": 1.6, "units": "meters",
                                  "planks": "Repeated source components; cropped with original UV density"}
        binary = bytearray(source.binary)

        def accessor(array, kind, integer=False):
            array = np.ascontiguousarray(array, dtype=np.uint32 if integer else np.float32)
            while len(binary) % 4:
                binary.append(0)
            view = len(doc["bufferViews"])
            doc["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": array.nbytes})
            binary.extend(array.tobytes())
            a = {"bufferView": view, "componentType": 5125 if integer else 5126,
                 "count": len(array), "type": kind}
            if kind == "VEC3":
                a.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
            index = len(doc["accessors"])
            doc["accessors"].append(a)
            return index

        def mesh(name, material, geometry):
            data, faces = geometry
            attrs = {k: accessor(v, "VEC2" if v.shape[1] == 2 else "VEC3") for k, v in data.items()}
            primitive = {"attributes": attrs, "indices": accessor(faces.reshape(-1), "SCALAR", True),
                         "material": material, "mode": 4}
            mi = len(doc["meshes"])
            doc["meshes"].append({"name": name, "primitives": [primitive]})
            ni = len(doc["nodes"])
            doc["nodes"].append({"name": name, "mesh": mi})
            doc["scenes"][0]["nodes"].append(ni)

        # Planks remain 200.6 mm wide with a 10 mm gap at LOD0/1. Boards
        # across the 1.3/1.4 m fingers are cut from the original 4.9 m lengths.
        plank_width = .20058823529411765
        pitch = plank_width + .01
        count = math.ceil((length - .1 + .01) / pitch)
        planks = []
        if lod < 2:
            for i in range(count):
                left = -length / 2 + .05 + i * pitch
                span = min(plank_width, length / 2 - .05 - left)
                if span <= .00001:
                    continue
                data, faces = fit_board(self.boards[i % len(self.boards)], span, width - .1)
                data["POSITION"][:, 0] += left + span / 2
                if lod == 1:
                    # At medium range keep the visible top and vertical sides.
                    keep = data["NORMAL"][faces[:, 0], 1] > -.5
                    faces = faces[keep]
                planks.append((data, faces))
        else:
            # Far geometry retains the grain scale and full walkable silhouette.
            planks = [box_geometry([0, -.03, 0], [length - .1, .06, width - .1], 1.0)]
        mesh("Marina_Floor_Deck", self.wood, combine(planks))
        perimeter = []
        for side in (-1, 1):
            perimeter.append(box_geometry([0, -.06, side * (width / 2 - .025)], [length, .12, .05]))
            perimeter.append(box_geometry([side * (length / 2 - .025), -.06, 0], [.05, .12, width - .1]))
        mesh("Marina_Floor_EdgeTimber", self.materials["LSP_Timber"], combine(perimeter))
        mesh("Marina_Walls_PontoonSteel", self.materials["LSP_Pontoon_Steel"],
             box_geometry([0, -.37, 0], [length - .12, .62, width - .12]))
        mesh("Marina_Walls_PontoonAntifoul", self.materials["LSP_Pontoon_Antifoul"],
             box_geometry([0, -1.14, 0], [length - .12, .92, width - .12]))
        fenders = []
        for side in (-1, 1):
            fenders.append(box_geometry([0, -.28, side * (width / 2 - .045)], [length, .2, .09]))
            fenders.append(box_geometry([side * (length / 2 - .045), -.28, 0], [.09, .2, width - .18]))
        mesh("Marina_Walls_Fender", self.materials["LSP_Rubber"], combine(fenders))
        source_binary = source.binary
        try:
            source.binary = bytes(binary)
            path = destination or self.out / "models/world/landing-stage-pier" / f"{aid}-lod{lod}.glb"
            compact = source.write(doc, path)
        finally:
            source.binary = source_binary
        triangles = sum(compact["accessors"][p["indices"]]["count"] // 3
                        for m in compact["meshes"] for p in m["primitives"])
        return path, triangles

    def collider(self, role, boxes):
        vertices, triangles = [], []
        for center, size in boxes:
            start = len(vertices)
            vertices.extend(np.round(self.corners * np.array(size) / 2 + center, 7).tolist())
            triangles.extend([[i + start for i in tri] for tri in self.triangles])
        return {"role": role, "vertices": vertices, "indices": triangles}

    def dock_colliders(self, length, width):
        return [self.collider("floor", [([0, -.03, 0], [length, .06, width])]),
                self.collider("walls", [([0, -.09, 0], [length, .06, width]),
                    ([0, -.83, 0], [length - .12, 1.54, width - .12]),
                    ([0, -.28, 0], [length, .2, width])])]

    def asset(self, aid, label, length, width):
        lods, files = [], []
        for lod in (0, 1, 2):
            path, triangles = self.write(aid, length, width, lod)
            url = "/models/world/landing-stage-pier/" + path.name
            sha = digest(path)
            lods.append({"lod": lod, "url": url, "sha256": sha})
            files.append({"asset": aid, "lod": lod, "url": url, "sha256": sha,
                          "bytes": path.stat().st_size, "triangles": triangles,
                          "file": str(path.resolve())})
        colliders = self.dock_colliders(length, width)
        asset = {"id": aid, "label": label, "solid": True, "category": "prefabs",
                 "collection": "Landing Stage Pier", "source": "Licensed user-provided Landing Stage Pier",
                 "description": "Open boarding deck with source timber planks, closed pontoon hull and flush rubber fenders. Static; deck Y=0. No rail across the boarding edge.",
                 "lods": lods, "source_scale": 1, "origin": [0, 0, 0],
                 "size": [length, 1.6, width], "bounds": {"min": [-length/2, -1.6, -width/2],
                                                           "max": [length/2, 0, width/2]},
                 "colliders": colliders}
        return asset, files

    def bank(self, length, assets):
        """Pack the regional atlas bank without filling water between fingers.

        Only placement count changes: child meshes and every collider retain
        their authored metres. The large generator still uses editable pieces.
        """
        from gltfkit import GLB, quaternion_y
        aid = f"lsp-marina-regional-bank-{length}"
        spine = next(a for a in assets if a["id"] == f"lsp-marina-regional-spine-{length}")
        finger = next(a for a in assets if a["id"] == "lsp-marina-regional-finger-7")
        center_z = 1 + length / 2
        instances = [(spine, [0, 0, 0], 90, "Spine")]
        instances += [(finger, [side * 4.4, 0, v - center_z], 0, f"Finger_{i}_{'L' if side < 0 else 'R'}")
                      for i, v in enumerate([7.5, 16.5, 25.5, 34.5, 43.5]) for side in (-1, 1)]
        lods, files = [], []
        for lod in (0, 1, 2):
            spine_path = self.out / spine["lods"][lod]["url"].lstrip("/")
            # The original atlas overlaps its 7 m fingers with the spine by
            # 150 mm. Cut the hidden inner art and collision at the joint so
            # neither visual nor physical coplanar top faces overlap.
            finger_path = self.out / "intermediate" / f"regional-bank-inner-cut-lod{lod}.glb"
            self.write("regional-bank-inner-cut", 6.85, 1.3, lod, finger_path)
            library, finger_glb = GLB(spine_path), GLB(finger_path)
            mesh_offset = len(library.doc["meshes"])
            library.add_lod_geometry(finger_path)
            doc = library.empty_scene(aid)
            doc["asset"]["generator"] = "Avensky regional marina bank adapter v1; exact private dock instances"
            doc["asset"]["extras"] = {"deckY": 0, "draftM": 1.6, "units": "meters",
                                      "openWaterBetweenFingers": True}
            for asset, position, yaw, label in instances:
                source_nodes = library.doc["nodes"] if asset is spine else finger_glb.doc["nodes"]
                children = []
                for original in source_nodes:
                    if "mesh" not in original:
                        continue
                    node = copy.deepcopy(original)
                    node["name"] += "_" + label
                    node["mesh"] += 0 if asset is spine else mesh_offset
                    children.append(len(doc["nodes"]))
                    doc["nodes"].append(node)
                wrapper = len(doc["nodes"])
                visual_position = list(position)
                if asset is finger:
                    visual_position[0] += .075 if position[0] > 0 else -.075
                doc["nodes"].append({"name": "Regional_" + label, "children": children,
                                     "translation": visual_position, "rotation": quaternion_y(yaw)})
                doc["scenes"][0]["nodes"].append(wrapper)
            path = self.out / "models/world/landing-stage-pier" / f"{aid}-lod{lod}.glb"
            compact = library.write(doc, path)
            count = sum(compact["accessors"][p["indices"]]["count"] // 3
                        for n in compact["nodes"] if "mesh" in n
                        for p in compact["meshes"][n["mesh"]]["primitives"])
            url, sha = "/models/world/landing-stage-pier/" + path.name, digest(path)
            lods.append({"lod": lod, "url": url, "sha256": sha})
            files.append({"asset": aid, "lod": lod, "url": url, "sha256": sha,
                          "bytes": path.stat().st_size, "triangles": count, "file": str(path.resolve())})
        grouped = {}
        for asset, position, yaw, _ in instances:
            position = list(position)
            colliders = asset["colliders"]
            if asset is finger:
                position[0] += .075 if position[0] > 0 else -.075
                colliders = self.dock_colliders(6.85, 1.3)
            angle = math.radians(yaw)
            rotation = np.array([[math.cos(angle), 0, math.sin(angle)], [0, 1, 0],
                                 [-math.sin(angle), 0, math.cos(angle)]])
            for c in colliders:
                group = grouped.setdefault(c["role"], {"role": c["role"], "vertices": [], "indices": []})
                offset = len(group["vertices"])
                group["vertices"].extend(np.round(np.array(c["vertices"]) @ rotation.T + position, 7).tolist())
                group["indices"].extend([[v + offset for v in tri] for tri in c["indices"]])
        asset = {"id": aid, "label": f"Regional yacht club bank · {length} m · ten fingers", "solid": True,
                 "category": "prefabs", "collection": "Landing Stage Pier",
                 "source": "Licensed user-provided Landing Stage Pier",
                 "description": "Compact regional bank of eleven exact dock sections. Open water between fingers remains free of collision. Deck Y=0; local +Z runs along the spine.",
                 "lods": lods, "source_scale": 1, "origin": [0, 0, 0], "size": [15.8, 1.6, length],
                 "bounds": {"min": [-7.9, -1.6, -length/2], "max": [7.9, 0, length/2]},
                 "colliders": list(grouped.values())}
        return asset, files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-pontoon", required=True)
    parser.add_argument("--kit-core", default=str(Path(__file__).parent), help="Directory containing gltfkit.py (defaults to this script's directory)")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    sys.path.insert(0, args.kit_core)
    from gltfkit import GLB, BOX_VERTICES, BOX_TRIANGLES
    exporter = Exporter(args.source_pontoon, args.output, GLB, BOX_VERTICES, BOX_TRIANGLES)
    assets, files = [], []
    for spec in ASSEMBLIES:
        asset, exported = exporter.asset(*spec)
        assets.append(asset)
        files.extend(exported)
        print(asset["id"], [f["triangles"] for f in exported], flush=True)
    for length in (48, 46):
        asset, exported = exporter.bank(length, assets)
        assets.append(asset)
        files.extend(exported)
        print(asset["id"], [f["triangles"] for f in exported], flush=True)
    out = Path(args.output)
    dump(out / "catalog/landing-stage-marina.json", {"format": "avenlab-placement-catalog", "version": 1, "assets": assets})
    dump(out / "marina-export-manifest.json", {"format": "avenlab-marina-export", "version": 1,
         "source_sha256": digest(args.source_pontoon), "deck_y": 0, "hull_bottom_y": -1.6,
         "files": files, "sockets": [{"asset": a["id"], "ends": [[-a["size"][0]/2, 0, 0], [a["size"][0]/2, 0, 0]],
             "width_m": a["size"][2]} for a in assets if "-bank-" not in a["id"]]})


if __name__ == "__main__":
    main()
