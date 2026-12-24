"""Summarize historical class-17 lidar in windows around Caltrans inventory points."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import laspy
import numpy as np
from laspy.copc import Bounds

STRUCTURES = {"57 0782L", "57 0783F", "57 0784L", "57 0784R"}
# These two NOAA bulk products cover all four marker windows in the tile-index
# review. Pin the files because the delivery's geoid and units differ from the
# original metadata. Do not silently reuse the result for a replacement survey.
TILES = {
    "20141125_SanDiegoQL2_305785.copc.laz": "e479cbcb27720d59935c47ec90a98b871861972f5da1e87a77a142187d0fb487",
    "20141204_SanDiegoQL1_307785.copc.laz": "21c47ce4055a7119d75923453bb58f4fd7ef017c2ded28b13405aed8098d7663",
}
HALF_WINDOW_M = 12


def markers(data):
    sr = data.get("spatialReference", {})
    if (data.get("error") or data.get("exceededTransferLimit") or
            data.get("geometryType") != "esriGeometryPoint" or
            sr.get("latestWkid", sr.get("wkid")) != 6340):
        raise ValueError("Expected complete Caltrans point response in EPSG:6340")
    result = {}
    for record in data["features"]:
        bridge = " ".join(record["attributes"]["BRIDGE"].split())
        if bridge not in STRUCTURES:
            continue
        x, y = (record["geometry"][k] for k in ("x", "y"))
        if bridge in result or not all(math.isfinite(v) for v in (x, y)):
            raise ValueError("Invalid or duplicate structure marker")
        result[bridge] = np.array([x, y])
    if result.keys() != STRUCTURES:
        raise ValueError("Missing structure marker")
    return result


def summarize(points):
    classes = np.asarray(points.classification)
    deck = classes == 17
    use = deck & (points.withheld == 0) & (points.overlap == 0) & (points.synthetic == 0)
    z = np.asarray(points.z)[use]
    if not np.isfinite(z).all():
        raise ValueError("Invalid classified height")
    return {
        "windowReturns": len(classes), "usableDeckReturns": len(z),
        "excludedDeckReturns": int(deck.sum()) - len(z),
        "minMedianMaxM": np.round(np.percentile(z, [0, 50, 100]), 3).tolist() if len(z) else None,
    }


def review(data, directory):
    windows = markers(data)
    rows = []
    for name, digest in TILES.items():
        path = directory / name
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("Tile changed; review source revision: " + name)
        with laspy.CopcReader.open(path) as reader:
            crs = reader.header.parse_crs()
            if not crs or [c.to_epsg() for c in crs.sub_crs_list] != [6340, 5703]:
                raise ValueError("Expected NAD83(2011) UTM 11N and NAVD88 metres")
            for bridge, xy in sorted(windows.items()):
                bounds = Bounds(xy - HALF_WINDOW_M, xy + HALF_WINDOW_M)
                values = summarize(reader.query(bounds=bounds))
                rows.append({"structure": bridge, "tile": name, **values})
    footprint = json.dumps([[k, *windows[k]] for k in sorted(windows)], separators=(",", ":"))
    return {"markersSha256": hashlib.sha256(footprint.encode()).hexdigest(),
            "structuresWithoutDeckReturns": sorted(STRUCTURES - {r["structure"] for r in rows if r["usableDeckReturns"]}),
            "basis": "historical_classified_returns_near_inventory_markers", "windowSideM": 2*HALF_WINDOW_M,
            "vertical": "NAVD88 metres, GEOID18 delivery", "tiles": TILES, "rows": rows,
            "deckProfileVerified": False, "currentClearanceVerified": False, "routingVerified": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("markers", type=Path)
    parser.add_argument("tile_directory", type=Path)
    args = parser.parse_args()
    report = review(json.loads(args.markers.read_text()), args.tile_directory)
    print(json.dumps(report, indent=2))
    raise SystemExit(1 if report["structuresWithoutDeckReturns"] else 0)
