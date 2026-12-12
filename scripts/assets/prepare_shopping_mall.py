#!/usr/bin/env python3
"""Prepare private, measured collision for the owned Shopping_Mall.glb.

Only this recipe and synthetic tests belong in source control. Outputs contain
derived commercial geometry and must be written outside the repository. Requires
NumPy and SciPy; the original GLB is never modified. No Blender source is required.

The glTF world coordinate system is retained: metres, Y up, lower mall floor at
Y=0. Structural surfaces retain their authored topology, including doorways and
the upper atrium opening. Small merchandise, plants and light fittings are visual
only. Independently named furniture uses a local box; never a building box.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import re
import struct
from typing import Any

import numpy as np

VERSION = 1
ORIGIN = [0.0, 0.0, 0.0]
ROLE_COLOURS = {"floor": [0.10, 0.70, 0.38, 1], "walls": [0.15, 0.40, 0.95, 1], "roof": [0.70, 0.30, 0.80, 1]}
ENTRY_LEAF = re.compile(r"^Entrance_(?:North|South)_(?:Inner|Outer)_Door_[EW]_Leaf_[LR]$")
STEP = re.compile(r"^(Escalator_(?:North|South)_(?:Up|Down))_Step_\d+$")
FURNITURE = re.compile(r"(?:^|_)(?:Bench|BeanBag|Chair|ClubChair|Sofa|Bed|Table|Stool|Pouf|FloorMirror|DumbbellRack|Display|Podium|Counter|Checkout|Cabinet|Rack|Planter|Tray_Return|Bar_Stool)(?:_|\d|$)", re.I)
DETAIL_MATERIAL = re.compile(r"(?:^SM_(?:LED|Downlight|Spot_Lens|Bulb|Exit_Sign|Sign_|Print_|Letters_|Leaf_|Bark|Mulch|Pebble|Lawn|Grass)|_Foam$|_Water$)", re.I)


def classify(name: str) -> tuple[str, str]:
    """Return (role, method); only explicitly selected structure collides."""
    if ENTRY_LEAF.fullmatch(name):
        return "details", "open-entry-door"
    if STEP.fullmatch(name):
        return "floor", "ramp-source"
    if name.startswith(("Bed_Grass_", "Bed_Lavender_", "Bed_Shrub_", "Tree_", "Ficus_", "Island_Planting_")):
        return "details", "visual-only"
    if any(s in name for s in ("_Print", "_Letters", "_Sign", "_Ropes", "_Counterweight")):
        return "details", "visual-only"
    if "_Leaf" in name or name.endswith("_Revolving_Wings"):
        return "walls", "closed-door"
    if name in {"Floor_Ground", "Floor_Upper", "Plaza_North", "Plaza_South", "Parking_East", "Site_Path_West"}:
        return "floor", "authored-triangles"
    if name == "Floor_Inlays":
        return "details", "visual-only"  # Ground/upper slabs already support them.
    if name in {"Ceilings", "Roof_Slab", "Vault_Glass", "Vault_Arches", "Vault_Cornices", "Vault_Long_Ribs", "Gallery_Soffits"}:
        return "roof", "authored-triangles"
    if name in {"Party_Walls", "Rear_Walls", "Columns", "Shopfronts", "Gallery_Balustrades", "Gallery_Edges", "Facade_Walls", "Facade_Windows", "Facade_Ornament", "Entrance_North", "Entrance_South", "Fire_Stairs", "Service_Corridors", "Toilets", "Court_Fountain", "Food_Court_Seating", "Roof_Plant_Screens"}:
        return "walls", "authored-triangles"
    if name.startswith(("Shop_", "Food_", "Empty_", "Kiosk_")):
        return "walls", "authored-triangles"
    if name.startswith("Escalator_"):
        return "walls", "authored-triangles"
    if re.fullmatch(r"Glass_Lift_[12](?:_Car)?", name):
        return "walls", "authored-triangles"
    if name.startswith("Exit_") and name.endswith("_Frame"):
        return "walls", "authored-triangles"
    if name.startswith(("Bench_", "Bollard_", "Litter_Bin_", "Recycling_", "EV_Charger_", "Wheel_Stop_", "Bike_Stand_", "Directory_", "Digital_", "Wayfinding_", "Info_", "ATM_", "Parking_Pylon", "Plaza_Pylon")) or FURNITURE.search(name):
        return "walls", "fixture-box"
    return "details", "visual-only"


def node_matrix(node: dict[str, Any]) -> np.ndarray:
    if "matrix" in node:
        result = np.asarray(node["matrix"], dtype=np.float64).reshape(4, 4, order="F")
    else:
        x, y, z, w = node.get("rotation", [0, 0, 0, 1])
        norm = math.sqrt(x*x + y*y + z*z + w*w)
        if norm < 1e-12:
            raise ValueError("A node has an invalid zero quaternion")
        x, y, z, w = x/norm, y/norm, z/norm, w/norm
        result = np.eye(4, dtype=np.float64)
        result[:3, :3] = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                          [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                          [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
        result[:3, :3] *= np.asarray(node.get("scale", [1, 1, 1]))[None, :]
        result[:3, 3] = node.get("translation", [0, 0, 0])
    if not np.isfinite(result).all() or abs(np.linalg.det(result[:3, :3])) < 1e-12:
        raise ValueError("A node has a non-finite or singular transform")
    return result


def transform(vertices: np.ndarray, matrix: np.ndarray) -> np.ndarray:
    return vertices @ matrix[:3, :3].T + matrix[:3, 3]


class Glb:
    def __init__(self, path: Path):
        self.path = path
        self.raw = path.read_bytes()
        if len(self.raw) < 28:
            raise ValueError("Truncated GLB")
        magic, version, length = struct.unpack_from("<4sII", self.raw)
        if magic != b"glTF" or version != 2 or length != len(self.raw):
            raise ValueError("Invalid GLB 2 header or declared length")
        self.doc = None
        self.binary = None
        offset = 12
        while offset < length:
            count, kind = struct.unpack_from("<II", self.raw, offset)
            offset += 8
            if count % 4 or offset + count > length:
                raise ValueError("Invalid GLB chunk range")
            if kind == 0x4e4f534a:
                self.doc = json.loads(self.raw[offset:offset+count])
            elif kind == 0x004e4942:
                self.binary = memoryview(self.raw)[offset:offset+count]
            offset += count
        if self.doc is None or self.binary is None:
            raise ValueError("GLB requires embedded JSON and binary chunks")
        if any(b.get("uri") for b in self.doc.get("buffers", [])):
            raise ValueError("External buffers are not supported by this private recipe")
        self.sha256 = hashlib.sha256(self.raw).hexdigest()
        self._accessors: dict[int, np.ndarray] = {}
        self._meshes: dict[tuple[int, bool], tuple[np.ndarray, np.ndarray]] = {}
        self.world: dict[int, np.ndarray] = {}
        self.parents: dict[int, int | None] = {}
        scene = self.doc["scenes"][self.doc.get("scene", 0)]
        def visit(i: int, matrix: np.ndarray, parent: int | None) -> None:
            if i in self.world:
                raise ValueError("A scene node has multiple parents or a cycle")
            node = self.doc["nodes"][i]
            self.world[i] = matrix @ node_matrix(node)
            self.parents[i] = parent
            for child in node.get("children", []):
                visit(child, self.world[i], i)
        for i in scene.get("nodes", []):
            visit(i, np.eye(4), None)

    def accessor(self, i: int) -> np.ndarray:
        if i in self._accessors:
            return self._accessors[i]
        a = self.doc["accessors"][i]
        if "sparse" in a or "bufferView" not in a:
            raise ValueError("Sparse or bufferless accessors need an explicit decoder")
        v = self.doc["bufferViews"][a["bufferView"]]
        if v.get("buffer", 0) != 0:
            raise ValueError("Accessor is not in the embedded buffer")
        dtype = np.dtype({5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]])
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        stride = v.get("byteStride", width*dtype.itemsize)
        local = a.get("byteOffset", 0)
        end = local + (a["count"]-1)*stride + width*dtype.itemsize if a["count"] else local
        start = v.get("byteOffset", 0) + local
        if end > v["byteLength"] or v.get("byteOffset", 0)+end > len(self.binary):
            raise ValueError("Accessor escapes its buffer view")
        result = np.ndarray((a["count"], width), dtype=dtype, buffer=self.binary, offset=start, strides=(stride, dtype.itemsize))
        if a.get("normalized") and dtype.kind in "iu":
            result = result.astype(np.float64) / np.iinfo(dtype).max
            if dtype.kind == "i":
                result = np.maximum(result, -1)
        self._accessors[i] = result
        return result

    def mesh(self, mesh_id: int, filter_details: bool = False) -> tuple[np.ndarray, np.ndarray]:
        key = mesh_id, filter_details
        if key in self._meshes:
            return self._meshes[key]
        points, triangles, base = [], [], 0
        for p in self.doc["meshes"][mesh_id]["primitives"]:
            material = self.doc.get("materials", [])[p["material"]].get("name", "") if "material" in p else ""
            if filter_details and DETAIL_MATERIAL.search(material):
                continue
            if p.get("mode", 4) != 4 or p.get("extensions", {}).get("KHR_draco_mesh_compression"):
                raise ValueError("Collision recipe expects decoded triangle primitives")
            xyz = self.accessor(p["attributes"]["POSITION"]).astype(np.float64)
            indices = self.accessor(p["indices"]).reshape(-1).astype(np.int64) if "indices" in p else np.arange(len(xyz))
            if len(indices) % 3 or len(indices) and (indices.min() < 0 or indices.max() >= len(xyz)):
                raise ValueError("Invalid triangle indices")
            points.append(xyz)
            triangles.append(indices.reshape(-1, 3)+base)
            base += len(xyz)
        result = (np.concatenate(points), np.concatenate(triangles)) if points else (np.empty((0, 3)), np.empty((0, 3), dtype=np.int64))
        self._meshes[key] = result
        return result

    def geometry(self, node_id: int, filter_details: bool = False) -> tuple[np.ndarray, np.ndarray]:
        v, t = self.mesh(self.doc["nodes"][node_id]["mesh"], filter_details)
        t = t.copy()
        if np.linalg.det(self.world[node_id][:3, :3]) < 0:
            t[:, [1, 2]] = t[:, [2, 1]]
        return transform(v, self.world[node_id]), t


def clean_mesh(vertices: np.ndarray, triangles: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Weld at one micrometre; remove degenerates without closing holes."""
    if not len(triangles):
        return np.empty((0, 3)), np.empty((0, 3), dtype=np.int64)
    if not np.isfinite(vertices).all():
        raise ValueError("Non-finite geometry")
    unique, inverse = np.unique(np.round(vertices, 6), axis=0, return_inverse=True)
    faces = inverse[triangles]
    cross = np.cross(unique[faces[:, 1]]-unique[faces[:, 0]], unique[faces[:, 2]]-unique[faces[:, 0]])
    faces = faces[np.einsum("ij,ij->i", cross, cross) > 1e-16]
    if not len(faces):
        return np.empty((0, 3)), np.empty((0, 3), dtype=np.int64)
    # Winding-independent duplicate faces do not contribute additional support.
    _, first = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    faces = faces[np.sort(first)]
    used, remap = np.unique(faces, return_inverse=True)
    return unique[used], remap.reshape(-1, 3)


def simplify_convex_components(vertices: np.ndarray, triangles: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Retriangulate only closed components proven to equal their convex hull.

    Comparing BOTH enclosed volume and surface area prevents a concave component,
    courtyard ring or door opening from being filled. Open/nonmanifold surfaces
    are retained verbatim. This removes redundant planar subdivisions, never
    substitutes a hull just because a component is structural or large.
    """
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from scipy.spatial import ConvexHull, QhullError
    if len(triangles) < 20:
        return vertices, triangles
    edges = np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])
    graph = coo_matrix((np.ones(len(edges), dtype=np.int8), (edges[:, 0], edges[:, 1])), shape=(len(vertices), len(vertices)))
    _, labels = connected_components(graph, directed=False)
    face_labels = labels[triangles[:, 0]]
    order = np.argsort(face_labels, kind="stable")
    divisions = np.flatnonzero(np.diff(face_labels[order]))+1
    result = []
    for ids in np.split(order, divisions):
        faces = triangles[ids]
        if len(faces) < 20:
            result.append(faces)
            continue
        component_edges = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1)
        if not np.all(np.unique(component_edges, axis=0, return_counts=True)[1] == 2):
            result.append(faces)
            continue
        used = np.unique(faces)
        points = vertices[used]
        try:
            hull = ConvexHull(points)
        except QhullError:
            result.append(faces)
            continue
        if len(hull.simplices) >= len(faces):
            result.append(faces)
            continue
        a, b, c = (vertices[faces[:, k]]-points.mean(axis=0) for k in range(3))
        area = np.linalg.norm(np.cross(b-a, c-a), axis=1).sum()/2
        volume = abs(np.einsum("ij,ij->i", a, np.cross(b, c)).sum()/6)
        if abs(area-hull.area) > max(1e-9, hull.area*1e-6) or abs(volume-hull.volume) > max(1e-10, hull.volume*1e-6):
            result.append(faces)
            continue
        new_faces = used[hull.simplices].copy()
        normals = np.cross(vertices[new_faces[:, 1]]-vertices[new_faces[:, 0]], vertices[new_faces[:, 2]]-vertices[new_faces[:, 0]])
        reverse = np.einsum("ij,ij->i", normals, hull.equations[:, :3]) < 0
        new_faces[reverse] = new_faces[reverse][:, [0, 2, 1]]
        result.append(new_faces)
    return clean_mesh(vertices, np.concatenate(result))


def box_mesh(low: np.ndarray, high: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    v = np.array([[x, y, z] for x in (low[0], high[0]) for y in (low[1], high[1]) for z in (low[2], high[2])])
    t = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
    return v, t


def bounds(vertices: np.ndarray) -> dict[str, list[float]]:
    return {"min": np.round(vertices.min(axis=0), 6).tolist(), "max": np.round(vertices.max(axis=0), 6).tolist()}


def ramp_from_steps(steps: list[tuple[np.ndarray, np.ndarray]]) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Join measured tread tops into a continuous walk surface, preserving landings."""
    boxes = [(v.min(axis=0), v.max(axis=0)) for v, _ in steps]
    centres = np.array([(lo+hi)/2 for lo, hi in boxes])
    axis = 0 if np.ptp(centres[:, 0]) > np.ptp(centres[:, 2]) else 2
    cross_axis = 2 if axis == 0 else 0
    lo_cross = max(lo[cross_axis] for lo, _ in boxes)
    hi_cross = min(hi[cross_axis] for _, hi in boxes)
    if hi_cross-lo_cross < 0.45:
        raise ValueError("Escalator treads do not share a safe walk strip")
    ordered = sorted(boxes, key=lambda b: (b[0][axis]+b[1][axis])/2)
    samples = [(ordered[0][0][axis], ordered[0][1][1])]
    samples.extend(((lo[axis]+hi[axis])/2, hi[1]) for lo, hi in ordered)
    samples.append((ordered[-1][1][axis], ordered[-1][1][1]))
    # Piecewise linear samples retain flat landing treads and the measured rise.
    v = []
    for run, height in samples:
        for side in (lo_cross, hi_cross):
            point = [0., float(height), 0.]
            point[axis], point[cross_axis] = float(run), float(side)
            v.append(point)
    triangles = []
    for i in range(len(samples)-1):
        triangles += [[2*i, 2*i+1, 2*i+3], [2*i, 2*i+3, 2*i+2]]
    v, t = np.asarray(v), np.asarray(triangles)
    normals = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])
    t[normals[:, 1] < 0] = t[normals[:, 1] < 0][:, [0, 2, 1]]
    max_gap = max(ordered[i+1][0][axis]-ordered[i][1][axis] for i in range(len(ordered)-1))
    if max_gap > 0.15:
        raise ValueError("Escalator tread sequence has an unexpected gap")
    return v, t, {"treads": len(steps), "width": round(float(hi_cross-lo_cross), 6), "runAxis": "x" if axis == 0 else "z", "sourceBounds": bounds(np.concatenate([v for v, _ in steps])), "maximumTreadGap": round(float(max_gap), 6)}


def write_glb(path: Path, pieces: list[dict[str, Any]]) -> None:
    binary = bytearray()
    views, accessors, meshes, nodes = [], [], [], []
    roles = list(ROLE_COLOURS)
    def add(array: np.ndarray, target: int, kind: str, component: int) -> int:
        while len(binary) % 4:
            binary.append(0)
        start = len(binary)
        binary.extend(array.tobytes())
        views.append({"buffer": 0, "byteOffset": start, "byteLength": len(binary)-start, "target": target})
        a = {"bufferView": len(views)-1, "componentType": component, "count": len(array), "type": kind}
        if kind == "VEC3":
            a.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
        accessors.append(a)
        return len(accessors)-1
    for p in pieces:
        if not len(p["indices"]):
            continue
        position = add(np.asarray(p["vertices"], dtype="<f4"), 34962, "VEC3", 5126)
        indices = add(np.asarray(p["indices"], dtype="<u4").reshape(-1), 34963, "SCALAR", 5125)
        meshes.append({"name": p["name"], "primitives": [{"attributes": {"POSITION": position}, "indices": indices, "material": roles.index(p["role"])}]})
        nodes.append({"name": p["name"], "mesh": len(meshes)-1, "extras": {"collisionRole": p["role"], "sourceNode": p.get("sourceNode")}})
    d = {"asset": {"version": "2.0", "generator": "Avensky private mall collider recipe v1"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(binary)}], "materials": [{"name": r, "doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": c, "metallicFactor": 0, "roughnessFactor": 1}} for r, c in ROLE_COLOURS.items()]}
    js = json.dumps(d, separators=(",", ":")).encode()
    js += b" "*((-len(js)) % 4)
    binary.extend(b"\0"*((-len(binary)) % 4))
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(binary))+struct.pack("<II", len(js), 0x4e4f534a)+js+struct.pack("<II", len(binary), 0x004e4942)+binary)


def prepare(source: Path, output: Path, asset_id: str = "shopping-mall-galleria") -> dict[str, Any]:
    repo = Path(__file__).resolve().parents[2]
    if output.resolve().is_relative_to(repo):
        raise ValueError("Commercial derivative outputs must remain outside the public repository")
    glb = Glb(source)
    output.mkdir(parents=True, exist_ok=True)
    pieces, records, doors = [], [], []
    stair_sources = defaultdict(list)
    raw_bounds = []
    for i in sorted(glb.world):
        node = glb.doc["nodes"][i]
        if "mesh" not in node:
            continue
        name = node.get("name", f"node-{i}")
        role, method = classify(name)
        all_v, all_t = glb.geometry(i)
        raw_bounds.append(np.array([all_v.min(axis=0), all_v.max(axis=0)]))
        record: dict[str, Any] = {"node": i, "name": name, "role": role, "method": method, "sourceMesh": node["mesh"], "bounds": bounds(all_v), "sourceTriangles": len(all_t)}
        records.append(record)
        if "_Leaf" in name or name.endswith("_Revolving_Wings"):
            doors.append({"node": i, "name": name, "defaultState": "open" if method == "open-entry-door" else "closed", "bounds": bounds(all_v), "worldMatrix": glb.world[i].T.reshape(-1).tolist(), "parentNode": glb.parents[i]})
        if method in ("visual-only", "open-entry-door"):
            continue
        if method == "ramp-source":
            stair_sources[STEP.fullmatch(name).group(1)].append((all_v, all_t))
            continue
        if method == "fixture-box":
            local_v, _ = glb.mesh(node["mesh"], True)
            if not len(local_v):
                record["method"] = "visual-only"
                continue
            low, high = local_v.min(axis=0), local_v.max(axis=0)
            if np.any(high-low < 0.015):
                record["method"] = "visual-only"
                continue
            v, t = box_mesh(low, high)
            v = transform(v, glb.world[i])
            if np.linalg.det(glb.world[i][:3, :3]) < 0:
                t[:, [1, 2]] = t[:, [2, 1]]
        else:
            v, t = glb.geometry(i, True)
        v, t = clean_mesh(v, t)
        before_simplification = len(t)
        if method == "authored-triangles":
            v, t = simplify_convex_components(v, t)
        if not len(t):
            continue
        record["collisionPiece"] = len(pieces)
        record["collisionTriangles"] = len(t)
        record["trianglesBeforeExactSimplification"] = before_simplification
        pieces.append({"name": name, "sourceNode": i, "role": role, "method": method, "vertices": v, "indices": t})
    for name, steps in sorted(stair_sources.items()):
        v, t, info = ramp_from_steps(steps)
        v, t = clean_mesh(v, t)
        pieces.append({"name": name+"_Walk_Ramp", "sourceNode": None, "role": "floor", "method": "measured-tread-ramp", "vertices": v, "indices": t})
        info.update(name=name, collisionPiece=len(pieces)-1)
        records.append(info)
    # Main door leaf labels face opposite directions at the two entrances.
    # Determine outward slide from measured paired centres, not the L/R suffix.
    for door in doors:
        if door["defaultState"] != "open":
            continue
        peer = next(d for d in doors if d["name"][:-1] == door["name"][:-1] and d["name"] != door["name"])
        lo, hi = np.array(door["bounds"]["min"]), np.array(door["bounds"]["max"])
        centre = (lo+hi)/2
        peer_centre = (np.array(peer["bounds"]["min"])+np.array(peer["bounds"]["max"]))/2
        delta = np.zeros(3)
        delta[0] = math.copysign(hi[0]-lo[0]+0.04, centre[0]-peer_centre[0])
        parent = door["parentNode"]
        local_delta = np.linalg.solve(glb.world[parent][:3, :3], delta) if parent is not None else delta
        door.update(openWorldDelta=np.round(delta, 6).tolist(), openLocalDelta=np.round(local_delta, 6).tolist())
    merged = []
    for role in ROLE_COLOURS:
        selected = [p for p in pieces if p["role"] == role]
        vertex_list, face_list, base = [], [], 0
        for p in selected:
            vertex_list.append(p["vertices"])
            face_list.append(p["indices"]+base)
            base += len(p["vertices"])
        if vertex_list:
            v, t = clean_mesh(np.concatenate(vertex_list), np.concatenate(face_list))
            merged.append({"role": role, "vertices": v.tolist(), "indices": t.tolist()})
    world_bounds = {"min": np.min([b[0] for b in raw_bounds], axis=0).tolist(), "max": np.max([b[1] for b in raw_bounds], axis=0).tolist()}
    size = (np.array(world_bounds["max"])-np.array(world_bounds["min"])).tolist()
    asset = {"id": asset_id, "label": "Two-level shopping galleria", "source_scale": 1, "origin": ORIGIN, "size": size, "bounds": world_bounds, "lods": [{"lod": 0, "sha256": glb.sha256}], "colliders": merged}
    catalog = {"format": "avensky-shopping-mall-collision", "version": VERSION, "assets": [asset]}
    (output/"mall-placement-colliders.json").write_text(json.dumps(catalog, separators=(",", ":"))+"\n")
    serial_pieces = [{**p, "vertices": p["vertices"].tolist(), "indices": p["indices"].tolist()} for p in pieces]
    (output/"mall-collision-pieces.json").write_text(json.dumps({"sourceSha256": glb.sha256, "origin": ORIGIN, "pieces": serial_pieces}, separators=(",", ":"))+"\n")
    write_glb(output/"shopping-mall-collision.glb", pieces)
    summary = {"format": "avensky-shopping-mall-preparation", "version": VERSION, "sourceSha256": glb.sha256, "sourceBytes": len(glb.raw), "origin": ORIGIN, "sourceScale": 1, "sourceBounds": world_bounds, "size": size, "nodeCount": len(glb.world), "collisionPieces": len(pieces), "collisionTriangles": sum(len(p["indices"]) for p in pieces), "mergedCollisionTriangles": sum(len(p["indices"]) for p in merged), "methodCounts": dict(Counter(r.get("method", "measured-tread-ramp") for r in records)), "doors": doors, "nodes": records, "limitations": ["Only main sliding entrance leaves are opened. Other door leaves and lift landing doors retain closed collision.", "Escalator walking ramps are static; no motor, lift movement or NPC behavior is implied.", "Small merchandise, foliage, printed signs and light emitters are visual-only.", "Fixture boxes enclose individually named furniture; structure retains authored triangle topology.", "This is prepared geometry; live-server, player-walking and physical-device checks are separate."]}
    (output/"mall-collision-manifest.json").write_text(json.dumps(summary, indent=2)+"\n")
    return {k: v for k, v in summary.items() if k not in ("nodes", "doors")}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--asset-id", default="shopping-mall-galleria")
    args = parser.parse_args()
    print(json.dumps(prepare(args.source, args.output, args.asset_id), indent=2))


if __name__ == "__main__":
    main()
