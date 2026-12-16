#!/usr/bin/env python3
"""Private local transport and NOAA datum probes for mixed-grid land review."""
import argparse
import importlib.util
import json
from pathlib import Path
import urllib.request
import urllib.parse
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location("strand_fetch",Path(__file__).with_name("fetch-strand-transport-neighbors.py"))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
U=F.U
CUSP_SHA="c3a8a8abed0c1354590c1e63f9eeeb77e59eb241a12cb1a4d479ca1f1068aa0f"
QUERY_PADDING=24.


def window_points(cfg):
    if cfg["tileSize"]!=32:raise ValueError("Use the bounded 32 game-m source review tiles")
    tiles=cfg["tiles"];keys=[tuple(r["index"]) for r in tiles]
    if (not tiles or len(keys)!=len(set(keys)) or len(keys)>64 or
        any(len(k)!=2 or any(type(x)!=int for x in k) for k in keys) or
        any(r["step"] not in (2,4) for r in tiles)):
        raise ValueError("Invalid mixed-grid selection")
    return np.array([[(x+i)*32,(z+j)*32] for x,z in keys for i,j in [(0,0),(1,1)]])


def probe_metadata(cfg,cusp,frame):
    import pyproj
    points=[]
    for ft in cusp["features"]:
        g=ft["geometry"]
        lines=[g["coordinates"]] if g["type"]=="LineString" else g["coordinates"] if g["type"]=="MultiLineString" else None
        if lines is None:raise ValueError("Unsupported CUSP geometry")
        for line in lines:points.extend(line)
    q=np.array(points,dtype=float)
    if q.ndim!=2 or q.shape[1]!=2 or not np.isfinite(q).all():raise ValueError("Invalid CUSP source")
    xz=frame.project(q)
    transform=pyproj.Transformer.from_crs(4326,6318,always_xy=True,allow_ballpark=False,only_best=True)
    result={}
    for area,name in (("Point Loma","point-loma"),("Coronado shore","coronado-shore")):
        tile_points=window_points({"tileSize":32,"tiles":[t for t in cfg["tiles"] if t["area"]==area]})
        center=(tile_points.min(axis=0)+tile_points.max(axis=0))/2
        i=int(np.argmin(np.linalg.norm(xz-center,axis=1)))
        lon,lat=transform.transform(*q[i])
        result[name]={"wgs84":q[i].tolist(),"nad83_2011":[lon,lat],"operation":transform.description,
                      "nominalAccuracyRealM":transform.accuracy}
    return result


def write(path,value):
    path.write_text(json.dumps(value,separators=(",",":"))+"\n")
    print(path.name,U.P.sha(path))


def datum_probes(meta,out):
    for name,point in meta.items():
        lon,lat=point["nad83_2011"]
        for tgt in ("MHW","LMSL"):
            args=dict(region="westcoast",s_h_frame="NAD83_2011",t_h_frame="IGS14",s_coor="geo",t_coor="geo",
                      s_x=lon,s_y=lat,s_z=0,s_v_frame="NAVD88",t_v_frame=tgt,s_v_unit="m",t_v_unit="m",
                      s_v_elevation="height",t_v_elevation="height")
            url="https://vdatum.noaa.gov/vdatumweb/api/convert?"+urllib.parse.urlencode(args)
            with urllib.request.urlopen(url,timeout=60) as res:value=json.load(res)
            write(out/f"vd-{name}-{tgt}.json",value)
    write(out/"datum-probe-meta.json",meta)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","windows","cusp","elevation-tool","output"):p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--terms-reviewed",action="store_true")
    a=p.parse_args();out=a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT) or any(v.resolve().is_relative_to(ROOT) for v in (a.windows,a.cusp)):
        p.error("Review terms and use private input/new private output outside checkout")
    U.S.checked(a.frame,F.FRAME_SHA);U.S.checked(a.cusp,CUSP_SHA)
    f=U.P.load(a.frame);cfg=U.P.load(a.windows);points=window_points(cfg)
    et=U.P.module(a.elevation_tool,U.P.ELEVATION_TOOL_SHA)
    meta=probe_metadata(cfg,U.P.load(a.cusp),et.Frame(f))
    out.mkdir(mode=0o700,parents=True)
    F.MARGIN=QUERY_PADDING
    F.obtain(points,f,out/"transport")
    (out/"windows.json").write_bytes(a.windows.read_bytes())
    datum_probes(meta,out)


if __name__=="__main__":main()
