"""Sample ungraded terrain beyond both stripes with the regional D24 sampler."""
import argparse
import json
from pathlib import Path
import runpy
import numpy as np

def sample(survey, cache, fetch):
    gis = Path(__file__).resolve().parent
    dem = runpy.run_path(str(gis / "coronado-street-grades.py"))
    if survey["frame"] != "regional-metres":
        raise ValueError("Use uncompressed regional metres")
    edges = [r[k] for r in survey["rows"] for k in ("left", "right")]
    probes = []
    for edge in edges:
        x, _, z = edge["stripe"]
        dx, dz = edge["normal"]
        if "ground" in edge or abs(np.hypot(dx,dz)-1) > .001:
            raise ValueError("Supply original ungraded probes and unit normals")
        probes.append([x+dx*edge["run"], z+dz*edge["run"]])
    east, south = np.asarray(probes).T
    if not np.isfinite(probes).all() or not survey["pins"]:
        raise ValueError("Check probe positions and D24 tile pins")
    heights, tiles = dem["tile_samples"](east, south, cache, fetch, survey["pins"])
    if not np.isfinite(heights).all() or any(survey["pins"].get(k)!=v for k,v in tiles.items()):
        raise ValueError("Unverified or missing lateral ground")
    for edge, h in zip(edges, heights, strict=True):
        edge["ground"] = round(float(h)-.765, 4)
    survey["tiles"] = tiles
    return survey

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("alignment", type=Path)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    print(json.dumps(sample(json.loads(args.alignment.read_text()), args.cache, args.fetch),
                     allow_nan=False))
