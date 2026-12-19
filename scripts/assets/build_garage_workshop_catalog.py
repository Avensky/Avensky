#!/usr/bin/env python3
"""Build the shared workshop placement catalog from source-safe metadata.

The collision shape is an authored bounding cuboid. It deliberately does not
claim measured surface geometry or clearance under benches, shelves or stands.
No model bytes are opened, repaired or exported by this generator.
"""
import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ITEMS = ROOT / "packages/world-catalog/garage-workshop-items.json"
RELEASE = ROOT / "frontend/scripts/staging-garage-workshop-models.json"
OUTPUT = ROOT / "avenlab-server/src/assets/models/garage-workshop.json"


def cuboid(size):
    width, height, depth = size
    vertices = [[x * width / 2, y * height, z * depth / 2]
                for x, y, z in [(-1, 0, -1), (1, 0, -1), (1, 1, -1), (-1, 1, -1),
                                (-1, 0, 1), (1, 0, 1), (1, 1, 1), (-1, 1, 1)]]
    return {"role": "walls", "vertices": vertices,
            "indices": [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
                        [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5],
                        [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2]]}


def build():
    items = json.loads(ITEMS.read_text())["items"]
    release = json.loads(RELEASE.read_text())
    assert len(items) == 19 and len({item["code"] for item in items}) == 19
    assets = []
    for item in items:
        size = item["size"]
        assert len(size) == 3 and all(0.02 <= value <= 512 for value in size)
        url = "/models/world/garage-workshop/" + item["bundle"] + ".glb"
        entry = release[url]
        digest = entry["sha256"]
        assert len(digest) == 64 and all(char in "0123456789abcdef" for char in digest)
        width, height, depth = size
        assets.append({
            "id": "garage-workshop-" + str(item["code"]),
            "label": item["label"], "category": "props", "collection": "Garage Workshop",
            "description": "Individual workshop prop with a conservative solid bounding-box collider; openings are not represented.",
            "shop_code": item["code"], "shop_category": item["category"],
            "source": url, "source_node": item["node"],
            "normalization": "named-node-bounds", "source_scale": 1,
            "origin": [0, 0, 0], "size": size,
            "bounds": {"min": [-width / 2, 0, -depth / 2], "max": [width / 2, height, depth / 2]},
            "lods": [{"lod": 0, "url": url, "sha256": digest}],
            "source_bytes": entry["size"], "collision_kind": "authored-proxy",
            "colliders": [cuboid(size)],
        })
    return {"format": "avenlab-placement-catalog", "version": 1,
            "collision_note": "Authored outer-bound cuboids; source openings and dynamic interactions remain unverified.",
            "assets": assets}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    serialized = json.dumps(build(), indent=2) + "\n"
    if args.check:
        if OUTPUT.read_text() != serialized:
            raise SystemExit("Workshop metadata or release changed. Rebuild the workshop catalog.")
        print("19 workshop placements and their authored collider revisions match the shared metadata and release.")
    else:
        OUTPUT.write_text(serialized)
        print("Wrote 19 workshop placements with authored bounding-box colliders.")
