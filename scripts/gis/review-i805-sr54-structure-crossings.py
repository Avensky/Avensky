#!/usr/bin/env python3
"""Private I-805/SR-54 two-tile crossing observations, never road geometry.

The shared tile boundary is a sampling boundary, not a road/terrain
surface join. Classified top returns cannot establish a physical clearance.
"""
import argparse
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import subprocess

import numpy as np
import shapely as S
from shapely.geometry import LineString, Point, box, shape

spec = importlib.util.spec_from_file_location(
    "crossing", Path(__file__).with_name("review-sweetwater-structure-crossing.py"))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
W, P, T = C.W, C.P, C.T
NAMES = tuple(C.I805_METADATA)
CLASSES = (2, 9, 17)
# Pins are for actual privately read, length-checked LAZ bytes.
TILE_SHA = {
    "11SMS492613": "a663cd2bffa1852de4049bddf639d2e2a37da60e20c79f65b5e35df5b1ea8cde",
    "11SMS493613": "efe5e0bf3c755235eb48f6a6c71e20f0aed2ae77a71593983f59010f01e9feeb",
}
GRID_REAL_M = .01  # checked against native LAS header and offsets
STRIP_REAL_M = 2.
BIN_REAL_M = 2.
MAIN = ("I-805 NB", "I-805 SB", "SR-54 EB", "SR-54 WB")
ROOT = C.ROOT


def native_transforms():
    import pyproj
    return tuple(pyproj.Transformer.from_crs(a, b, always_xy=True,
                 allow_ballpark=False, only_best=True) for a, b in ((4326, 6340), (6340, 4326)))


def index_polygons(index, centers):
    for ext, digest in C.INDEX_HASHES.items():
        C.checked(index/(C.INDEX_STEM+"."+ext), digest)
    lo = centers.min(axis=0)-C.RADIUS_REAL_M
    hi = centers.max(axis=0)+C.RADIUS_REAL_M
    cmd = ["ogr2ogr", "-f", "GeoJSON", "-spat", *map(str, (*lo, *hi)), "-dim", "XY",
           "/vsistdout/", str(index/(C.INDEX_STEM+".shp"))]
    raw = json.loads(subprocess.check_output(cmd))
    receipt = C.index_coverage(raw, centers, NAMES)
    return receipt, {r["properties"]["Tile_Name"]: shape(r["geometry"]) for r in raw["features"]}


def vertical_seam(west, east):
    """Only the reviewed west/east rectangular cells; reject changed footprints."""
    line = west.boundary.intersection(east.boundary)
    if (not west.equals(box(*west.bounds)) or not east.equals(box(*east.bounds)) or
            west.intersection(east).area != 0 or line.geom_type != "LineString" or line.is_empty):
        raise ValueError("Expected adjacent, nonoverlapping native rectangular index cells")
    x0, y0, x1, y1 = line.bounds
    if (x0 != x1 or y1 <= y0 or west.bounds[2] != x0 or east.bounds[0] != x0 or
            abs(x0-np.rint(x0/GRID_REAL_M)*GRID_REAL_M) > 1e-6):
        raise ValueError("Expected a vertical west/east shared boundary")
    if abs(line.length-(y1-y0)) > 1e-8:
        raise ValueError("Invalid shared boundary")
    return x0, y0, y1


def complete_seam_bins(centers, seam):
    """2 x 4 real-m rectangles inside one full locator circle on the seam."""
    x, y0, y1 = seam
    keys = np.arange(int(np.ceil(y0/BIN_REAL_M)), int(np.floor(y1/BIN_REAL_M)))
    yl = keys*BIN_REAL_M
    corners = np.stack((np.tile([x-STRIP_REAL_M, x+STRIP_REAL_M], (len(keys), 2)),
                        yl[:, None]+np.array([0., 0., BIN_REAL_M, BIN_REAL_M])), axis=-1)
    good = (np.linalg.norm(corners[:, None, :, :]-centers[None, :, None, :],
                           axis=-1) <= C.RADIUS_REAL_M).all(axis=2).any(axis=1)
    return keys[good]


def quantized(points):
    if points.ndim != 2 or points.shape[1] != 3 or not np.isfinite(points).all():
        raise ValueError("Invalid native XYZ")
    keys = np.rint(points/GRID_REAL_M).astype(np.int64)
    if not np.allclose(keys*GRID_REAL_M, points, atol=1e-6, rtol=0):
        raise ValueError("Points are not on the reviewed native centimetre grid")
    return keys


def combine_observations(west, east):
    """Spatial samples only: same class/quantized XYZ counted once.

    This is not a determination of whether LAS pulses or point records
    are identical. Preserve different-height observations at the same XY.
    """
    a, b = (np.unique(quantized(p), axis=0) for p in (west, east))
    both = np.concatenate((a, b))
    union, repeats = np.unique(both, axis=0, return_counts=True)
    # A shared XY with different Z sets is neither a same-return
    # duplicate nor evidence of a seam height error.
    xy, cell = np.unique(both[:, :2], axis=0, return_inverse=True)
    wa = np.bincount(cell[:len(a)], minlength=len(xy))
    eb = np.bincount(cell[len(a):], minlength=len(xy))
    shared_xy = (wa > 0) & (eb > 0)
    # Counts at each XY from union of distinct XYZ; both identical sets
    # exactly when union size equals each individual set's size.
    uxy, ucount = np.unique(union[:, :2], axis=0, return_counts=True)
    if not np.array_equal(uxy, xy):
        raise ValueError("Spatial sample key reconciliation failed")
    return union*GRID_REAL_M, {
        "rawInWest": len(west), "rawInEast": len(east),
        "distinctXYZInWest": len(a), "distinctXYZInEast": len(b),
        "withinWestRepeatedXYZ": len(west)-len(a),
        "withinEastRepeatedXYZ": len(east)-len(b),
        "distinctXYZPresentInBoth": int((repeats == 2).sum()),
        "distinctXYPresentInBoth": int(shared_xy.sum()),
        "sharedXYWithDifferentZSets": int((shared_xy & ((ucount != wa) | (ucount != eb))).sum()),
        "distinctXYZInUnion": len(union),
        "spatialCoincidenceNotPulseIdentity": True,
    }


def side_bin_heights(points, seam, keys, west):
    x, _, _ = seam
    # Nominal index boundary floats can lie several nm from an exact
    # centimetre; compare in quantized native coordinates.
    ix = np.rint(x/GRID_REAL_M)*GRID_REAL_M
    side = ((points[:, 0] >= ix-STRIP_REAL_M) & (points[:, 0] < ix)) if west else (
        (points[:, 0] >= ix) & (points[:, 0] < ix+STRIP_REAL_M))
    q = points[side]
    key = np.floor(q[:, 1]/BIN_REAL_M).astype(np.int64)
    rows = {int(k): q[key == k, 2] for k in keys if (key == k).any()}
    return rows


def seam_observations(west, east, seam, keys):
    # Use distinct spatial observations per tile and class, original tile
    # ownership plus correct side. No averaged or stitched road/DEM surface.
    p, q = (np.unique(quantized(a), axis=0)*GRID_REAL_M for a in (west, east))
    a = side_bin_heights(p, seam, keys, True)
    b = side_bin_heights(q, seam, keys, False)
    paired = sorted(a.keys() & b.keys())
    diffs = [float(np.median(b[k])-np.median(a[k])) for k in paired]
    spreads = [float(np.ptp(np.concatenate((a[k], b[k])))) for k in paired]
    return {
        "fullyInsideProbeBins": len(keys), "westOnlyBins": len(a.keys()-b.keys()),
        "eastOnlyBins": len(b.keys()-a.keys()),
        "pairedBins": len(paired), "neitherBins": len(keys)-len(a.keys()|b.keys()),
        "westSpatialSamplesInBins": sum(map(len, a.values())),
        "eastSpatialSamplesInBins": sum(map(len, b.values())),
        "eastMinusWestBinMedianNAVD88RealM": C.quantiles(diffs),
        "pairedBinCombinedSpanRealM": C.quantiles(spreads),
        "sampleDifferencesNotExactSeamMismatchOrClearance": True,
    }


def read_tile(tile, polygon, centers):
    import laspy
    raw, withheld, synthetic = Counter(), Counter(), Counter()
    coverage, owned = set(), set()
    flags_overlap = 0
    local_good, local_beyond = 0, 0
    selected = defaultdict(list)
    with laspy.open(tile) as reader:
        header = T.check_header(reader.header)
        if (header["pointFormat"] != 6 or not np.allclose(reader.header.scales, GRID_REAL_M, atol=1e-10, rtol=0)
                or not np.isfinite(reader.header.offsets).all()
                or not np.allclose(reader.header.offsets/GRID_REAL_M,
                                   np.rint(reader.header.offsets/GRID_REAL_M), atol=1e-6, rtol=0)):
            raise ValueError("Unexpected native quantization or point schema")
        mins, maxs = reader.header.mins, reader.header.maxs
        actual = box(*mins[:2], *maxs[:2])
        if actual.is_empty or not actual.is_valid or actual.area <= 0:
            raise ValueError("Invalid header bounds")
        for block in reader.chunk_iterator(500000):
            cl = np.asarray(block.classification)
            w, s = (np.asarray(v, dtype=bool) for v in (block.withheld, block.synthetic))
            flags_overlap += int(np.asarray(block.overlap, dtype=bool).sum())
            raw.update(T.count_classes(cl))
            withheld.update(T.count_classes(cl[w]))
            synthetic.update(T.count_classes(cl[s]))
            x, y, z = (np.asarray(v) for v in (block.x, block.y, block.z))
            inside = np.logical_or.reduce([(x-c[0])**2+(y-c[1])**2<=C.RADIUS_REAL_M**2 for c in centers])
            keep = inside & ~(w | s)
            xyz = np.column_stack((x[keep], y[keep], z[keep]))
            quantized(xyz)
            local_good += len(xyz)
            # Use a micrometre buffer only for index-coordinate floating
            # error (not an assertion of point/survey error tolerance).
            own = S.covers(polygon.buffer(1e-6), S.points(xyz[:, 0], xyz[:, 1]))
            local_beyond += int((~own).sum())
            cells = np.floor(xyz[:, :2]/C.COVERAGE_CELL_REAL_M).astype(np.int64)
            coverage.update(map(tuple, np.unique(cells, axis=0)))
            owned.update(map(tuple, np.unique(cells[own], axis=0)))
            for k in CLASSES:
                vals = xyz[cl[keep] == k]
                if len(vals):
                    selected[k].append(vals)
    if sum(raw.values()) != header["pointCount"]:
        raise ValueError("LAS decoded point count differs from header")
    return ({
        "header": header, "allClassCounts": dict(sorted(raw.items())),
        "withheld": dict(sorted(withheld.items())), "synthetic": dict(sorted(synthetic.items())),
        "overlapFlagCount": flags_overlap, "localGoodReturns": local_good,
        "localGoodOutsideNominalTileIndex": local_beyond,
        "headerXYAreaOutsideOwnIndexRealM2": actual.difference(polygon).area,
        "indexXYAreaOutsideHeaderRealM2": polygon.difference(actual).area,
    }, {k: np.concatenate(selected[k]) if selected[k] else np.empty((0, 3)) for k in CLASSES},
        actual, coverage, owned)


def to_game(points, frame, backward):
    lon, lat = backward.transform(points[:, 0], points[:, 1])
    ll = np.column_stack((lon, lat))
    return np.column_stack((frame.project(ll), points[:, 2], ll))


def directed_paths(freeway, source, tool, roads, frame, extent):
    """Reconcile exact directed IDs from published source paths, not XY snaps."""
    C.checked(freeway, C.FREEWAY_SHA)
    d = P.load(freeway)
    if d["frame"] != frame or d["activation"] != "inactive":
        raise ValueError("Changed published freeway source frame")
    ft = P.module(tool, W.FREEWAY_TOOL_SHA)
    if set(d["sourceSHA256"]) != set(ft.FILES):
        raise ValueError("Changed freeway source schema")
    for name, digest in d["sourceSHA256"].items():
        C.checked(source/name, digest)
    edges, _, _ = ft.source_edges([(name, P.load(source/name)) for name in ft.FILES], frame)
    by_key = {(e.id, e.u, e.v): e for e in edges}
    fresh = {r["props"]["roadsegid"]: r for r in roads}
    if len(fresh) != len(roads):
        raise ValueError("Duplicate fresh transport identity")
    def local(records):
        found = {}
        for record in records:
            for e in W.route_edges(record, by_key):
                if LineString(e.points).intersects(extent):
                    found[e.id, e.u, e.v] = e
        matched = sum(W.fresh_edge_matches(e, fresh) for e in found.values())
        if matched != len(found):
            raise ValueError("Local source edge has changed")
        line = W.centerline_edges(list(found.values()), extent)
        return {"uniqueLocalDirectedEdges": len(found), "matchedFreshEdges": matched,
                "localCenterlineGameM": line.length,
                "relativeLevelChangingLocalEdges": sum(e.u[1] != e.v[1] for e in found.values()),
                "physicalDeckProfileVerified": False}, line, set(found)
    result, lines = {}, {}
    ramp_keys = Counter()
    for name in MAIN:
        result[name], lines[name], _ = local(d["corridors"][name])
        if not result[name]["uniqueLocalDirectedEdges"]:
            raise ValueError("Local mainline reference missing")
    for name, record in d["rampMovements"].items():
        if "I-805 " not in name or "SR-54 " not in name:
            continue
        if record is None:
            result[name] = {"status": "held-no-published-directed-path"}
        else:
            result[name], lines[name], seen = local([record])
            ramp_keys.update(seen)
            result[name]["status"] = ("source-path-only-held" if result[name]["uniqueLocalDirectedEdges"]
                                      else "published-path-outside-local-extent")
    return result, lines, {"rampPathLocalDirectedEdgeOccurrences": sum(ramp_keys.values()),
                           "rampDistinctLocalDirectedEdges": len(ramp_keys),
                           "rampLocalDirectedEdgesSharedByMultipleMovements": sum(n > 1 for n in ramp_keys.values())}


def hydro_local_receipt(hydro, extent):
    """Do not reinterpret mapped river centerlines as water polygons."""
    return {"primaryPolygonAreaGameM2": hydro.primary.intersection(extent).area,
            "legacyMarshAreaGameM2": hydro.legacy_marsh.intersection(extent).area,
            "legacyNonmarshAreaGameM2": hydro.legacy_nonmarsh.intersection(extent).area,
            "primaryFlowlineLengthGameM": hydro.primary_flow.intersection(extent).length,
            "legacyFlowlineLengthGameM": hydro.legacy_flow.intersection(extent).length,
            "noWaterWidthDepthOrStageInferredFromFlowline": True}


def plot(out, points, groups, inventory, frame, hydro, extent, seam_game):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axs = plt.subplots(1, 3, figsize=(17, 6.4), layout="constrained")
    h = np.concatenate([p[:, 2] for p in points.values()])
    if not len(h):
        raise ValueError("No local class observations")
    for ax, k, title in zip(axs, CLASSES, ("Ground class 2", "Water class 9", "Bridge-deck class 17")):
        p = points[k]
        if len(p):
            artist = ax.scatter(p[:, 0], p[:, 1], c=p[:, 2], s=1.7, cmap="terrain",
                                vmin=h.min(), vmax=h.max(), rasterized=True)
            fig.colorbar(artist, ax=ax, shrink=.60, label="NAVD88 real m")
        C.draw_lines(ax, hydro.primary.boundary, extent, color="#2196dc", lw=1.)
        C.draw_lines(ax, hydro.legacy_marsh.boundary, extent, color="#008464", lw=1, ls="--")
        C.draw_lines(ax, hydro.legacy_flow, extent, color="#1948a0", lw=1.8, ls=":")
        C.draw_lines(ax, hydro.primary_flow, extent, color="#18a7cf", lw=1.2, ls="--")
        if k == 9 and not len(p):
            ax.text(.5, .06, "No class 9 in probe union;\nnot a dry-bed finding",
                    transform=ax.transAxes, ha="center", va="bottom", fontsize=9,
                    bbox={"facecolor": "white", "alpha": .94, "edgecolor": "none"})
        for key, g in groups.items():
            C.draw_lines(ax, g, extent, color="#6d26bb" if key[0]=="bikeway" else "#222222", lw=.65, alpha=.75)
        C.draw_lines(ax, seam_game, extent, color="#ea3660", lw=1.5, ls="--")
        for i, (fac, rec) in enumerate(sorted(inventory.items()), 1):
            x, z = frame.project(rec["lonlat"])
            ax.scatter(x, z, marker="x", s=45, c="#d00040", zorder=5)
            ax.annotate(str(i), (x, z), fontsize=8, xytext=(3, 4), textcoords="offset points")
        ax.set(xlim=(extent.bounds[0], extent.bounds[2]), ylim=(extent.bounds[3], extent.bounds[1]),
               aspect="equal", title=f"{title}\n{len(p):,} distinct XYZ observations", xlabel="Game X", ylabel="Game Z")
    fig.suptitle("I-805 / SR-54 · private observations only · tile seam pink, roads black, bikeways purple,"
                 " hydrographic references blue")
    fig.supxlabel("Locators: 1 I-805/SR-54 separation · 2 I-805 SB river · 3 N805-E54 river · "
                  "4 N805-W54 separation · 5 S805-E54 separation", fontsize=9)
    fig.savefig(out, dpi=160)
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for k in ("frame", "elevation-tool", "freeway", "freeway-source", "freeway-tool", "dem",
              "m8-sources", "prior-sources", "tile-index", "tiles", "output"):
        ap.add_argument("--"+k, required=True, type=Path)
    a = ap.parse_args()
    out = a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(getattr(a, k).resolve().is_relative_to(ROOT) for k in
            ("dem", "m8_sources", "prior_sources", "tile_index", "tiles", "freeway", "freeway_source")):
        ap.error("New private output and private evidence outside checkout required")
    for path, digest in (
            (a.frame, C.FRAME_SHA), (a.prior_sources/"bridge-private.geojson", C.BRIDGES_SHA),
            (a.prior_sources/"bridge-layer.json", C.BRIDGE_META_SHA),
            (a.dem/"terrain.tif", W.M.DEM_SHA), (a.dem/"source-catalog.json", W.M.DEM_CATALOG_SHA),
            (a.dem/"noaa-datum.json", W.M.NOAA_DATUM_SHA),
            (ROOT/"frontend/src/worldBuilder/generation/roadScale.mjs", W.ROAD_SCALE_SHA)):
        C.checked(path, digest)
    hashes = dict(W.INPUT_HASHES, **C.RECOVERED_METADATA)
    for name, digest in hashes.items():
        C.checked(a.m8_sources/name, digest)
    et = P.module(a.elevation_tool, P.ELEVATION_TOOL_SHA)
    f = P.load(a.frame)
    frame, terrain = et.Frame(f), et.Terrain(a.dem)
    if terrain.noaa["mslM"] != .765 or frame.horizontal != C.SCALE or frame.vertical != C.SCALE:
        raise ValueError("Datum or frame changed")
    inventory = C.choose_i805_inventory(P.load(a.prior_sources/"bridge-private.geojson"))
    metadata = C.next_metadata(a.tile_index)
    for name in NAMES:
        path = a.tiles/(name+".laz")
        if path.stat().st_size != metadata[name]["expectedBytes"]:
            raise ValueError("Incomplete point cloud")
        C.checked(path, TILE_SHA[name])
    forward, backward = native_transforms()
    centers = np.asarray([forward.transform(*v["lonlat"]) for v in inventory.values()])
    index, polygons = index_polygons(a.tile_index, centers)
    seam = vertical_seam(*(polygons[k] for k in NAMES))
    keys = complete_seam_bins(centers, seam)
    if not len(keys):
        raise ValueError("No complete probe band crosses the tile seam")
    local = [read_tile(a.tiles/(name+".laz"), polygons[name], centers) for name in NAMES]
    report, raw, actual, coverage, owned = zip(*local)
    full = C.circle_coverage_cells(centers)
    # Header extents are not point/surface coverage; measure missing area
    # against the verified index-covered probe squares explicitly.
    squares = S.union_all([box(*(c-C.RADIUS_REAL_M), *(c+C.RADIUS_REAL_M)) for c in centers])
    headers = S.union_all(actual)
    seam_data = {
        "indexOverlapAreaRealM2": polygons[NAMES[0]].intersection(polygons[NAMES[1]]).area,
        "indexSharedBoundaryRealM": seam[2]-seam[1],
        "headerOverlapAreaRealM2": actual[0].intersection(actual[1]).area,
        "probeBoundingSquaresOutsideHeaderExtentRealM2": squares.difference(headers).area,
        "full10RealMProbeInteriorCells": len(full),
        "interiorCellsWithAnyGoodReturn": len(full & set.union(*coverage)),
        "interiorCellsWithAnyOwnIndexGoodReturn": len(full & set.union(*owned)),
        "fullyInsideProbeStripBins": len(keys),
        "stripWidthEachSideRealM": STRIP_REAL_M, "binLengthRealM": BIN_REAL_M,
        "coverageIsNotSurfaceEvidence": True, "classes": {},
    }
    points, native_points = {}, {}
    for k in CLASSES:
        p, coincident = combine_observations(raw[0][k], raw[1][k])
        seam_data["classes"][str(k)] = {
            **coincident, **seam_observations(raw[0][k], raw[1][k], seam, keys)}
        native_points[k] = p
        points[k] = to_game(p, frame, backward)
    study_cfg = P.load(a.m8_sources/"scope.json")
    study = box(*study_cfg["studyXZ"])
    padded = study.buffer(W.A.PADDING, join_style=2)
    envelope = W.A.envelope(study_cfg, f)
    sensitivity, datum = W.reconcile_datum(a.m8_sources, study_cfg, frame, 1.486)
    hydro = W.Hydro({k: W.checked_hydro(a.m8_sources, k, frame, padded, envelope) for k in W.A.LAYERS}, study)
    def tload(k):
        return P.load(a.m8_sources/"transport"/k)
    if any(tload(k+"-query.json")["envelope"] != envelope for k in ("roads", "bike")):
        raise ValueError("Transport source envelope changed")
    roads = W.M.U.paths(tload("roads-private.geojson"), frame, tload("roads-layer.json"), tload("roads-query.json"))
    bikes = W.N.bikeways(tload("bike-private.geojson"), tload("bike-layer.json"), tload("bike-query.json"), frame)
    locs = np.asarray([frame.project(r["lonlat"]) for r in inventory.values()])
    ext = box(*(locs.min(axis=0)-C.RADIUS_REAL_M*C.SCALE-2), *(locs.max(axis=0)+C.RADIUS_REAL_M*C.SCALE+2))
    if not study.covers(ext):
        raise ValueError("Crossing outside complete transport review")
    groups = C.nearby_groups(roads, bikes, ext)
    directed, lines, ramp_edge_counts = directed_paths(a.freeway, a.freeway_source, a.freeway_tool, roads, f, ext)
    # Each locator may be close to unrelated paths or another deck. List
    # the two nearest published local paths and the gap, no association.
    named_river = W.union([(p, g) for p, g in hydro.layers["flow"]
                           if p.get("gnisidlabel") == "Sweetwater River"])
    if named_river.is_empty:
        raise ValueError("Missing named primary river reference")
    locdiag = {}
    for (fac, rec), native_center in zip(inventory.items(), centers):
        c = Point(frame.project(rec["lonlat"]))
        dist = sorted((g.distance(c)/C.SCALE, name) for name, g in lines.items() if not g.is_empty)
        if len(dist) < 2:
            raise ValueError("Insufficient competing directed paths")
        probe = {}
        for k, native in native_points.items():
            mask = np.sum((native[:, :2]-native_center)**2, axis=1) <= C.RADIUS_REAL_M**2
            p = points[k][mask]
            probe[str(k)] = {"distinctXYZCount": len(p), "NAVD88RealM": C.quantiles(p[:, 2]),
                             "oneRealMVerticalSpread": C.vertical_span_cells(p)}
        locdiag[fac] = {"nearestPublishedReferences": [{"name": name, "realM": d} for d, name in dist[:2]],
                        "nearestGapRealM": dist[1][0]-dist[0][0],
                        "publishedPathsMayShareReferenceEdges": True,
                        "namedRiverFlowlineDistanceRealM": named_river.distance(c)/C.SCALE,
                        "locatorNeighborhoodObservationsNotAttributedToFacility": probe,
                        "neighborhoodCountsNotAdditive": True,
                        "locatorToRoadAssociationVerified": False}
    for name, line in lines.items():
        directed[name].update(hydro.road_metrics(line))
    obs = {str(k): C.observation_receipt(p, groups, terrain, hydro) for k, p in points.items()}
    native_seam = np.column_stack((np.full(101, seam[0]), np.linspace(seam[1], seam[2], 101)))
    lon, lat = backward.transform(native_seam[:, 0], native_seam[:, 1])
    seam_game = LineString(frame.project(np.column_stack((lon, lat))))
    index["metadata"] = {n: {**metadata[n], "tileSha256": TILE_SHA[n], "pointCloudDecoded": True} for n in NAMES}
    summary = {
        "activation": "inactive", "installed": False, "roadGeometryEmitted": False,
        "deckAssociationVerified": False, "physicalClearanceVerified": False,
        "soffitObserved": False, "physicalStructureScaleInferred": False,
        "sourceHashes": hashes, "tileIndexHashes": C.INDEX_HASHES, "index": index,
        "decoded": dict(zip(NAMES, report)), "seam": seam_data,
        "horizontalScale": C.SCALE, "naturalVerticalScale": C.SCALE,
        "nominalFourLaneWidthGameM": W.ROAD_WIDTH, "nominalSixLaneWidthGameM": W.SIX_LANE_WIDTH,
        "localDatum": terrain.noaa, "localVDatumProbes": datum, "landDatumScreenNAVD88RealM": sensitivity,
        "nativeToWgsOperation": backward.description, "wgsToNativeOperation": forward.description,
        "nominalHorizontalAccuracyRealM": [forward.accuracy, backward.accuracy],
        "localDirectedPaths": directed, "localRampEdgeCounts": ramp_edge_counts, "inventory": locdiag,
        "sourceHydroLocalExtent": hydro_local_receipt(hydro, ext),
        "competingReferenceGroups": len(groups), "observations": obs,
        "radiusRealM": C.RADIUS_REAL_M, "proximityRealM": C.PROBE_REAL_M,
        "proximitySeparationHeuristicRealM": C.SEPARATION_REAL_M,
    }
    out.mkdir(mode=0o700, parents=True)
    plot(out/"private-i805-sr54.png", points, groups, inventory, frame, hydro, ext, seam_game)
    summary["plotSha256"] = P.sha(out/"private-i805-sr54.png")
    (out/"summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False)+"\n")
    print(json.dumps(summary, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
