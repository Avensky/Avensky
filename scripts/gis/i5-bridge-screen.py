"""Screen public I-5 alignment against bare earth. Never infer a deck elevation."""
import argparse
import json
import re
import runpy
import urllib.request
from collections import Counter
from pathlib import Path

import numpy as np
from osgeo import osr

HERE = Path(__file__).resolve().parent
dem = runpy.run_path(str(HERE / "coronado-street-grades.py"))
edges = runpy.run_path(str(HERE / "logan-census.py"))
ZIP = edges["BASE"] + ".zip"


def cuts(cache, fetch):
    path = cache / ZIP
    if fetch and not path.exists():
        urllib.request.urlretrieve("https://www2.census.gov/geo/tiger/TIGER2025/EDGES/" + ZIP, path)
    print("Census", dem["sha256"](path), flush=True)
    src, dst = osr.SpatialReference(), osr.SpatialReference()
    src.ImportFromEPSG(4269)
    src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    dst.ImportFromEPSG(6340)
    project = osr.CoordinateTransformation(src, dst)
    rows = {z: [] for z in range(15500, 1499, -250)}
    names = Counter()
    for ident, name, kind, line in edges["streets"](path, county=True):
        if kind != "S1100" or not any(-117.16 < x < -117.075 and 32.54 < y < 32.72 for x,y in line):
            continue
        names[name] += 1
        if not re.fullmatch(r"(?:I[- ]?5|Interstate 5|San Diego Fwy)(?: [NS]B?)?", name, re.I):
            continue
        xy = np.array(project.TransformPoints(line))[:, :2]
        xy = (xy - dem["ORIGIN"]) * [1,-1]
        for (x,a),(u,b) in zip(xy, xy[1:]):
            for z, hits in rows.items():
                if min(a,b) <= z < max(a,b):
                    hits.append((x+(u-x)*(z-a)/(b-a), (u-x)/(b-a), ident))
    print("Primary roads", names, flush=True)
    return rows


def main(cache, fetch):
    rows = cuts(cache, fetch)
    probes, stations = [], []
    for z, hits in rows.items():
        hits.sort()
        if len(hits) != 2 or not 5 < hits[1][0]-hits[0][0] < 100:
            print("REVIEW", z, hits)
            continue
        stations.append((z,hits))
        for (x,slope,_),side in zip(hits, (-1,1)):
            for d in (0,24,32,40):
                step = side*d/np.hypot(1,slope)
                probes.append((x+step,z-step*slope))
    if not probes:
        raise ValueError("No paired I-5 traces")
    heights, pins = dem["tile_samples"](*np.transpose(probes),cache,fetch,None)
    print("TILES", json.dumps(pins, sort_keys=True))
    for (z,hits), pair in zip(stations, (heights-.765).reshape(-1,2,4), strict=True):
        if not np.all(np.isfinite(pair)):
            print("VOID",z)
            continue
        print("I5ROW",json.dumps([z, *[[round(x,2),ident,*values.round(2).tolist()]
              for (x,_,ident),values in zip(hits,pair)]]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    main(args.cache, args.fetch)
