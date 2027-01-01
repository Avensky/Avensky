#!/usr/bin/env python3
"""Sample a registered Cays XZ path against the pinned 2024 0.5 m lidar DEM.

Usage: python3 scripts/gis/cays-ground-profile.py path.json DEM_CACHE profile.json
Input is a JSON object of northbound [eastX, southZ] arrays keyed by points, innerLane, outerLane, westEdge and eastEdge.
The returned ground controls and fit error are in absolute NAVD88 metres.
The 2024 bare-earth surface cannot supply a bridge deck or the native asphalt.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import numpy as np


def load_grade(path):
    sys.path.insert(0, str(path.parent.resolve()))
    spec = importlib.util.spec_from_file_location("street_grade", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sample_centers(points, spacing=1.):
    trace = np.asarray(points, dtype=float)
    if trace.ndim != 2 or trace.shape[1] != 2 or len(trace) < 2 or not np.isfinite(trace).all():
        raise ValueError("Supply ordered finite XZ points.")
    ds = np.linalg.norm(np.diff(trace, axis=0), axis=1)
    if np.min(ds) <= .001:
        raise ValueError("Duplicate path stations.")
    chain = np.r_[0., np.cumsum(ds)]
    # Preserve the fitted polyline's actual vertices, including the near-seam
    # anchor. Source vertices and the regular 1 m stations can be very close.
    # Store heights at 1 m or less without quantizing station coordinates here.
    stations = np.unique(np.r_[chain, np.linspace(0., chain[-1], int(np.ceil(chain[-1]/spacing))+1)])
    dense = np.column_stack([np.interp(stations, chain, trace[:, i]) for i in range(2)])
    return stations, dense


def bake(points, grade, inventory, cache):
    s, dense = sample_centers(points)
    if np.any((dense[:,0] < 2200) | (dense[:,0] > 2900) | (dense[:,1] < 10100) | (dense[:,1] > 11700)):
        raise ValueError("Expected an alignment on the audited Cays approach.")
    if np.any(np.diff(dense[:,1]) > 1e-5):
        raise ValueError("Expected northbound source order at the Cays.")
    x, z = dense.T
    for bridge, (e, n) in grade.STRUCTURES.items():
        if np.any(np.hypot(grade.ORIGIN[0] + x - e, grade.ORIGIN[1] - z - n) <= grade.STRUCTURE_REVIEW_RADIUS_M):
            raise ValueError("Deck controls required for " + bridge)
    raw, tiles = grade.tile_samples(x, z, cache, False, inventory["source"]["tilesSha256"])
    if not np.isfinite(raw).all():
        raise ValueError("Void in the pinned D24 survey.")
    if np.max(np.abs(np.diff(raw)/np.diff(s))) > .15:
        raise ValueError("Steep ground change requires surface review.")
    # This bespoke source can land near a vertex already present on the metre
    # lattice. For centimetre serialization sample the smooth grade at each
    # integer-centimetre station and preserve the original endpoint positions.
    sc = np.unique(np.rint(s*100).astype(int)).astype(float)/100.
    if len(sc)<2:
        raise ValueError("Ground trace is too short.")
    controls, _ = grade.profile(sc,np.interp(sc,s,raw))
    c=np.asarray(controls)*.01
    error=np.abs(np.interp(s,c[:,0],c[:,1])-raw)
    if np.max(error) > .085:
        raise ValueError("Compressed profile departs from the pinned D24 raster.")
    native_mm = np.rint(np.asarray(points)*1000).astype("<i4")
    if np.max(np.abs(np.asarray(points)-native_mm*.001)) > 1e-7:
        raise ValueError("Expected alignment rounded to whole millimetres.")
    return {
        "tilesSha256": tiles,
        "stationXzMm":native_mm.tolist(),
        "traceSha256":hashlib.sha256(native_mm.tobytes()).hexdigest(),
        "sourceStations": len(s), "lengthM": float(s[-1]),
        "controlsCm": controls, "sourceRangeM":[round(v,3) for v in (np.min(raw),np.max(raw))],
        "fitMaxM": round(np.max(error),4),"fitP95M":round(np.quantile(error,.95),4),
        "maximumSampleGradePct": round(100*np.max(np.abs(np.diff(raw)/np.diff(s))),3),
    }


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("trace","cache","output"):
        parser.add_argument(name,type=Path)
    parser.add_argument("--repo",type=Path,default=Path(__file__).resolve().parents[2])
    args=parser.parse_args()
    grade=load_grade(args.repo/"scripts/gis/coronado-street-grades.py")
    inv=json.loads((args.repo/"frontend/src/worldBuilder/roads/coronadoStreetGrades.json").read_bytes())
    paths=json.loads(args.trace.read_bytes())
    keys=("points","innerLane","outerLane","westEdge","eastEdge")
    if set(paths)!=set(keys):
        raise ValueError("Expected all five uniquely named Cays survey traces.")
    output={}
    pins={}
    for name in keys:
        profile=bake(paths[name],grade,inv,args.cache)
        pins.update(profile.pop("tilesSha256"))
        output[name]=profile
    result={"version":1,"vertical":"EPSG:5703","horizontal":"EPSG:6340","source":grade.METADATA,
            "tilesSha256":pins,"spacingM":1,"profiles":output}
    args.output.write_text(json.dumps(result,separators=(",",":"),allow_nan=False)+"\n")


if __name__=="__main__":
    main()
