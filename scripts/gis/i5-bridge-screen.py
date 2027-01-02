"""Screen public I-5 alignment against bare earth. Never infer a deck elevation."""
import argparse
import json
import runpy
import urllib.request
from collections import defaultdict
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
    if dem["sha256"](path) != "de5146d9b1b36aa4d5069ad7e1669dfad81c11a9af8d6bbdfdf9eb0034aecc77":
        raise ValueError("Census edges changed")
    src, dst = osr.SpatialReference(), osr.SpatialReference()
    src.ImportFromEPSG(4269)
    src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    dst.ImportFromEPSG(6340)
    project = osr.CoordinateTransformation(src, dst)
    graph = defaultdict(list)
    lines = {}
    for ident, name, kind, line in edges["streets"](path, county=True):
        if kind != "S1100" or name != "I- 5":
            continue
        xy = np.array(project.TransformPoints(line))[:, :2]
        xy = (xy - dem["ORIGIN"]) * [1,-1]
        lines[ident] = xy
        graph[tuple(xy[0])].append(ident)
        graph[tuple(xy[-1])].append(ident)
    return graph, lines


def traverse(graph, lines, seed):
    # Both traces are followed north from Z 15500. Stay on exact shared
    # endpoints through the east-west turn, never jump between roadways.
    line = lines[seed]
    if line[0,1] < line[-1,1]:
        line = line[::-1]
    i, = np.flatnonzero((line[:-1,1]>=15500) & (line[1:,1]<15500))
    a,b = line[i:i+2]
    points = [a+(b-a)*(15500-a[1])/(b[1]-a[1]), *line[i+1:]]
    ids = [seed]*(len(points)-1)
    seen = {seed}
    while points[-1][0] > 1806.39:
        end = tuple(points[-1])
        connected = set(graph[end]) - seen
        if len(connected)!=1:
            raise ValueError(f"Review branch {ids[-1]} {end} {connected}")
        key = connected.pop()
        seen.add(key)
        line = lines[key]
        if tuple(line[0]) != end:
            line = line[::-1]
        points.extend(line[1:])
        ids.extend([key]*(len(line)-1))
    points = np.asarray(points)
    distance = np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
    def at(s):
        return np.array([np.interp(s,distance,col) for col in points.T])
    for s in range(0,int(distance[-1]),25):
        x,z = at(s)
        if x < 1806.39:
            break
        dx,dz = at(s+10)-at(s-10)
        normal = np.array([dz,-dx])/np.hypot(dx,dz)
        yield s, x, z, ids[np.searchsorted(distance,s,side="right")-1], normal


def main(cache, fetch):
    control = json.loads((HERE/"data/i5-bridge-screen.json").read_text())
    graph, lines = cuts(cache, fetch)
    probes, stations = [], []
    for side,seed,sign in (("west",637661932,1),("east",637660979,-1)):
        for s,x,z,tlid,normal in traverse(graph,lines,seed):
            stations.append([side,s,round(x,2),round(z,2),tlid])
            probes.extend([x,z]+normal*sign*d for d in (0,24,32,40))
        print("END", stations[-1], flush=True)
    x,z = np.transpose(probes)
    raw, pins = dem["tile_samples"](x,z,cache,fetch,control["d24"])
    if pins != control["d24"]:
        raise ValueError("Check D24 footprint")
    void = ~np.isfinite(raw)
    if void.any():
        import coronado_county_dem as county
        e,n = dem["ORIGIN"]
        older, legacy = county.samples(e+x[void],n-z[void],cache,fetch,control["county"])
        if legacy != control["county"]:
            raise ValueError("Check county footprint")
        raw[void] = older
    result = []
    for row,h,flags in zip(stations,(raw-.765).reshape(-1,4),void.reshape(-1,4),strict=True):
        values = [round(v,2) if np.isfinite(v) else None for v in h]
        result.append([*row,*values,"".join("C" if f else "D" for f in flags)])
    if result != control["rows"]:
        raise ValueError("I-5 profile changed. Review source and control positions.")
    print("Verified",len(result),"stations and",len(raw),"terrain probes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    main(args.cache, args.fetch)
