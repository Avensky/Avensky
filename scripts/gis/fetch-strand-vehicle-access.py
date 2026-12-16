#!/usr/bin/env python3
"""Bounded local Roads_All inquiry around the fourth USGS/Caltrans locator.

SANDAG/SanGIS terms must be reviewed before every acquisition. Private
diagnostics only; do not distribute the provider response or exact layout.
"""
import argparse
import importlib.util
import json
import math
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]


def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m


U=module("uc","review-strand-vehicle-undercrossing.py")
F=module("freeway_fetch","fetch-geographic-freeway-source.py")


def envelope(lon,lat):
    # +/-250 real m in the declared local approximate WGS84 frame.
    if not math.isfinite(lon) or not math.isfinite(lat) or abs(lat)>=89.:
        raise ValueError("Invalid locator")
    dy=250/110574;dx=250/(111320*math.cos(math.radians(lat)))
    return dict(F.ENVELOPE,geometry=",".join(str(x) for x in [lon-dx,lat-dy,lon+dx,lat+dy]))


def obtain(lon,lat,out):
    F.ENVELOPE=envelope(lon,lat)
    fields="objectid,roadsegid,fnode,tnode,f_level,t_level,oneway,rd20name,segstat,segclass,rd20full,dedstat"
    F.FIELDS=fields
    layer=F.get(F.BASE,{"f":"json"})
    if layer["name"]!="Roads_All" or not set(fields.split(","))<=set(f["name"] for f in layer["fields"]):
        raise ValueError("Provider layer/schema changed")
    data=F.fetch("local UC","1=1")
    out.mkdir(mode=0o700,parents=True)
    for name,value in (("roads-layer.json",layer),("roads-private.geojson",data),
        ("roads-query.json",{"envelope":F.ENVELOPE,"fields":fields,"count":len(data["features"]),"provider":F.BASE})):
        path=out/name;path.write_text(json.dumps(value,separators=(",",":"))+"\n")
        print(name,path.stat().st_size,U.P.sha(path))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("bridge","m3-summary","m3-detail","tile-metadata","output"):
        p.add_argument("--"+k,required=True,type=Path)
    p.add_argument("--terms-reviewed",action="store_true")
    a=p.parse_args();out=a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT) or any(
        x.resolve().is_relative_to(ROOT) for x in (a.bridge,a.m3_summary,a.m3_detail,a.tile_metadata)):
        p.error("Review terms and provide private inputs and a new private output")
    U.S.checked(a.m3_summary,U.S.M3_SHA);U.S.checked(a.m3_detail,U.S.M3_DETAIL_SHA)
    U.S.checked(a.bridge,U.P.load(a.m3_summary)["sourceHashes"]["bridge-private.geojson"])
    U.S.checked(a.tile_metadata,U.TILE_META_SHA)
    title=U.ET.parse(a.tile_metadata).getroot().findtext(".//title")
    loc,_=U.locator(U.P.load(a.m3_detail),U.P.load(a.bridge),title)
    obtain(*loc["lonlat"],out)


if __name__=="__main__":
    main()
