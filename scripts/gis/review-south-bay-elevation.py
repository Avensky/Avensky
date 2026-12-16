#!/usr/bin/env python3
"""Evaluate real bare-earth terrain in the existing game frame. No installed-world edits.

Requires Python 3, numpy, GDAL CLI. Optional matplotlib-free bay/coast screening supplied
as local source GeoJSON. All road points remain review-only; deck grades are not DEM grades.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import subprocess
import tempfile

import numpy as np

BBOX = (-117.26, 32.57, -116.98, 32.76)
SIZE = (2700, 2100)
MAX_GRADE = .08   # screening threshold for inferred near-grade roads, not an assertion of road standards
FITTING_TOLERANCE = .35  # game metres: 2.8 m source, maximal permitted movement in proof
STEP = 5.0  # game metres, 40 m source; coarse review, not road construction
COAST_MARGIN = 1.25  # game metres, ~10 m real at 1:8; shoreline uncertainty screen


def load(path):
    return json.loads(Path(path).read_text())


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class Frame:
    def __init__(self, f):
        self.origin = np.asarray(f["origin"], dtype=float)
        self.horizontal = float(f["horizontalScale"])
        self.original_vertical = float(f["verticalScale"])
        self.vertical = self.horizontal
        self.factor = np.array([111320 * math.cos(math.radians(self.origin[1])), -110574]) * self.horizontal
        if len(self.origin) != 2 or not np.isfinite(self.factor).all() or self.horizontal <= 0 or self.original_vertical <= 0:
            raise ValueError("bad frame")
    def project(self, lonlat):
        return (np.asarray(lonlat, dtype=float) - self.origin) * self.factor
    def unproject(self, xz):
        return np.asarray(xz, dtype=float) / self.factor + self.origin


class Terrain:
    def __init__(self, source):
        src = Path(source)
        catalog = load(src / "source-catalog.json")
        items = [x["attributes"] for x in catalog["features"]]
        if not items or catalog.get("exceededTransferLimit") or not all(
                x.get("VerticalDatum") == "North American Vertical Datum of 1988 (NAVD 88)"
                and x.get("Source") == "USGS" and x.get("DEM_Type") == 1 for x in items):
            raise ValueError("mixed/unverified source vertical datums or incomplete catalogue")
        self.catalog_size = len(items)
        self.source_digest = sha(src / "terrain.tif")
        # Read metadata from actual raster, never assume cached sidecar still matches.
        meta = json.loads(subprocess.check_output(["gdalinfo", "-json", str(src / "terrain.tif")]))
        self.geometry = list(map(float, meta["geoTransform"]))
        w, h = meta["size"]
        west, dx, rot1, north, rot2, dy = self.geometry
        if (w, h) != SIZE or not math.isclose(west, BBOX[0], abs_tol=1e-8) or not math.isclose(north, BBOX[3], abs_tol=1e-8) or not math.isclose(west + dx * w, BBOX[2], abs_tol=1e-8) or not math.isclose(north + dy * h, BBOX[1], abs_tol=1e-8) or rot1 != 0 or rot2 != 0 or dx <= 0 or dy >= 0:
            raise ValueError("raster size/extent/orientation changed")
        if len(meta["bands"]) != 1 or meta["bands"][0]["type"] != "Float32" or "WGS 84" not in meta["coordinateSystem"]["wkt"]:
            raise ValueError("expected a one-band Float32 WGS84 raster")
        # PIL can misdecode floating point TIFFs. GDAL honors compression, float and byte order.
        with tempfile.TemporaryDirectory() as temp:
            raw = Path(temp) / "tile.bin"
            subprocess.run(["gdal_translate", "-q", "-of", "ENVI", "-ot", "Float32", str(src / "terrain.tif"), str(raw)], check=True)
            header = dict(line.split("=", 1) for line in raw.with_suffix(".hdr").read_text().splitlines() if "=" in line)
            header = {k.strip(): v.strip() for k, v in header.items()}
            if header["byte order"] not in ("0", "1") or header["data type"] != "4":
                raise ValueError("unexpected GDAL output layout")
            endian = "<" if header["byte order"] == "0" else ">"
            self.values = np.fromfile(raw, dtype=endian + "f4").reshape(h,w)
        self.nodata = meta["bands"][0].get("noDataValue")
        self.valid = np.isfinite(self.values) & (self.values >= -500) & (self.values <= 1500)
        if self.nodata is not None:
            self.valid &= self.values != self.nodata
        if not self.valid.any() or np.count_nonzero(~self.valid) > .2 * w*h:
            raise ValueError("too many invalid/implausible source cells")
        datum = load(src / "noaa-datum.json")
        if datum["units"] != "meters" or datum["OrthometricDatum"] != "NAVD88" or not datum["epoch"]:
            raise ValueError("unexpected NOAA datum")
        d = {x["name"]: x["value"] for x in datum["datums"]}
        self.msl = d["MSL"] - d["NAVD88"]
        self.mhw = d["MHW"] - d["NAVD88"]
        self.noaa = {"station": "9410170", "epoch": datum["epoch"], "accepted": datum["accepted"],
                     "datum": "NAVD88", "mslM": round(self.msl, 6), "mhwM": round(self.mhw, 6)}

    def sample(self, lonlat):
        # GDAL geotransform locates outer pixel corners; subtract half pixel for centers.
        lon, lat = lonlat
        west, dx, _, north, _, dy = self.geometry
        u, v = (lon - west) / dx - .5, (lat - north) / dy - .5
        col, row = math.floor(u), math.floor(v)
        if row < 0 or col < 0 or row+1 >= self.values.shape[0] or col+1 >= self.values.shape[1]:
            return None, None
        if not self.valid[row:row+2,col:col+2].all():
            return None, [col, row]
        a, b = u-col, v-row
        tile = self.values[row:row+2,col:col+2]
        value = (1-b)*((1-a)*tile[0,0]+a*tile[0,1]) + b*((1-a)*tile[1,0]+a*tile[1,1])
        return float(value), [col,row]


def sample_line(points, step=STEP):
    p = np.asarray(points, dtype=float)
    if len(p) < 2:
        return []
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    d = np.r_[0., np.cumsum(seg)]
    keep = np.r_[True, seg > 1e-7]
    d, p = d[keep], p[keep]
    if len(d) < 2:
        return []
    stations = np.r_[np.arange(0, d[-1], step), d[-1]]
    # Avoid a very short final interval spuriously dominating the grade metric.
    if len(stations) > 2 and stations[-1] - stations[-2] < .2*step:
        stations = np.r_[stations[:-2], stations[-1]]
    return list(zip(stations, np.column_stack([np.interp(stations, d, p[:,i]) for i in range(2)])))


def inside_ring(p, ring):
    # ray casting with a horizontal ray; boundaries separately screened
    x,z = p; a=ring[:-1]; b=ring[1:]
    hit = (a[:,1] > z) != (b[:,1] > z)
    a=a[hit]; b=b[hit]
    return bool(np.sum(x < ((b[:,0]-a[:,0])*(z-a[:,1])/(b[:,1]-a[:,1])+a[:,0])) % 2)


class Water:
    def __init__(self, frame, bays_path, coast_path):
        self.polys = []
        edges = []
        for feature in load(bays_path)["features"]:
            polygon = feature["geometry"]
            groups = [polygon["coordinates"]] if polygon["type"] == "Polygon" else polygon["coordinates"]
            for group in groups:
                rings = [frame.project(r) for r in group]
                self.polys.append(rings)
                edges.extend((r[:-1],r[1:]) for r in rings)
        for feature in load(coast_path)["features"]:
            geo=feature["geometry"]
            lines = [geo["coordinates"]] if geo["type"] == "LineString" else geo["coordinates"]
            for line in lines:
                p=frame.project(line)
                if len(p)>1:
                    edges.append((p[:-1], p[1:]))
        self.starts=np.concatenate([a for a,b in edges]); self.ends=np.concatenate([b for a,b in edges])
        self.diff=self.ends-self.starts; self.norm=np.maximum(np.sum(self.diff**2,axis=1),1e-20)

    def blocked(self, p):
        if any(inside_ring(p, rings[0]) and not any(inside_ring(p, hole) for hole in rings[1:]) for rings in self.polys):
            return "bay-or-estuary-reference"
        t=np.clip(np.sum((p-self.starts)*self.diff,axis=1)/self.norm,0,1)
        d2=np.sum((self.starts+t[:,None]*self.diff-p)**2,axis=1)
        if np.min(d2) <= COAST_MARGIN**2:
            return "shoreline-margin"
        return None


def fit_profile(stations, raw, max_grade=MAX_GRADE, tolerance=FITTING_TOLERANCE):
    """Lipschitz envelope with fixed ends and explicit maximum departure from DEM.
    No solution = fail closed, request road deck/terrain evidence. Not road activation.
    """
    s=np.asarray(stations, dtype=float); y=np.asarray(raw, dtype=float)
    if len(s)<2 or len(s)!=len(y) or np.any(np.diff(s)<=0) or not np.isfinite(np.r_[s,y]).all():
        return None
    lo=y-tolerance; hi=y+tolerance
    lo[[0,-1]]=y[[0,-1]]; hi[[0,-1]]=y[[0,-1]]
    for i in range(1,len(s)):
        delta=(s[i]-s[i-1])*max_grade
        lo[i]=max(lo[i],lo[i-1]-delta); hi[i]=min(hi[i],hi[i-1]+delta)
    for i in range(len(s)-2,-1,-1):
        delta=(s[i+1]-s[i])*max_grade
        lo[i]=max(lo[i],lo[i+1]-delta); hi[i]=min(hi[i],hi[i+1]+delta)
    if np.any(lo>hi+1e-9):
        return None
    fitted=np.clip(y,lo,hi)
    for i in range(1,len(s)):
        delta=(s[i]-s[i-1])*max_grade
        fitted[i]=np.clip(fitted[i],max(lo[i],fitted[i-1]-delta),min(hi[i],fitted[i-1]+delta))
    if np.max(np.abs(np.diff(fitted)/np.diff(s))) > max_grade+1e-9 or np.max(np.abs(fitted-y)) > tolerance+1e-9:
        raise AssertionError("grade/tolerance invariant")
    return fitted


def review_point(p, terrain, frame, water, *, road=False):
    lonlat=frame.unproject(p)
    raw,pixel=terrain.sample(lonlat)
    block=water.blocked(p)
    if raw is None:
        block="invalid-or-outside-dem"
    elif block is None and raw <= terrain.mhw:
        block="below-local-high-water; not bathymetry"
    record={"xz":p.tolist(),"lonLat":lonlat.tolist(),
            "navd88M":raw,"pixelTopLeft":pixel,
            "status":block or ("terrain-under-road; deck-unverified" if road else "bare-earth-review")}
    if raw is not None:
        record.update({"uniformY":(raw-terrain.msl)*frame.vertical,
                       "existingScaleY":(raw-terrain.msl)*frame.original_vertical})
    return record


def native_grid_review(path, terrain, frame, water):
    # Same plan XZ only: leave uncertain/coastal samples and all installed assets untouched.
    tiles=load(path)["tiles"]
    result={}
    all_delta=[]
    dry=blocked=0
    for tile_id,tile in tiles.items():
        records=[]
        if len(tile["planXZ"]) != len(tile["heights"]):
            raise ValueError("tile sample count mismatch")
        for xz,installed in zip(tile["planXZ"],tile["heights"]):
            r=review_point(np.asarray(xz),terrain,frame,water)
            r["installedY"]=installed
            if r["status"]=="bare-earth-review":
                dry+=1
                r["uniformDeltaFromInstalledY"]=r["uniformY"]-installed
                all_delta.append(r["uniformDeltaFromInstalledY"])
            else:
                blocked+=1
            records.append(r)
        result[tile_id]=records
    return {"sourceSha256":sha(path),"tiles":result,"summary":{
        "tileCount":len(tiles),"pointOccurrences":dry+blocked,"screenedLandOccurrences":dry,
        "blockedOccurrences":blocked,
        "maxAbsDeltaGameM":float(np.max(np.abs(all_delta))) if all_delta else None,
        "medianAbsDeltaGameM":float(np.median(np.abs(all_delta))) if all_delta else None}}


def profile(name, points, terrain, frame, water, *, road=True):
    records=[]
    for s,p in sample_line(points):
        record=review_point(p,terrain,frame,water,road=road)
        record["stationGameM"]=float(s)
        records.append(record)
    eligible=lambda r: r["status"] in ("terrain-under-road; deck-unverified","bare-earth-review")
    land=[r for r in records if eligible(r)]
    grades=[]
    runs=[]
    start=0
    while start < len(records):
        if not eligible(records[start]):
            start+=1; continue
        end=start+1
        while end<len(records) and eligible(records[end]):
            end+=1
        run=records[start:end]
        if len(run)>1:
            s=[r["stationGameM"] for r in run]; y=[r["uniformY"] for r in run]
            g=np.diff(y)/np.diff(s)
            grades.extend(np.abs(g))
            if road:
                fit=fit_profile(s,y)
                runs.append({"start":start,"endExclusive":end,"fitAvailable":fit is not None,
                             "maxRawGradePct":float(np.max(np.abs(g))*100)})
                if fit is not None:
                    for row, yi in zip(run,fit):
                        row["inferredNearGradeY"]=float(yi)
                    runs[-1]["maxDepartureGameM"]=float(np.max(np.abs(fit-y)))
        start=end
    vals=[r["navd88M"] for r in land]
    summary={"name":name,"stationCount":len(records),"screenedLandCount":len(land),
             "blockedCount":len(records)-len(land),
             "rangeNavd88M":[min(vals),max(vals)] if vals else None,
             "uniformRangeY":[min(r["uniformY"] for r in land),max(r["uniformY"] for r in land)] if vals else None,
             "maxRawUniformGradePct":float(max(grades)*100) if grades else None,
             "maxRawExistingScaleGradePct":float(max(grades)*100*frame.original_vertical/frame.vertical) if grades else None,
             "gradeIntervals":len(grades),"over8PercentUniformIntervals":sum(bool(g>MAX_GRADE) for g in grades),
             "over8PercentExistingScaleIntervals":sum(bool(g*frame.original_vertical/frame.vertical>MAX_GRADE) for g in grades),
             "gradeFitRuns":runs}
    return {"summary":summary,"stations":records}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source", type=Path, required=True)
    p.add_argument("--frame", type=Path, required=True)
    p.add_argument("--strand-audit", type=Path, required=True)
    p.add_argument("--freeway", type=Path, required=True)
    p.add_argument("--bays", type=Path, required=True)
    p.add_argument("--coast", type=Path, required=True)
    p.add_argument("--native-terrain", type=Path, help="optional current native grid JSON for review-only point differences")
    p.add_argument("--out", type=Path, required=True)
    a=p.parse_args()
    t=Terrain(a.source); f=Frame(load(a.frame)); water=Water(f,a.bays,a.coast)
    strand=load(a.strand_audit)
    if not math.isclose(strand["worldScale"],f.horizontal):
        raise ValueError("strand audit scale mismatch")
    for name in ["freeway","bays","coast"]:
        key="freeways" if name=="freeway" else name
        if strand["sourceSha256"][key]!=sha(getattr(a,name)):
            raise ValueError("strand audit/source digest mismatch: "+name)
    ref=strand["connectedReference"]
    profiles=[profile("SR-75 connected Silver Strand terrain",ref["points"],t,f,water)]
    # Per source feature; never concatenate disconnected carriageways or assume deck ties.
    selected={}
    for feature in load(a.freeway)["features"]:
        name=feature["properties"]["rd20name"]
        if name not in ("I-5 NB","I-5 SB","I-805 NB","I-805 SB","SR-54 EB","SR-54 WB"):
            continue
        geo=feature["geometry"]
        lines=[geo["coordinates"]] if geo["type"]=="LineString" else geo["coordinates"]
        for part,coords in enumerate(lines):
            # Review continuous source features touching South Bay/Sweetwater, not a clip-generated route.
            if not any(-117.16<=lon<=-117.00 and 32.60<=lat<=32.69 for lon,lat in coords):
                continue
            label=f"{name} source section {feature['properties']['objectid']}:{part}"
            prof=profile(label,f.project(coords),t,f,water)
            if prof["stations"]:
                profiles.append(prof); selected[name]=selected.get(name,0)+1
    for name,points in [
        ("Point Loma W-E ridge transect",[[-117.257,32.685],[-117.225,32.685]]),
        ("Sweetwater W-E valley transect",[[-117.135,32.66],[-117.045,32.66]])
    ]:
        profiles.append(profile(name,f.project(points),t,f,water,road=False))
    values=t.values[t.valid]
    aggregate={}
    for route in selected:
        group=[p["summary"] for p in profiles if p["summary"]["name"].startswith(route+" source")]
        aggregate[route]={"sourceSections":len(group),"stations":sum(s["stationCount"] for s in group),
            "blockedStations":sum(s["blockedCount"] for s in group),
            "gradeIntervals":sum(s["gradeIntervals"] for s in group),
            "over8Uniform":sum(s["over8PercentUniformIntervals"] for s in group),
            "over8ExistingScale":sum(s["over8PercentExistingScaleIntervals"] for s in group),
            "fitRuns":sum(sum(r["fitAvailable"] for r in s["gradeFitRuns"]) for s in group),
            "rejectedRuns":sum(sum(not r["fitAvailable"] for r in s["gradeFitRuns"]) for s in group),
            "maxRawUniformGradePct":max([s["maxRawUniformGradePct"] for s in group if s["maxRawUniformGradePct"] is not None],default=None)}
    out={"status":"review-only-not-installed","source":{"service":"USGS 3DEP ImageServer",
          "datum":"NAVD88","catalogItems":t.catalog_size,"rasterSha256":t.source_digest,
          "bboxWgs84":BBOX,"size":SIZE,"geoTransform":t.geometry,"validCells":int(len(values)),
          "rasterRangeNavd88M":[float(values.min()),float(values.max())], "noaa":t.noaa,
          "inputSha256":{k:sha(getattr(a,k)) for k in ["frame","strand_audit","freeway","bays","coast"]}},
         "frame":{"origin":f.origin.tolist(),"horizontalScale":f.horizontal,"candidateVerticalScale":f.vertical,
                  "existingVerticalScale":f.original_vertical,"waterPlane":"local MSL at 0 game m"},
         "screen":{"stepGameM":STEP,"shorelineMarginGameM":COAST_MARGIN,"maxGrade":MAX_GRADE,
                   "fitMaxDepartureGameM":FITTING_TOLERANCE,"deckStatus":"unverified; no road activation"},
         "freewayAggregate":aggregate,"profiles":profiles}
    if a.native_terrain:
        out["nativeTerrainReview"]=native_grid_review(a.native_terrain,t,f,water)
    a.out.write_text(json.dumps(out,indent=2,allow_nan=False)+"\n")
    print(json.dumps({"source":out["source"],"frame":out["frame"],"strand":profiles[0]["summary"],
                      "freeway":aggregate,"transects":[x["summary"] for x in profiles[-2:]],
                      "nativeTerrainReview":out.get("nativeTerrainReview",{}).get("summary")},indent=2))


if __name__=="__main__":
    main()
