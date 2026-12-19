"""Download a bounded SanGIS and 3DEP review set outside the source tree."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

RAMPS = "https://geo.sandag.org/server/rest/services/hosted/Roads_Freeway_Ramp/FeatureServer/0"
DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer"
BBOX = "-117.082,32.557,-117.066,32.573"  # I-5 and SR 905


def read(endpoint, **params):
    with urlopen(endpoint + "?" + urlencode(params), timeout=45) as res:
        body = res.read(4_000_001)
    if len(body) > 4_000_000:
        raise ValueError("Survey response too large")
    data = json.loads(body)
    if "error" in data or data.get("exceededTransferLimit") or data.get("properties", {}).get("exceededTransferLimit"):
        raise ValueError("Incomplete ArcGIS response")
    return data


def collect(out):
    roads = read(RAMPS + "/query", where="1=1", geometry=BBOX, geometryType="esriGeometryEnvelope",
                 inSR=4326, outSR=4326,
                 outFields="roadsegid,rd20name,oneway,fnode,tnode,segclass,f_level,t_level,segstat",
                 returnGeometry="true", f="geojson")
    points = {}
    for feature in roads["features"]:
        geometry = feature["geometry"]
        if geometry["type"] != "LineString":
            raise ValueError("Inspect unexpected geometry before sampling")
        for pair in geometry["coordinates"]:
            points[tuple(pair)] = None
    if not 0 < len(points) <= 1000:
        raise ValueError("Review survey size before sampling")
    samples = []
    for i in range(0, len(points), 24):
        group = list(points)[i:i + 24]
        geom = json.dumps({"points": group, "spatialReference": {"wkid": 4326}}, separators=(",", ":"))
        result = read(DEM + "/getSamples", geometry=geom, geometryType="esriGeometryMultipoint",
                      returnFirstValueOnly="true", interpolation="RSP_BilinearInterpolation", f="json")
        if len(result["samples"]) != len(group):
            raise ValueError("Missing elevation samples")
        samples.extend(result["samples"])
    out.mkdir(parents=True, exist_ok=True)
    receipt = dict(source=DEM, roads=RAMPS, bbox=BBOX, fetched=datetime.now(timezone.utc).isoformat(),
                   datum="unreconciled", interpolation="bilinear", samples=samples)
    for name, obj in [("ramps.geojson", roads), ("heights.json", receipt)]:
        with (out / name).open("x", encoding="utf-8") as handle:
            json.dump(obj, handle)
    print(f"{len(roads['features'])} road features and {len(samples)} unique terrain samples")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    collect(parser.parse_args().out)
