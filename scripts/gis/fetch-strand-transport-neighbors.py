#!/usr/bin/env python3
"""Private bounded Roads_All + Bikeways retrieval; no source redistribution."""
import argparse
import importlib.util
import json
import math
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
FRAME_SHA="d06b79a3fc936fce5222a6c5a0e9b4a693e15fee18bd3204b0665d6da248649d"
STRAND_SHA="99b0a34af71b2147842c113e47db2551cf5d81d6149dcd11f2e0c065ccfa5d17"
ROADS="https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0"
BIKES="https://geo.sandag.org/server/rest/services/Hosted/Bikeways/FeatureServer/0"
ROAD_FIELDS="objectid,roadsegid,fnode,tnode,f_level,t_level,oneway,rd20name,segstat,segclass,rd20full,dedstat"
BIKE_FIELDS="objectid,road_name,bike_class,class_name,jurisdiction"
MARGIN=20. # game m of query padding, not a physical design instruction


def load_module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m


U=load_module("uc_review","review-strand-vehicle-undercrossing.py")
F=load_module("freeway_fetch","fetch-geographic-freeway-source.py")


def envelope(points,f):
    origin=np.asarray(f["origin"],dtype=float)
    if f["horizontalScale"]!=.125 or len(origin)!=2:
        raise ValueError("Unchanged origin/scale required")
    factor=np.array([111320*math.cos(math.radians(origin[1])),-110574])*.125
    bounds=np.array([points.min(axis=0)-MARGIN,points.max(axis=0)+MARGIN])/factor+origin
    coords=[bounds[:,0].min(),bounds[:,1].min(),bounds[:,0].max(),bounds[:,1].max()]
    return dict(F.ENVELOPE,geometry=",".join(str(x) for x in coords))


def obtain(points,frame,out):
    args=envelope(points,frame)
    receipts=[]
    for key,base,name,fields in (("roads",ROADS,"Roads_All",ROAD_FIELDS),("bike",BIKES,"Bikeways",BIKE_FIELDS)):
        F.BASE=base;F.ENVELOPE=args;F.FIELDS=fields
        layer=F.get(base,{"f":"json"})
        if layer["name"]!=name or not set(fields.split(","))<=set(f["name"] for f in layer["fields"]):
            raise ValueError("Provider metadata changed")
        count=F.get(base+"/query",dict(args,where="1=1",f="json",returnCountOnly="true"))["count"]
        if count>8000:raise ValueError("Unexpected query scope")
        data=F.fetch(key,"1=1")
        if len(data["features"])!=count:raise ValueError("Provider count changed")
        receipts.extend([(key+"-layer.json",layer),(key+"-private.geojson",data),
                         (key+"-query.json",{"envelope":args,"fields":fields,"count":count,"provider":base})])
    out.mkdir(mode=0o700,parents=True)
    for name,record in receipts:
        path=out/name;path.write_text(json.dumps(record,separators=(",",":"))+"\n")
        print(name,path.stat().st_size,U.P.sha(path))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","strand","output"):p.add_argument("--"+k,required=True,type=Path)
    p.add_argument("--terms-reviewed",action="store_true")
    a=p.parse_args();out=a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT) or a.strand.resolve().is_relative_to(ROOT):
        p.error("Review source terms and use private inputs/new output outside checkout")
    U.S.checked(a.frame,FRAME_SHA);U.S.checked(a.strand,STRAND_SHA)
    obtain(np.asarray(U.P.load(a.strand)["connectedReference"]["points"]),U.P.load(a.frame),out)


if __name__=="__main__":
    main()
