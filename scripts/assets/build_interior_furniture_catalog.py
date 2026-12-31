#!/usr/bin/env python3
"""Extract compact shared-placement metadata from the existing interior catalogs.

The measured model/collider catalogs remain authoritative. This file gives the
floor-only garage explicit, stable save codes without importing their collision
triangles into the menu. It does not publish private art or approve new shapes.
"""
import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "packages/world-catalog/interior-furniture-items.json"
CATALOGS = {
    "gray-house": "Gray House",
    "loft-interior-13": "Loft Interior 13",
}
# These codes are persisted in account layouts. Never renumber or recycle them.
FLOOR_CODES = {
    "gray-house-bed": 1301,
    "gray-house-office-chair": 1302,
    "gray-house-kitchen-chair": 1303,
    "gray-house-bathtub": 1304,
    "loft13-sofa": 1311,
    "loft13-armchair": 1312,
    "loft13-dining-table": 1313,
    "loft13-coffee-table": 1314,
    "loft13-bookshelf": 1315,
    "loft13-tv-console": 1316,
    "loft13-cabinet": 1317,
    "loft13-kitchen-island": 1318,
    "loft13-kitchen-stools": 1319,
    "loft13-refrigerator": 1320,
    "loft13-robot-lamp": 1321,
    "loft13-dining-chair": 1322,
}
RESTRICTED = {
    "gray-house-coffee-machine": ("surface", "Needs a reviewed counter or stand height; the garage editor only places objects on the floor."),
    "gray-house-laptop": ("surface", "Needs a desk or table support; the garage editor does not save support height."),
    "gray-house-shower": ("wall", "Needs an attached wall and mounting height; the garage editor only saves floor positions."),
    "gray-house-tap": ("surface", "Needs a compatible bath or counter attachment; the garage editor does not save fixture mounts."),
    "gray-house-television": ("wall", "Needs a reviewed wall or stand mount; the garage editor does not save fixture mounts."),
    "loft13-rug": ("floor-layer", "Needs overlapping floor-layer placement; garage furniture footprints currently exclude overlaps."),
}


def build():
    items = []
    for name, collection in CATALOGS.items():
        relative = f"avenlab-server/src/assets/models/{name}.json"
        for asset in json.loads((ROOT / relative).read_text())["assets"]:
            if asset["id"] == "loft13-shell":
                continue  # Architecture remains in the existing world scene kit.
            key = asset["id"]
            assert key in FLOOR_CODES or key in RESTRICTED, f"Review placement support for {key}"
            assert asset["source_scale"] == 1 and asset["origin"] == [0, 0, 0], key
            assert not asset.get("source_node") and not asset.get("normalization"), key
            if asset.get("solid", True):
                assert asset["colliders"] and all(shape["vertices"] and shape["indices"] for shape in asset["colliders"]), key
                collision = asset["collision_kind"]
                assert collision == "authored-proxy", f"Review changed collision policy for {key}"
            else:
                assert key in RESTRICTED and not asset["colliders"], key
                collision = "intentional-none"
            lod = next(lod for lod in asset["lods"] if lod["lod"] == 0)
            assert len(lod["sha256"]) == 64 and all(c in "0123456789abcdef" for c in lod["sha256"]), key
            support, garage = ("floor", {"code": FLOOR_CODES[key]}) if key in FLOOR_CODES else (
                RESTRICTED[key][0], {"reason": RESTRICTED[key][1]})
            items.append({
                "id": key, "worldPieceId": "prefab-" + key,
                "label": asset["label"], "collection": collection,
                "sourceCatalog": relative,
                "source": {"url": lod["url"], "sha256": lod["sha256"]},
                "sizeM": asset["size"], "worldCollision": collision,
                "support": support, "garage": garage,
            })
    assert len(items) == 22 and {item["id"] for item in items} == set(FLOOR_CODES) | set(RESTRICTED)
    assert len(set(FLOOR_CODES.values())) == len(FLOOR_CODES)
    return {"schemaVersion": 1,
            "note": "Existing measured models and colliders; garage codes only authorize floor-placement metadata, not private delivery or runtime acceptance.",
            "items": items}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    serialized = json.dumps(build(), indent=2) + "\n"
    if args.check:
        if OUTPUT.read_text() != serialized:
            raise SystemExit("Interior metadata changed. Rebuild the compact shared furniture catalog.")
        print("22 interior identities, 16 floor placements and 6 support restrictions match the measured catalogs.")
    else:
        OUTPUT.write_text(serialized)
        print("Wrote 22 interior identities with explicit garage placement support.")
