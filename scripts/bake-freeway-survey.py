"""Bake simplified Caltrans highway reference traces for the San Diego World Builder atlas."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/SHN_Postmiles/FeatureServer/0"
ROUTES = [5, 8, 15, 52, 54, 56, 94, 125, 163, 805, 905]
BOUNDS = [-117.31, 32.52, -116.86, 33.025]
DEST = ROOT / "frontend/src/worldBuilder/roads/sanDiegoFreeways.json"


def clip(a, b):
    xmin, ymin, xmax, ymax = BOUNDS
    dx, dy = b[0]-a[0], b[1]-a[1]
    enter, leave = 0., 1.
    for p, q in [(-dx, a[0]-xmin), (dx, xmax-a[0]), (-dy, a[1]-ymin), (dy, ymax-a[1])]:
        if p == 0:
            if q < 0:
                return None
        elif p < 0:
            enter = max(enter, q/p)
        else:
            leave = min(leave, q/p)
    if leave <= enter:
        return None
    return [[round(a[0]+t*dx, 5), round(a[1]+t*dy, 5)] for t in (enter, leave)]


def lines(coords):
    run = []
    for a, b in zip(coords, coords[1:]):
        clipped = clip(a, b)
        if clipped and clipped[0] != clipped[1]:
            start, end = clipped
            if run and run[-1] != start:
                yield run
                run = []
            if not run:
                run.append(start)
            run.append(end)
        elif not clipped and run:
            yield run
            run = []
    if run:
        yield run


def joined(parts):
    # Join only touching survey endpoints. A crossing at different levels has no implied connection.
    todo = sorted(parts)
    result = []
    while todo:
        run = todo.pop(0)
        while True:
            for i, next_line in enumerate(todo):
                if run[-1] == next_line[0]:
                    run.extend(next_line[1:])
                elif run[0] == next_line[-1]:
                    run = next_line[:-1]+run
                else:
                    continue
                todo.pop(i)
                break
            else:
                break
        result.append(run)
    return sorted(result)


def bake(source):
    grouped = {str(n): [] for n in ROUTES}
    for feature in source["features"]:
        p, geometry = feature["properties"], feature["geometry"]
        if p["County"] != "SD" or not p["AlignCode"].startswith("Right"):
            continue
        paths = geometry["coordinates"] if geometry["type"] == "MultiLineString" else [geometry["coordinates"]]
        for path in paths:
            grouped[str(p["Route"])].extend(lines(path))
    if not all(grouped.values()):
        raise ValueError("Caltrans response is missing a requested corridor")
    return {"bounds": BOUNDS, "routes": {k: joined(v) for k, v in grouped.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="Use a previously retrieved Caltrans GeoJSON response")
    args = parser.parse_args()
    params = {"where": "District=11 AND Route in ("+",".join(map(str, ROUTES))+")",
              "outFields": "Route,County,Direction,AlignCode,PMPrefix,PMSuffix,RouteType", "inSR": "4326",
              "outSR": "4326", "geometry": ",".join(map(str, BOUNDS)), "geometryType": "esriGeometryEnvelope",
              "maxAllowableOffset": "0.00035", "geometryPrecision": "5", "f": "geojson"}
    if args.input:
        source = json.loads(args.input.read_text())
    else:
        with urlopen(SOURCE+"/query?"+urlencode(params), timeout=60) as response:
            source = json.load(response)
    DEST.write_text(json.dumps(bake(source), separators=(",", ":"), allow_nan=False)+"\n")
