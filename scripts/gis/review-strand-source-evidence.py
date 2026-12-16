#!/usr/bin/env python3
"""Private NOAA shoreline / VDatum / bridge locator cross-check.

Do not use a line proximity, NWI inventory, or bridge points to approve a
road, water surface, or deck. All rows and geometry stay outside checkout.
"""
import argparse
from collections import Counter, defaultdict
import importlib.util
import json
import math
from pathlib import Path
import sys
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
M2 = "51322f52fc6c99e2eee9f035f398d12cde3cdc4047e3662cdd9132076e08fff0"
INTERVALS = "f088a99177645a3573b15125e24442942d66205446424a63db4e095bb1f9cef9"
CROP = (-117.30, 32.57, -117.05, 32.77)
LOCATOR_RADIUS = 20.0  # game metres; proximity only, not a bridge footprint
PROBES = {"station": (-117.173, 32.7144), "pacific": (-117.20, 32.65),
          "bay": (-117.14, 32.65), "ib": (-117.14, 32.58)}
STATIONS = ("9410170", "9410120", "9410135", "9410155")


def width_module():
    p = Path(__file__).with_name("review-strand-width-envelope.py")
    spec = importlib.util.spec_from_file_location("review_width", p)
    m = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = m
    spec.loader.exec_module(m)
    return m


W = width_module()
P = W.parent_module()


def finite(v):
    x = float(v)
    if not math.isfinite(x):
        raise ValueError("Non-finite source value")
    return x


def line_parts(g):
    if g["type"] == "LineString":
        lines = [g["coordinates"]]
    elif g["type"] == "MultiLineString":
        lines = g["coordinates"]
    else:
        raise ValueError("Unexpected shoreline geometry")
    rows = [np.asarray(p, dtype=float) for p in lines]
    if not rows or any(x.ndim != 2 or x.shape[1] != 2 or len(x) < 2 or
                       not np.isfinite(x).all() for x in rows):
        raise ValueError("Malformed shoreline polyline")
    return rows


def shore_class(attr):
    if attr == "Natural.Mean High Water":
        return "explicit-mhw"
    if attr == "Natural.Mean High Water.Approximate":
        return "approximate-mhw"
    if attr == "Natural.Apparent.Marsh Or Swamp":
        return "apparent-marsh"
    if attr.startswith(("Man-made.", "Jetty.", "Groin.", "Breakwater.")):
        return "man-made"
    return "other"


def build_lines(native, converted, frame, limit):
    source_crs = native.get("crs", {}).get("properties", {}).get("name")
    if source_crs != "urn:ogc:def:crs:EPSG::4269" or "crs" in converted:
        raise ValueError("Require native NAD83 and RFC7946 WGS84 extracts")
    before, after = native["features"], converted["features"]
    if not before or len(before) != len(after):
        raise ValueError("Transform lost shoreline features")
    edges, accuracies, categories, ids = [], [], [], []
    shift = 0.
    props = []
    for i, (a, b) in enumerate(zip(before, after)):
        attrs = a["properties"]
        if attrs != b["properties"] or not attrs["DAT_SET_CR"] or not attrs["SRC_DATE"]:
            raise ValueError("Source attribution missing/changed")
        acc = finite(attrs["HOR_ACC"])
        if acc <= 0:
            raise ValueError("Unknown reported horizontal accuracy")
        props.append(attrs)
        old, new = line_parts(a["geometry"]), line_parts(b["geometry"])
        if len(old) != len(new):
            raise ValueError("Transform changed line parts")
        for x, y in zip(old, new):
            if x.shape != y.shape:
                raise ValueError("Transform changed vertex count")
            projected = frame.project(y)
            shift = max(shift, float(np.linalg.norm(frame.project(x)-projected, axis=1).max()))
            for start, end in zip(projected, projected[1:]):
                edges.append((start, end))
                accuracies.append(acc * .125)
                categories.append(shore_class(attrs["ATTRIBUTE"]))
                ids.append(i)
    meta = {"features": len(props), "edges": len(edges),
            "sourceClasses": dict(Counter(shore_class(x["ATTRIBUTE"]) for x in props)),
            "reportedHorizontalAccuracyRealM": [min(accuracies)/.125, max(accuracies)/.125],
            "sourceDates": [min(x["SRC_DATE"] for x in props), max(x["SRC_DATE"] for x in props)],
            "missingSourceId": sum(not x.get("SOURCE_ID") for x in props),
            "missingSourceCitationField": sum(not x.get("SRC_CITA") for x in props),
            "sourceCredit": dict(Counter(x["DAT_SET_CR"] for x in props)),
            "maxNominalTransformShiftGameM": shift}
    return AttributedLines(edges, accuracies, categories, ids, limit), meta


class AttributedLines(W.Boundaries):
    def __init__(self, edges, accuracy, classes, feature_ids, limit):
        super().__init__(edges, limit)
        self.accuracy = np.asarray(accuracy)
        self.classes = np.asarray(classes)
        self.feature_ids = np.asarray(feature_ids)

    def proximity(self, a, b, radius, margin):
        # Include every complete line segment whose bounding box can reach the
        # expanded query. Source-reported accuracy is a sensitivity, NOT a bound.
        lo, hi = np.minimum(a, b)-self.limit, np.maximum(a, b)+self.limit
        key = tuple(np.floor(np.concatenate((lo, hi))/32.).astype(int))
        if key not in self.cache:
            x0, z0, x1, z1 = key
            self.cache[key] = np.flatnonzero(np.all(self.lo <= (np.array([x1,z1])+1)*32,axis=1) &
                                             np.all(self.hi >= np.array([x0,z0])*32,axis=1))
        idx = self.cache[key]
        if not len(idx):
            return self.limit, set(), set(), set(), set()
        d = W.segment_distance(a,b,self.a[idx],self.b[idx])
        raw = d <= radius + W.EPS
        padded = d <= radius + margin + W.EPS
        sensitivity = d <= radius + margin + self.accuracy[idx] + W.EPS
        return (min(self.limit, float(d.min())), set(self.classes[idx[raw]]),
                set(self.classes[idx[padded]]), set(self.classes[idx[sensitivity]]),
                set(int(f) for f in self.feature_ids[idx[sensitivity]]))


def compare(points, rows, coast, lines, frame, margin, limit):
    radius = W.WIDTH/2
    if radius+margin+float(lines.accuracy.max()) >= limit:
        raise ValueError("Search limit does not cover reported accuracy sensitivity")
    # Extract boundary is not a completed coastline; keep it outside the search.
    geo = frame.unproject(np.asarray(points))
    padding = limit/np.abs(frame.factor)
    if (np.any(geo.min(axis=0)-padding <= np.array(CROP[:2])) or
        np.any(geo.max(axis=0)+padding >= np.array(CROP[2:]))):
        raise ValueError("Source query window truncates the proximity search")
    by_class = defaultdict(list)
    for poly in coast["wetlands"]:
        by_class[poly["class"]].append(poly)
    wet = {k:W.Reserved(v,[P.PreparedPolygon(p) for p in v],limit)
           for k,v in by_class.items()}
    output = [{"start": r["start"], "end": r["end"], "reasons": r["reasons"],
               "cuspDistance":limit,"cuspRaw":set(),"cuspPadded":set(),
               "cuspAccuracySensitivity":set(),"cuspFeatureIndices":set(),
               "wetlandRaw":set(),"wetlandPadded":set()} for r in rows]
    starts, ends = {}, {}
    overlay=[]
    for i,start,end,a,b in W.pieces(points,2.):
        starts.setdefault(i,start)
        ends[i]=end
        r=output[i]
        dist,raw,padded,sensitivity,features=lines.proximity(a,b,radius,margin)
        r["cuspDistance"]=min(r["cuspDistance"],dist)
        r["cuspRaw"].update(raw); r["cuspPadded"].update(padded)
        r["cuspAccuracySensitivity"].update(sensitivity);r["cuspFeatureIndices"].update(features)
        # NWI classes independently distinguish actual overlap and margin-only.
        if "wetland-reference" in r["reasons"]:
            for group,reserved in wet.items():
                d=reserved.distance(a,b)
                if d<=radius+W.EPS:r["wetlandRaw"].add(group)
                if d<=radius+margin+W.EPS:r["wetlandPadded"].add(group)
        overlay.append((i,a,b))
    for i,r in enumerate(output):
        if abs(r["start"]-starts[i])>W.EPS or abs(r["end"]-ends[i])>W.EPS:
            raise ValueError("Prior interval station mismatch")
        if "wetland-reference" in r["reasons"]:
            if bool(r["wetlandRaw"]) != (rows[i]["clearances"][2]<=radius+W.EPS) or not r["wetlandPadded"]:
                raise ValueError("Class audit disagrees with prior NWI hold")
        for k,v in r.items():
            if isinstance(v,set):r[k]=sorted(v)
    return output,overlay


def group_summary(rows):
    def metric(test):
        selected=[r for r in rows if test(r)]
        return {"bins":len(selected),"lengthGameM":sum(r["end"]-r["start"] for r in selected)}
    result={"total":metric(lambda r:True),
            "cuspAnyRaw":metric(lambda r:bool(r["cuspRaw"])),
            "cuspAnyPadded":metric(lambda r:bool(r["cuspPadded"])),
            "cuspAnyAccuracySensitivity":metric(lambda r:bool(r["cuspAccuracySensitivity"])),
            "wetlandRaw":metric(lambda r:bool(r["wetlandRaw"])),
            "wetlandMarginOnly":metric(lambda r:bool(r["wetlandPadded"]) and not r["wetlandRaw"]),
            # The two evidence policies are different: NHD land-mask occupancy
            # versus a proximity to a CUSP line, NOT identical boundary tests.
            "priorRawCoastAndCuspRaw":metric(lambda r:"coast-raw" in r["reasons"] and bool(r["cuspRaw"])),
            "priorRawCoastWithoutCuspRaw":metric(lambda r:"coast-raw" in r["reasons"] and not r["cuspRaw"]),
            "cuspRawWithoutPriorRawCoast":metric(lambda r:"coast-raw" not in r["reasons"] and bool(r["cuspRaw"]))}
    for key in ("cuspRaw","cuspPadded","cuspAccuracySensitivity","wetlandRaw","wetlandPadded"):
        classes=sorted({k for r in rows for k in r[key]})
        result[key+"ByClass"]={k:metric(lambda r:k in r[key]) for k in classes}
    return result


def bridge_check(layer,count,before,after,features,overlay,rows,frame):
    if layer["geometryType"]!="esriGeometryPoint" or layer["hasZ"] is not False:
        raise ValueError("Unexpected bridge geometry")
    fs=features["features"]
    ids=[x["properties"]["OBJECTID"] for x in fs]
    if (features.get("exceededTransferLimit") or len(ids)!=len(set(ids)) or
        len(ids)!=count["count"] or any(v["objectIdFieldName"]!="OBJECTID" or
        len(v["objectIds"])!=len(ids) or set(v["objectIds"])!=set(ids) for v in (before,after)) or not ids):
        raise ValueError("Bridge inventory count/IDs incomplete or changed")
    a=np.asarray([s for _,s,_ in overlay]);b=np.asarray([t for _,_,t in overlay])
    near=[]; sr75=0
    for f in fs:
        p,g=f["properties"],f["geometry"]
        if g["type"]!="Point" or len(g["coordinates"])!=2 or not p["BRIDGE"]:
            raise ValueError("Missing bridge locator identity")
        xy=frame.project(np.asarray(g["coordinates"],dtype=float))
        if not np.isfinite(xy).all():raise ValueError("Invalid bridge point")
        if p["RTE"]!="00075":continue
        sr75+=1
        d=W.point_segment(xy,a,b)
        i=int(np.argmin(d))
        if d[i]<=LOCATOR_RADIUS:
            j=overlay[i][0]
            near.append({"inventoryId":p["BRIDGE"],"featureId":p["OBJECTID"],
                         "name":p["NAME"],"distanceGameM":float(d[i]),
                         "nearestBin":j,"nearestBinHeld":bool(rows[j]["reasons"]),
                         "xz":xy.tolist()})
    return {"inventoryRecords":len(fs),"sr75RecordsInQuery":sr75,
            "sr75NearReference":len(near),"nearHeldBin":sum(r["nearestBinHeld"] for r in near),
            "locatorRadiusGameM":LOCATOR_RADIUS,"deckElevationAvailable":False,
            "routeCounts":dict(Counter(f["properties"]["RTE"] for f in fs))},near


def catalog_candidates(doc, xy):
    """Catalogue bounding boxes are candidate coverage, not point/deck coverage."""
    entries=doc["items"]
    if doc["errors"] or doc["total"]<len(entries) or (doc["total"]!=len(entries) and not doc.get("filteredOut")):
        raise ValueError("Unexplained LPC catalogue discrepancy")
    candidates=[]
    for item in entries:
        bb=item["boundingBox"]
        if not item["title"].startswith("USGS Lidar Point Cloud CA_SanDiegoCo_D24 "):
            continue
        if (finite(bb["minX"])<=xy[0]<=finite(bb["maxX"]) and
            finite(bb["minY"])<=xy[1]<=finite(bb["maxY"])):
            if item["format"]!="LAZ" or not item["downloadURL"] or not item["sourceId"] or finite(item["sizeInBytes"])<=0:
                raise ValueError("Incomplete proposed LPC tile metadata")
            candidates.append({k:item[k] for k in ("title","sourceId","sizeInBytes","publicationDate","downloadURL","vendorMetaUrl")})
    return candidates


def lidar_catalog(src,near,frame):
    detail=[]
    for entry in near:
        xy=frame.unproject(entry["xz"])
        doc=P.load(src/f'tnm-lpc-locator-{entry["featureId"]}.json')
        detail.append({"featureId":entry["featureId"],"held":entry["nearestBinHeld"],
                       "totalReported":doc["total"],"returned":len(doc["items"]),
                       "filteredOut":doc.get("filteredOut"),"candidateTiles":catalog_candidates(doc,xy)})
    tiles={t["sourceId"]:t for r in detail for t in r["candidateTiles"]}
    return {"locatorQueries":len(detail),"locatorsWithCurrentProjectBoundingBox":sum(bool(r["candidateTiles"]) for r in detail),
            "heldLocatorsWithCurrentProjectBoundingBox":sum(r["held"] and bool(r["candidateTiles"]) for r in detail),
            "distinctCurrentProjectCandidateTiles":len(tiles),
            "candidateTileBytes":sorted(t["sizeInBytes"] for t in tiles.values()),
            "queriesWithFilteredResults":sum(r["totalReported"]!=r["returned"] for r in detail),
            "downloadedPointClouds":0,"actualClass17PointsInspected":0},detail


def datum_value(response, xy, target):
    expected={"region":"WESTCOAST","s_h_frame":"NAD83_2011","t_h_frame":"IGS14",
              "s_v_frame":"NAVD88","t_v_frame":target,"s_v_unit":"m","t_v_unit":"m",
              "s_coor":"geo","t_coor":"geo","s_v_elevation":"height","t_v_elevation":"height"}
    if "errorCode" in response or any(response.get(k)!=v for k,v in expected.items()):
        raise ValueError("Unsupported/failed VDatum conversion")
    if (finite(response["s_z"])!=0 or
        abs(finite(response["s_x"])-xy[0])>1e-8 or abs(finite(response["s_y"])-xy[1])>1e-8):
        raise ValueError("VDatum source point differs")
    uncertainty=finite(response["uncertainty"])
    if uncertainty<=0:raise ValueError("Invalid model uncertainty")
    out_xy=[finite(response["t_x"]),finite(response["t_y"])]
    if any(abs(p-q)>.001 for p,q in zip(xy,out_xy)):
        raise ValueError("Unexpected transformed horizontal position")
    # NAVD88 zero in the target frame has the opposite sign of target zero in NAVD88.
    return {"heightNAVD88M":-finite(response["t_z"]),"uncertaintyM":uncertainty,
            "targetHorizontal":out_xy,"sourceGeoid":response["s_v_geoid"],
            "targetGeoid":response["t_v_geoid"],"epochIn":response["epoch_in"],
            "epochOut":response["epoch_out"]}


def tide_compare(meta,datums):
    if datums["units"]!="meters" or datums["epoch"]!="1983-2001":
        raise ValueError("Unexpected station unit/epoch")
    d={v["name"]:finite(v["value"]) for v in datums["datums"]}
    if "NAVD88" in d and datums.get("OrthometricDatum")!="NAVD88":
        raise ValueError("Unverified station orthometric datum")
    return {"relativeMhwMinusMslM":d["MHW"]-d["MSL"],
            "mhwNAVD88M":d["MHW"]-d["NAVD88"] if "NAVD88" in d else None,
            "mslNAVD88M":d["MSL"]-d["NAVD88"] if "NAVD88" in d else None,
            "epoch":datums["epoch"],"station":str(meta["id"])}


def tidal_review(src):
    results={}
    for label,xy in PROBES.items():
        results["probe-"+label]={t:datum_value(P.load(src/f"vd-{label}-{t}-igs14.json"),xy,t)
                                 for t in ("MHW","LMSL")}
    station_results={}
    for st in STATIONS:
        records=P.load(src/f"station-{st}.json")["stations"]
        if len(records)!=1:raise ValueError("Station receipt ambiguous")
        meta=records[0]
        if str(meta["id"])!=st:raise ValueError("Station identity mismatch")
        xy=(finite(meta["lng"]),finite(meta["lat"]))
        observed=tide_compare(meta,P.load(src/f"datums-{st}.json"))
        model={t:datum_value(P.load(src/f"vd-tide-{st}-{t}.json"),xy,t) for t in ("MHW","LMSL")}
        observed["modelMhwMinusMslM"]=model["MHW"]["heightNAVD88M"]-model["LMSL"]["heightNAVD88M"]
        observed["modelMinusObservedRelativeM"]=observed["modelMhwMinusMslM"]-observed["relativeMhwMinusMslM"]
        for t,k in (("MHW","mhwNAVD88M"),("LMSL","mslNAVD88M")):
            observed[t+"ModelMinusObservedM"]=None if observed[k] is None else model[t]["heightNAVD88M"]-observed[k]
        station_results[st]=observed
        results["station-"+st]=model
    summary={"samplePairs":len(results),"stationsWithAbsoluteTie":sum(v["mhwNAVD88M"] is not None for v in station_results.values()),
             "stationComparison":station_results}
    for t in ("MHW","LMSL"):
        values=[v[t]["heightNAVD88M"] for v in results.values()]
        unc=[v[t]["uncertaintyM"] for v in results.values()]
        summary[t]={"heightNAVD88RangeM":[min(values),max(values)],"reportedUncertaintyRangeM":[min(unc),max(unc)]}
    return summary,results


def plot(path,rows,overlay,cusp,near):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import LineCollection
    fig,ax=plt.subplots(figsize=(8,10))
    ax.add_collection(LineCollection(np.stack((cusp.a,cusp.b),axis=1),color="#547d9e",lw=.55,alpha=.7))
    colors=["#d65132" if rows[i]["reasons"]==["wetland-reference"] else
            "#b8a9a9" if rows[i]["reasons"] else "#117044" for i,_,_ in overlay]
    ax.add_collection(LineCollection([(a,b) for _,a,b in overlay],colors=colors,lw=1.9))
    if near:ax.scatter(*np.asarray([p["xz"] for p in near]).T,c="#5b2580",marker="x",label="Caltrans SR75 locator (not footprint)")
    p=np.asarray([a for _,a,_ in overlay])
    lo,hi=p.min(axis=0)-70,p.max(axis=0)+70
    ax.set(xlim=(lo[0],hi[0]),ylim=(hi[1],lo[1]),aspect="equal",xlabel="Game X",ylabel="Game Z",
           title="PRIVATE: CUSP lines (blue), SR-75 wetland-only (orange),\nother held (gray), ground-screen clear (green)")
    if near:ax.legend(loc="upper right")
    fig.tight_layout();fig.savefig(path,dpi=145);plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","strand","coast","width-summary","width-intervals","sources","output"):
        p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--elevation-tool",required=True,type=Path)
    a=p.parse_args()
    out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or a.sources.resolve().is_relative_to(ROOT):
        p.error("Private inputs/outputs must remain outside checkout; use new output")
    if P.sha(a.width_summary)!=M2 or P.sha(a.width_intervals)!=INTERVALS:
        raise ValueError("Prior measured width receipt differs")
    prev=P.load(a.width_summary)
    for k in ("frame","strand","coast"):
        if P.sha(getattr(a,k))!=prev["inputSha256"][k]:raise ValueError("Prior input hash differs")
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA);frame=et.Frame(P.load(a.frame))
    points=P.load(a.strand)["connectedReference"]["points"]
    rows=P.load(a.width_intervals)["bins"]
    margin=prev["marginGameM"];limit=24.
    src=a.sources
    native=P.load(src/"cusp-native-nad83.geojson");converted=P.load(src/"cusp-wgs84.geojson")
    lines,meta=build_lines(native,converted,frame,limit)
    compared,overlay=compare(points,rows,P.load(a.coast),lines,frame,margin,limit)
    feature_indices={i for r in compared for i in r["cuspFeatureIndices"]}
    near_props=[converted["features"][i]["properties"] for i in sorted(feature_indices)]
    if near_props:
        meta["featuresWithinPaddedAndReportedAccuracySensitivity"]={
            "count":len(near_props),"classes":dict(Counter(shore_class(x["ATTRIBUTE"]) for x in near_props)),
            "accuracyRealM":[min(finite(x["HOR_ACC"]) for x in near_props),max(finite(x["HOR_ACC"]) for x in near_props)],
            "sourceDates":[min(x["SRC_DATE"] for x in near_props),max(x["SRC_DATE"] for x in near_props)],
            "sourceCredit":dict(Counter(x["DAT_SET_CR"] for x in near_props)),
            "missingSourceId":sum(not x.get("SOURCE_ID") for x in near_props),
            "missingSourceCitationField":sum(not x.get("SRC_CITA") for x in near_props)}
    bridge,near=bridge_check(*[P.load(src/k) for k in ("bridge-layer.json","bridge-returnCountOnly.json",
                 "bridge-returnIdsOnly.json","bridge-ids-after.json","bridge-private.geojson")],overlay,compared,frame)
    catalog,catalog_private=lidar_catalog(src,near,frame)
    datum,datum_private=tidal_review(src)
    groups={"all":compared,"wetlandOnly":[r for r in compared if r["reasons"]==["wetland-reference"]],
            "anyHeld":[r for r in compared if r["reasons"]],"priorGroundScreenClear":[r for r in compared if not r["reasons"]]}
    summary={"activation":"inactive","sourceRevision":P.PIN,"priorWidthReceiptSha256":M2,
             "priorIntervalsSha256":INTERVALS,"cusp":meta,"marginGameM":margin,"cuspDistanceCapGameM":limit,
             "comparisons":{k:group_summary(v) for k,v in groups.items()},"bridge":bridge,"lidarCatalog":catalog,"datum":datum,
             "sourceHashes":{q.name:P.sha(q) for q in sorted(src.iterdir()) if q.is_file() and
                             (q.suffix==".geojson" or q.name.startswith(("bridge-","vd-tide-","station-","datums-","tnm-lpc-locator-")) or q.name.endswith("-igs14.json"))},
             "decisions":["no width, route, shoreline, wetland or datum change",
                          "CUSP line proximity does not establish land or pavement",
                          "bridge inventory points do not establish deck, approach or clearance",
                          "eight VDatum pairs are probes not spatial water/ground model"]}
    out.mkdir(mode=0o700,parents=True)
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    (out/"private-comparison.json").write_text(json.dumps({"bins":compared,"nearLocator":near,"lidarCatalog":catalog_private,"datumResponses":datum_private},allow_nan=False))
    plot(out/"private-overlay.png",compared,overlay,lines,near)
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()
