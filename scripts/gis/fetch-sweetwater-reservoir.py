#!/usr/bin/env python3
"""Private Sweetwater Reservoir source intake; review terms first.

Discover exact USGS GNIS-named complete polygons; derive a bounded adjacent
study from their source extent. Do not infer lake stage, channel width, land
ownership, access or bathymetry. Source geometries remain private.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import numpy as np
import shapely as S
from shapely.geometry import shape

spec = importlib.util.spec_from_file_location(
    "sweetwater_fetch", Path(__file__).with_name("fetch-sweetwater-source.py"))
A = importlib.util.module_from_spec(spec)
spec.loader.exec_module(A)
T, P, F = A.T, A.P, A.F
ROOT = A.ROOT
GNIS_ID = 273984  # USGS GNIS Sweetwater Reservoir, San Diego County CA
NAME = "Sweetwater Reservoir"
ADJACENT_GAME_M = 64.0  # bounded study margin, not a setback or water buffer
NAMED = {
    "current": ("water", "gnisid", "gnisidlabel", f"gnisid = {GNIS_ID}"),
    "legacy": ("legacy-water", "GNIS_ID", "GNIS_NAME",
               "GNIS_ID IN ('273984','0273984','00273984')"),
}


def named_geometry(data, kind, frame):
    _, id_field, name_field, _ = NAMED[kind]
    polygons = []
    for r in data["features"]:
        a = r["properties"]
        try:
            identity = int(a[id_field])
        except (TypeError, ValueError, KeyError):
            raise ValueError("Invalid GNIS reservoir ID")
        if identity != GNIS_ID or a[name_field] != NAME:
            raise ValueError("Unexpected named reservoir identity")
        g = shape(r["geometry"])
        if g.geom_type not in ("Polygon", "MultiPolygon") or not g.is_valid or g.is_empty or S.has_z(g):
            raise ValueError("Invalid 2D reservoir source polygon")
        if not np.isfinite(S.get_coordinates(g)).all():
            raise ValueError("Nonfinite source polygon")
        # The shared frame's source projection is an affine lon/lat map.
        gg = S.transform(g, frame.project)
        if gg.is_empty or not gg.is_valid or gg.area <= 0:
            raise ValueError("Invalid projected reservoir polygon")
        polygons.append(gg)
    if not polygons:
        raise ValueError("No named reservoir polygon")
    return S.union_all(polygons)


def named_query(kind, query=F.get):
    layer_key, id_field, name_field, where = NAMED[kind]
    server, index, title, geometry = A.LAYERS[layer_key]
    base = f"{server}/{index}"
    meta = query(base, {"f": "json"})
    if (meta["name"] != title or meta["geometryType"] != geometry or
            not {id_field, name_field} <= {r["name"] for r in meta["fields"]}):
        raise ValueError("Named source layer changed")
    oid = [r["name"] for r in meta["fields"] if r["type"] == "esriFieldTypeOID"]
    if len(oid) != 1:
        raise ValueError("Ambiguous reservoir source IDs")
    endpoint = base + "/query"
    args = {"where": where, "f": "json"}
    count = query(endpoint, dict(args, returnCountOnly="true"))["count"]
    ids = query(endpoint, dict(args, returnIdsOnly="true")).get("objectIds") or []
    if not 1 <= count <= 40 or len(ids) != count or len(set(ids)) != count:
        raise ValueError("Incomplete named reservoir source inventory")
    page = query(endpoint, {"f": "geojson", "objectIds": ",".join(map(str, sorted(ids))),
                            "returnZ": "false", "returnM": "false", "outSR": 4326,
                            "outFields": "*", "returnGeometry": "true"})
    after = query(endpoint, dict(args, returnIdsOnly="true")).get("objectIds") or []
    if (page.get("type") != "FeatureCollection" or page.get("exceededTransferLimit") or
            len(page["features"]) != count or
            {r["properties"][oid[0]] for r in page["features"]} != set(ids) or
            len(after) != count or set(after) != set(ids)):
        raise ValueError("Named reservoir source changed during query")
    return meta, {"type": "FeatureCollection", "features": page["features"]}, {
        "provider": base, "where": where, "count": count, "oid": oid[0]}


def source_scope(geometries):
    g = S.union_all(geometries)
    if g.is_empty or not g.is_valid:
        raise ValueError("No complete named polygon")
    x0,z0,x1,z1 = g.bounds
    cfg = {"studyXZ": [x0-ADJACENT_GAME_M,z0-ADJACENT_GAME_M,
                       x1+ADJACENT_GAME_M,z1+ADJACENT_GAME_M]}
    A.scope(cfg)  # bounded <= 800 game m on each axis
    return cfg


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for k in ("frame", "elevation-tool", "output"):
        ap.add_argument("--"+k, type=Path, required=True)
    ap.add_argument("--terms-reviewed", action="store_true")
    a = ap.parse_args()
    out = a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT):
        ap.error("Review source terms and use new private output outside checkout")
    T.U.S.checked(a.frame, T.FRAME_SHA)
    f = P.load(a.frame)
    et = P.module(a.elevation_tool, P.ELEVATION_TOOL_SHA)
    frame = et.Frame(f)
    out.mkdir(mode=0o700, parents=True)
    geoms = []
    for key in NAMED:
        m, data, receipt = named_query(key)
        geoms.append(named_geometry(data, key, frame))
        for name, obj in (("layer", m), ("features", data), ("query", receipt)):
            A.write(out/f"named-{key}-{name}.json", obj)
    cfg = source_scope(geoms)
    A.write(out/"scope.json", cfg)
    args = A.envelope(cfg, f)
    for key, (server, idx, name, geometry) in A.LAYERS.items():
        base = f"{server}/{idx}"
        meta = F.get(base, {"f": "json"})
        if meta["name"] != name or meta["geometryType"] != geometry:
            raise ValueError("Hydrographic layer identity changed")
        data, receipt = A.fetch_layer(base, meta, args)
        A.write(out/(key+"-layer.json"), meta)
        A.write(out/(key+".geojson"), data)
        A.write(out/(key+"-query.json"), receipt)
        print(key, receipt["count"], flush=True)
    # All classes, not #656 density selection or any deletion inference.
    T.MARGIN = A.PADDING
    T.obtain(A.scope(cfg), f, out/"transport")
    # No inland VDatum maritime/tidal probe; the freshwater stage
    # requires separately reviewed, dated, explicitly NAVD88 evidence.


if __name__ == "__main__":
    main()
