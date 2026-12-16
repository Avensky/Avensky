#!/usr/bin/env python3
"""Reacquire the #659 four classes from ONE provider/layer, privately.
Review SANDAG and SanGIS terms before use. Never publish output.
"""
import argparse
import hashlib
import json
from pathlib import Path
import urllib.parse
import urllib.request

ROOT=Path(__file__).resolve().parents[2]
BASE="https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0"
NAMES=("rd20name LIKE 'I-5 %' OR rd20name LIKE 'I-805 %' OR rd20name LIKE 'SR-54 %' "
       "OR rd20name LIKE 'SR-905 %' OR rd20name LIKE 'SR-75%' OR rd20name LIKE 'CORONADO BAY%'")
FILTERS={"Roads_Freeway":f"segclass='1' AND ({NAMES})",
         "Roads_Highway":f"segclass='2' AND ({NAMES})",
         "Roads_Freeway_Transition":"segclass='8'", "Roads_Freeway_Ramp":"segclass='9'"}
ENVELOPE={"geometry":"-117.28,32.53,-116.91,32.80",
          "geometryType":"esriGeometryEnvelope","inSR":4326,
          "spatialRel":"esriSpatialRelIntersects"}
FIELDS="objectid,roadsegid,fnode,tnode,f_level,t_level,oneway,rd20name,segstat,segclass"


def get(url,params):
    with urllib.request.urlopen(url+"?"+urllib.parse.urlencode(params),timeout=60) as res:
        data=json.load(res)
    if "error" in data or data.get("exceededTransferLimit"):
        raise ValueError("Provider error or truncated response")
    return data


def fetch(name,where,query=get):
    args=dict(ENVELOPE,where=where)
    endpoint=BASE+"/query"
    count=query(endpoint,dict(args,f="json",returnCountOnly="true"))["count"]
    ids=query(endpoint,dict(args,f="json",returnIdsOnly="true"))["objectIds"]
    if not ids or count!=len(ids) or len(ids)!=len(set(ids)):
        raise ValueError(f"{name}: inconsistent source counts")
    features=[]
    # Stable ID list, not offset pagination with an unstable sort order.
    for i in range(0,len(ids),500):
        result=query(endpoint,dict(f="geojson",outSR=4326,
            objectIds=",".join(map(str,ids[i:i+500])),outFields=FIELDS,returnGeometry="true"))
        if result.get("type")!="FeatureCollection" or result.get("exceededTransferLimit"):
            raise ValueError(f"{name}: invalid GeoJSON page")
        features.extend(result["features"])
    returned=[f["properties"]["objectid"] for f in features]
    after=query(endpoint,dict(args,f="json",returnIdsOnly="true"))["objectIds"]
    if len(returned)!=count or set(returned)!=set(ids) or set(after)!=set(ids):
        raise ValueError(f"{name}: missing, duplicate or changed provider IDs")
    return {"type":"FeatureCollection","features":features}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("output",type=Path)
    p.add_argument("--terms-reviewed",action="store_true",
                   help="Confirm the source terms were reviewed for local use")
    a=p.parse_args()
    out=a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT):
        p.error("Review source terms and use a new private path outside the checkout")
    layer=get(BASE,{"f":"json"})
    # Fetch all before making a candidate folder; partial acquisition is not success.
    datasets={name:fetch(name,where) for name,where in FILTERS.items()}
    out.mkdir(mode=0o700,parents=True)
    (out/"layer.json").write_text(json.dumps(layer))
    receipt={}
    for name,data in datasets.items():
        raw=json.dumps(data,separators=(",",":")).encode()
        (out/(name+".geojson")).write_bytes(raw)
        receipt[name]={"count":len(data["features"]),"sha256":hashlib.sha256(raw).hexdigest()}
    (out/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(json.dumps(receipt,indent=2))


if __name__=="__main__":
    main()
