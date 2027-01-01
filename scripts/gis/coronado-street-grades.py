#!/usr/bin/env python3
"""Bake compact NAVD88 height controls for the registered TIGER street centerlines.

Usage: /usr/bin/python3 scripts/gis/coronado-street-grades.py NETWORK.json CACHE OUTPUT.json [--fetch]
Needs GDAL with Python bindings, NumPy and SciPy. Reads D24 tiles and county DEM exports near D24 voids. The large inputs stay in CACHE. With --check-pins, recheck all inputs
against a previous output before replacing it. No implicit world-Y datum tie.
"""
import argparse
import hashlib
import itertools
import json
import math
from pathlib import Path
import tempfile
import urllib.request

import numpy as np
from osgeo import gdal, osr
from scipy.spatial import cKDTree

import coronado_county_dem as county

gdal.UseExceptions()
osr.UseExceptions()
ORIGIN = (484724.3651178514, 3619815.3866035114)
DEM_ROOT = ("https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/"
            "CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/TIFF")
METADATA = "https://www.fisheries.noaa.gov/inport/item/80431"
INVENTORY = "https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0"
# Caltrans inventory coordinates projected into EPSG:6340. Points, not extents.
# The conservative review radius catches both carriageways and nearby road(s)
# under the same structure. Deck profiles need returns or an engineering survey.
STRUCTURES = {
    "57 0332L": (487054.34, 3609715.13),
    "57 0333": (486904.25, 3610313.94),
    "57 0334": (486807.67, 3610575.19),
    "57 0335": (486716.01, 3610813.34),
}
STRUCTURE_REVIEW_RADIUS_M = 50
STEP_M = 2
FIT_ERROR_M = .035
SMOOTH_LIMIT_M = .04


def sha256(path):
    with open(path, "rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def read_tile(cache, key, fetch, pins):
    e, n = key
    name = f"USGS_OPR_CA_SanDiegoCo_D24_11SMS{e:03d}{n % 1000:03d}.tif"
    path = cache / name
    if fetch and not path.exists():
        with tempfile.NamedTemporaryFile(dir=cache, delete=False) as temp:
            scratch = Path(temp.name)
        try:
            urllib.request.urlretrieve(f"{DEM_ROOT}/{name}", scratch)
            scratch.replace(path)
        finally:
            scratch.unlink(missing_ok=True)
    if not path.exists():
        raise FileNotFoundError(f"{name} is required. Supply it or rerun with --fetch.")
    digest = sha256(path)
    if pins is not None and pins.get(name) != digest:
        raise ValueError(f"Unpinned or changed DEM tile: {name}")
    dataset = gdal.Open(str(path))
    crs = dataset.GetSpatialRef()
    if (crs is None or crs.GetAuthorityCode("PROJCS") != "6340" or
            crs.GetAuthorityCode("VERT_CS") != "5703" or
            "geoid18" not in crs.GetName().lower()):
        raise ValueError(f"Expected NAD83(2011) / UTM 11N and NAVD88 (GEOID18) metres: {name}")
    transform = (e * 1000., .5, 0., (n + 1) * 1000., 0., -.5)
    if (dataset.RasterXSize, dataset.RasterYSize) != (2000, 2000) or dataset.GetGeoTransform() != transform:
        raise ValueError(f"Unexpected tile origin, size or resolution: {name}")
    band = dataset.GetRasterBand(1)
    data = band.ReadAsArray()
    nodata = band.GetNoDataValue()
    mask = None if band.GetMaskFlags() == gdal.GMF_ALL_VALID else band.GetMaskBand().ReadAsArray()
    return data, nodata, mask, name, digest


def tile_samples(x, z, cache, fetch, pins):
    """Bilinear sample between cell centers, including neighbors across tile edges."""
    fx = (ORIGIN[0] + x) * 2 - .5
    fy = (ORIGIN[1] - z) * 2 - .5
    ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
    u, v = fx - ix, fy - iy
    values = np.zeros(len(x))
    tiles = {}
    # Group queries from all four bilinear neighbors; open each tile once.
    queries = {}
    for dx, dy, w in [(0, 0, (1-u)*(1-v)), (0, 1, (1-u)*v),
                      (1, 0, u*(1-v)), (1, 1, u*v)]:
        i, j = ix + dx, iy + dy
        key_codes = (i // 2000)*10000 + (j // 2000)
        for code in np.unique(key_codes[w > 0]):
            rows = np.flatnonzero((key_codes == code) & (w > 0))
            queries.setdefault(divmod(int(code), 10000), []).append(
                (rows, 1999 - j[rows] % 2000, i[rows] % 2000, w[rows]))
    for key, batches in sorted(queries.items()):
        data, nodata, mask, name, digest = read_tile(cache, key, fetch, pins)
        tiles[name] = digest
        for rows, j, i, weights in batches:
            cells = data[j, i].astype(float)
            if nodata is not None:
                cells[cells == nodata] = np.nan
            if mask is not None:
                cells[mask[j, i] == 0] = np.nan
            values[rows] += cells * weights
    return values, tiles


def stations(road):
    points = np.asarray(road["points"], dtype=float)
    if points.ndim != 2 or points.shape[1] != 2 or not np.all(np.isfinite(points)):
        raise ValueError(f"Invalid native XZ points on {road['tlid']}")
    legs = np.linalg.norm(np.diff(points, axis=0), axis=1)
    points = points[np.r_[True, legs > 0]]
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    if len(points) < 2 or chain[-1] < .02:
        raise ValueError(f"Zero-length edge {road['tlid']}")
    s = np.linspace(0., chain[-1], 1 + math.ceil(chain[-1] / STEP_M))
    return s, np.interp(s, chain, points[:, 0]), np.interp(s, chain, points[:, 1])


def profile(s, z):
    """Bounded 3-tap noise reduction, followed by vertical-error simplification."""
    target = z.copy()
    if len(z) > 2:
        mean = (z[:-2] + 2*z[1:-1] + z[2:]) / 4
        target[1:-1] += np.clip(mean - z[1:-1], -SMOOTH_LIMIT_M, SMOOTH_LIMIT_M)
    selected = {0, len(z) - 1}
    stack = [(0, len(z)-1)]
    while stack:
        a, b = stack.pop()
        if a+1 >= b:
            continue
        t = (s[a+1:b]-s[a]) / (s[b]-s[a])
        dev = np.abs(target[a+1:b] - ((1-t)*target[a] + t*target[b]))
        k = int(np.argmax(dev))
        if dev[k] > FIT_ERROR_M:
            middle = a + 1 + k
            selected.add(middle)
            stack.extend([(a, middle), (middle, b)])
    indices = sorted(selected)
    cm = np.rint(100*s[indices]).astype(int)
    heights = np.rint(100*target[indices]).astype(int)
    if not np.all(np.diff(cm) > 0):
        raise ValueError("Centimetre rounding collapsed a ground-height interval.")
    fit = np.interp(s, cm * .01, heights * .01)
    return np.column_stack((cm, heights)).tolist(), np.abs(fit-z)


def generate(grid, cache, fetch=False, pins=None):
    roads = sorted(grid["roads"], key=lambda road: road["tlid"])
    ids = [r["tlid"] for r in roads]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate road ids.")
    rows, xs, zs = [], [], []
    for road in roads:
        s, x, z = stations(road)
        reason = np.full(len(s), "", dtype=object)
        if road["structure"] != "surface-candidate":
            reason[:] = road["structure"]
        else:
            for key, (e, n) in STRUCTURES.items():
                near = np.hypot(ORIGIN[0]+x-e, ORIGIN[1]-z-n) <= STRUCTURE_REVIEW_RADIUS_M
                reason[near] = f"structure:{key}"
        ok = np.flatnonzero(reason == "")
        rows.append((road, s, reason, ok))
        xs.append(x[ok])
        zs.append(z[ok])
    all_x, all_z = np.concatenate(xs), np.concatenate(zs)
    # Sample geographically identical positions once, then resolve each occurrence
    # on its edge back to the same value. Structure holds were applied upstream.
    coordinates, inverse = np.unique(np.column_stack((all_x,all_z)),axis=0,return_inverse=True)
    all_x, all_z = coordinates.T
    raw, tiles = tile_samples(all_x, all_z, cache, fetch, pins["tilesSha256"] if pins is not None else None)
    # Compare source heights for 30 m around actual D24 voids, including across
    # edge boundaries. Preserve the individual source measurements and epochs.
    void = ~np.isfinite(raw)
    legacy = np.full(len(raw), np.nan)
    legacy_tiles = {}
    if np.any(void):
        xy = np.column_stack((all_x, all_z))
        distance, _ = cKDTree(xy[void]).query(xy,k=1,distance_upper_bound=30.)
        nearby = np.flatnonzero(np.isfinite(distance))
        older, legacy_tiles = county.samples(ORIGIN[0]+all_x[nearby], ORIGIN[1]-all_z[nearby],
            cache, fetch, pins["county"]["tilesSha256"] if pins is not None else None)
        legacy[nearby] = older
    overlap = np.flatnonzero(np.isfinite(raw) & np.isfinite(legacy))
    mismatch = np.abs(raw[overlap] - legacy[overlap])
    raw, legacy, void = raw[inverse], legacy[inverse], void[inverse]
    sources_cm = {"d24":0,"county":0}
    edges, node_z, node_uses, errors, heights, holds = {}, {}, {}, [], [], {}
    offset = 0
    for road, s, reason, ok in rows:
        h = np.full(len(reason), np.nan)
        section = slice(offset, offset+len(ok))
        h[ok] = np.where(np.isfinite(raw[section]),raw[section],legacy[section])
        older = np.full(len(reason),np.nan)
        older[ok] = legacy[section]
        source = np.full(len(reason),"d24",dtype=object)
        source[ok[void[section]]] = "county"
        offset += len(ok)
        reason[(reason == "") & ~np.isfinite(h)] = "dem-nodata"
        interval = []
        for i, (left, right) in enumerate(zip(reason,reason[1:])):
            kind = left or right
            if not kind:
                # Evaluate both products at the D24 endpoint of a transition.
                # An unresolved datum/date/road-change step stays disconnected.
                if source[i] != source[i+1]:
                    j = i if source[i] == "d24" else i+1
                    if not np.isfinite(older[j]) or abs(h[j]-older[j]) > .20:
                        kind = "source-transition-review"
                if not kind and abs(h[i+1]-h[i])/(s[i+1]-s[i]) > .15:
                    kind = "steep-profile-review"
            interval.append(kind or ("county" if "county" in source[i:i+2] else "d24"))
        spans, cohorts, withheld = [], [], []
        start = 0
        for kind, iterator in itertools.groupby(interval):
            end = start + sum(1 for _ in iterator)
            if kind not in sources_cm:
                a, b = (int(round(100*s[i])) for i in (start, end))
                withheld.append([a, b, kind])
                holds[kind] = holds.get(kind, 0) + (b-a)
            else:
                controls, errs = profile(s[start:end+1], h[start:end+1])
                errors.extend(errs)
                heights.extend(h[start:end+1])
                for at, node, j in ((start, road["from"], 0), (end, road["to"], -1)):
                    if (j == 0 and at != 0) or (j == -1 and at != len(s)-1):
                        continue
                    icm = controls[j][1]
                    if node in node_z and node_z[node] != icm:
                        raise ValueError(f"Disagreeing endpoint heights at shared source node {node}.")
                    node_z[node] = icm
                    node_uses[node] = node_uses.get(node,0) + 1
                sources_cm[kind] += controls[-1][0]-controls[0][0]
                cohorts.append(kind)
                spans.append(controls)
            start = end
        edges[str(road["tlid"])] = {"lengthCm": int(round(100*s[-1])), "spans":spans, "cohorts":cohorts, "holds":withheld}
    if not len(errors):
        raise ValueError("No eligible measured surface on the input network.")
    length = sum(v["lengthCm"] for v in edges.values())
    max_error = max(errors)
    if max_error > .09:
        raise ValueError(f"Unexpected approximation error {max_error:.3f} m")
    stats = {
        "edges": len(roads), "eligibleEdgesWithGrade": sum(bool(e["spans"]) for e in edges.values()),
        "matchingSharedGroundNodes":sum(n>=2 for n in node_uses.values()),
        "sharedOrTerminalSurfaceNodes":len(node_z), "networkKm":round(length/100000,3),
        "surfaceCandidateKm":round((length-sum(holds.values()))/100000,3),
        "heldKmByReason":{k:round(v/100000,3) for k,v in sorted(holds.items())},
        "surfaceKmBySource":{k:round(v/100000,3) for k,v in sources_cm.items()},
        "countyOverlapStations":len(overlap),
        "countyOverlapAbsP95M":round(float(np.percentile(mismatch,95)),3) if len(overlap) else None,
        "countyOverlapAbsMaxM":round(float(max(mismatch)),3) if len(overlap) else None,
        "countyCacheTiles":len(legacy_tiles),"demTiles":len(tiles),"rawReferenceStations":len(errors),
        "heightControls":sum(len(span) for e in edges.values() for span in e["spans"]),
        "minNavd88M":round(float(min(heights)),2),"maxNavd88M":round(float(max(heights)),2),
        "fitToDemP95M":round(float(np.percentile(errors,95)),4),
        "fitToDemMaxM":round(float(max_error),4),
    }
    return {
        "version":1, "reference":{"horizontal":"EPSG:6340","vertical":"EPSG:5703",
        "geoid":"See source and per-span cohorts","gameOriginEastNorthM":list(ORIGIN),
        "axes":"game x=east, z=south, y=up; game zero NAVD88 tie supplied separately",
        "station":"plan length in source coordinate order, centimetres","height":"NAVD88 centimetres"},
        "source":{"metadata":METADATA,"tilesBaseUrl":DEM_ROOT,"tilesSha256":tiles,
        "geoid":"GEOID18",
        "county":{"metadata":county.SERVICE,"credit":"SANDAG, FEMA, County of San Diego",
            "years":"2014–2017 merged DEM","horizontal":"EPSG:6426","vertical":"EPSG:6360",
            "footM":"1200 / 3937","sampleSpacingFeet":2.5,
            "geoid":"source-year models identified in county metadata",
            "tilesSha256":legacy_tiles},
        "transitionReviewToleranceM":.20,"slopeReviewFraction":.15,
        "sampleMaxStepM":STEP_M,"sourceResolutionM":.5,
        "inventory":INVENTORY,"structureReviewRadiusM":STRUCTURE_REVIEW_RADIUS_M,
        "structureReviewPointsEPSG6340":STRUCTURES,
        "interpretation":"Classified bare earth under mapped centerlines; measured surface candidates. "
                         "Road decks, ramps and uncertain crossings are held for independent evidence."},
        "statistics":stats,"edges":edges}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("network", type=Path)
    p.add_argument("cache", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--fetch", action="store_true", help="fetch required public tiles into local cache")
    p.add_argument("--check-pins", type=Path, help="require matching grid and each used tile digest")
    args = p.parse_args()
    pins = json.loads(args.check_pins.read_text()) if args.check_pins else None
    grid_sha = sha256(args.network)
    if pins and pins["source"]["networkSha256"] != grid_sha:
        raise ValueError("The station geometry input differs from the pinned version.")
    args.cache.mkdir(parents=True, exist_ok=True)
    result = generate(json.loads(args.network.read_text()), args.cache, args.fetch,
                      pins["source"] if pins else None)
    result["source"]["networkSha256"] = grid_sha
    if pins and (result["source"]["tilesSha256"] != pins["source"]["tilesSha256"] or
                 result["source"]["county"]["tilesSha256"] != pins["source"]["county"]["tilesSha256"]):
        raise ValueError("The set of source tiles differs from the pinned version.")
    with tempfile.NamedTemporaryFile(dir=args.output.parent, mode="w", delete=False) as f:
        temp = Path(f.name)
        json.dump(result, f, separators=(",", ":"), allow_nan=False)
        f.write("\n")
    temp.replace(args.output)
    print(json.dumps(result["statistics"], indent=2))


if __name__ == "__main__":
    main()
