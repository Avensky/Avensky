#!/usr/bin/env python3
"""Private bounded Sweetwater hydrology and all-class transport intake.

Review USGS 3DHP/NHD and SANDAG/SanGIS terms first. Source coordinates
and raw responses are private; never use hydrographic Z as road/deck Y.
"""
import argparse
import importlib.util
import json
import urllib.parse
import urllib.request
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("sweetwater_transport", Path(__file__).with_name("fetch-strand-transport-neighbors.py"))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
P = T.U.P
F = T.F
HYDRO = "https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/FeatureServer"
NHD = "https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer"
LAYERS = {
    "flow": (HYDRO, 50, "Flowline", "esriGeometryPolyline"),
    "water": (HYDRO, 60, "Waterbody", "esriGeometryPolygon"),
    "edh-workunit": (HYDRO, 90, "Spatial Metadata - EDH Workunit Area", "esriGeometryPolygon"),
    "legacy-flow": (NHD, 6, "Flowline - Large Scale", "esriGeometryPolyline"),
    "legacy-area": (NHD, 9, "Area - Large Scale", "esriGeometryPolygon"),
    "legacy-water": (NHD, 12, "Waterbody - Large Scale", "esriGeometryPolygon"),
}
PADDING = 24.0


def scope(cfg):
    if set(cfg) != {"studyXZ"}:
        raise ValueError("Private study scope schema changed")
    box = np.array(cfg["studyXZ"], dtype=float)
    if box.shape != (4,) or not np.isfinite(box).all() or not (0 < box[2]-box[0] <= 800 and 0 < box[3]-box[1] <= 800):
        raise ValueError("Require bounded Sweetwater study envelope")
    return box.reshape(2, 2)


def envelope(cfg, frame):
    T.MARGIN = PADDING
    return T.envelope(scope(cfg), frame)


def fetch_layer(base, meta, args, query=F.get):
    """Exact count/ID inventory, explicit 2D coordinates, no simplification."""
    oid = meta.get("objectIdField") or meta.get("objectIdFieldName")
    if not oid:
        oid_fields = [f["name"] for f in meta["fields"] if f["type"] == "esriFieldTypeOID"]
        if len(oid_fields) != 1:
            raise ValueError("Ambiguous provider ID field")
        oid = oid_fields[0]
    endpoint = base + "/query"
    filter_args = dict(args, where="1=1")
    count = query(endpoint, dict(filter_args, f="json", returnCountOnly="true"))["count"]
    ids = query(endpoint, dict(filter_args, f="json", returnIdsOnly="true")).get("objectIds")
    if ids is None:
        ids = []
    if count > 8000 or count != len(ids) or len(ids) != len(set(ids)):
        raise ValueError("Incomplete bounded hydrographic inventory")
    result = []
    batch = min(250, int(meta.get("maxRecordCount", 250)))
    if batch <= 0:
        raise ValueError("Invalid provider batch limit")
    for start in range(0, count, batch):
        page = query(endpoint, dict(f="geojson", objectIds=",".join(map(str, sorted(ids)[start:start+batch])),
                                  returnZ="false", returnM="false", outSR=4326, outFields="*", returnGeometry="true"))
        if page.get("type") != "FeatureCollection" or page.get("exceededTransferLimit"):
            raise ValueError("Invalid hydrographic page")
        result.extend(page["features"])
    returned = [r["properties"][oid] for r in result]
    after = query(endpoint, dict(filter_args, f="json", returnIdsOnly="true")).get("objectIds") or []
    if count != len(returned) or set(returned) != set(ids) or set(after) != set(ids):
        raise ValueError("Provider ID set changed")
    return {"type": "FeatureCollection", "features": result}, {"provider": base, "envelope": args, "count": count, "oid": oid}


def write(path, result):
    path.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False)+"\n")
    print(path.name, P.sha(path), flush=True)


def datum_probe_metadata(cfg,frame,flow):
    """Choose original Sweetwater River vertices by proximity, not guessed GPS."""
    import pyproj
    xy=[]
    for feature in flow["features"]:
        if feature["properties"].get("gnisidlabel")!="Sweetwater River":continue
        g=feature["geometry"]
        ls=[g["coordinates"]] if g["type"]=="LineString" else g["coordinates"] if g["type"]=="MultiLineString" else []
        for line in ls:xy.extend(line)
    xy=np.asarray(xy,dtype=float)
    if xy.ndim!=2 or xy.shape[1]!=2 or not np.isfinite(xy).all():raise ValueError("Unverified river source coordinates")
    xz=frame.project(xy)
    lo,hi=scope(cfg)
    tr=pyproj.Transformer.from_crs(4326,6318,always_xy=True,allow_ballpark=False,only_best=True)
    result={}
    for label,fraction in (("lower-reach",.18),("upper-reach",.88)):
        # Fixed longitudinal fraction; choose the original nearest named
        # river vertex within the study, not an interpolated tide station.
        valid=np.all((xz>=lo)&(xz<=hi),axis=1)
        ids=np.flatnonzero(valid)
        idx=ids[np.argmin(abs(xz[ids,0]-(lo[0]+fraction*(hi[0]-lo[0]))))]
        lon,lat=tr.transform(*xy[idx])
        result[label]={"wgs84":xy[idx].tolist(),"nad83_2011":[lon,lat],"operation":tr.description,
                       "nominalAccuracyRealM":tr.accuracy}
    return result


def datum_probes(cfg,f,flow,out,elevation_tool):
    et=P.module(elevation_tool,P.ELEVATION_TOOL_SHA)
    meta=datum_probe_metadata(cfg,et.Frame(f),flow)
    write(out/"datum-probe-meta.json",meta)
    for label,row in meta.items():
        lon,lat=row["nad83_2011"]
        for target in ("MHW","LMSL"):
            args=dict(region="westcoast",s_h_frame="NAD83_2011",t_h_frame="IGS14",s_coor="geo",t_coor="geo",
                      s_x=lon,s_y=lat,s_z=0,s_v_frame="NAVD88",t_v_frame=target,s_v_unit="m",t_v_unit="m",
                      s_v_elevation="height",t_v_elevation="height")
            url="https://vdatum.noaa.gov/vdatumweb/api/convert?"+urllib.parse.urlencode(args)
            with urllib.request.urlopen(url,timeout=60) as res:value=json.load(res)
            # Retain explicit unsupported conversion response, never coerce
            # it into zero, interpolate from downstream or invent water Y.
            write(out/f"vd-{label}-{target}.json",value)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for k in ("frame", "scope", "elevation-tool", "output"):
        p.add_argument("--"+k, type=Path, required=True)
    p.add_argument("--terms-reviewed", action="store_true")
    a = p.parse_args()
    out = a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT) or a.scope.resolve().is_relative_to(ROOT):
        p.error("Review terms and use private inputs/new output outside checkout")
    T.U.S.checked(a.frame, T.FRAME_SHA)
    frame = P.load(a.frame)
    cfg = P.load(a.scope)
    args = envelope(cfg, frame)
    out.mkdir(mode=0o700, parents=True)
    (out/"scope.json").write_bytes(a.scope.read_bytes())
    for key, (server, index, name, geometry) in LAYERS.items():
        base = f"{server}/{index}"
        meta = F.get(base, {"f": "json"})
        if meta["name"] != name or meta["geometryType"] != geometry:
            raise ValueError("Hydrographic layer identity changed")
        data, receipt = fetch_layer(base, meta, args)
        write(out/(key+"-layer.json"), meta)
        write(out/(key+".geojson"), data)
        write(out/(key+"-query.json"), receipt)
        print(key, receipt["count"], flush=True)
    T.MARGIN = PADDING
    T.obtain(scope(cfg), frame, out/"transport")
    datum_probes(cfg,frame,P.load(out/"flow.geojson"),out,a.elevation_tool)


if __name__ == "__main__":
    main()
