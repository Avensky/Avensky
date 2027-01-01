"""Compare the checked-in grid with the independent county road inventory, from county to TIGER.

Requires GDAL's Python bindings for the optional civilian-face overlay.
Run with GRID FACES.zip FACESMIL.zip and optionally --snapshot county-civic.geojson.
Writes JSON to stdout. A crosswalk hit proves an association somewhere along a county
segment. It is not a test of end-to-end lane accuracy.
"""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import runpy
from urllib.parse import urlencode
from urllib.request import urlopen
from osgeo import ogr

GIS = Path(__file__).resolve().parent
COUNTY = runpy.run_path(str(GIS/'coronado-county-evidence.py'))
TIGER = runpy.run_path(str(GIS/'coronado-grid.py'))
NAME = COUNTY['namekey']
SAMPLE = COUNTY['samples']
PROJECT = COUNTY['PROJECT']


def load_inventory():
    params = {
        'f':'geojson','where':"(LJURISDIC='CO' OR RJURISDIC='CO') AND DEDSTAT='D' "
        "AND SEGSTAT IN ('M','C') AND PENDING='N' AND SEGCLASS IN ('1','2','3','4','5','6','8','9')",
        'geometry':'-117.24,32.666,-117.146,32.711','inSR':'4326','geometryType':'esriGeometryEnvelope',
        'spatialRel':'esriSpatialRelIntersects','outFields':'OBJECTID,ROADSEGID,RD30FULL,SEGSTAT,SEGCLASS,'
        'FUNCLASS,DEDSTAT,LJURISDIC,RJURISDIC','outSR':4326,'resultRecordCount':2000,'orderByFields':'OBJECTID',
    }
    features = []
    while True:
        params['resultOffset'] = len(features)
        with urlopen(COUNTY['LAYER']+'/query?'+urlencode(params),timeout=65) as response:
            page = json.load(response)
        if 'features' not in page:
            raise ValueError(page.get('error','Missing county road rows'))
        features.extend(page['features'])
        if len(page['features']) < 2000:
            return features


def civilian_faces(faces, facesmil):
    ogr.UseExceptions()
    military = {int(fid) for fid, in TIGER['dbf_columns'](facesmil,TIGER['ARCHIVES']['facesmil'][0],['TFID'])}
    db = ogr.Open('/vsizip/'+str(faces.resolve()))
    layer = db.GetLayer()
    layer.SetSpatialFilterRect(-117.24,32.666,-117.146,32.711)
    layer.SetAttributeFilter("PLACEFP='16378'")
    polygons = ogr.Geometry(ogr.wkbMultiPolygon)
    for f in layer:
        if f['TFID'] in military:
            continue
        geom = f.GetGeometryRef()
        for part in [geom] if geom.GetGeometryName() == 'POLYGON' else geom:
            polygons.AddGeometry(part)
    return polygons.UnionCascaded()


def in_scope(coords, civil):
    if min(y for x,y in coords) < 32.666:
        return False
    total = covered = 0.
    for (x,y),(u,v) in zip(coords,coords[1:]):
        length = math.hypot((u-x)*93714,(v-y)*110855)
        n = math.ceil(length/12)
        for i in range(n):
            fraction = (i+.5)/n
            pt = ogr.Geometry(ogr.wkbPoint)
            pt.AddPoint_2D(x+(u-x)*fraction,y+(v-y)*fraction)
            # Boundary roads can differ by a few metres in the two datasets.
            if civil.Distance(pt) <= .000045:
                covered += length/n
            total += length/n
    return total > 0 and covered/total >= .5


def aliases(road):
    names = {NAME(road['name'])}
    if road['corridorRole'] == 'mainline' or road['name']=='State Rte 75':
        names.update({'SILVER STRAND BLVD','STATE ROUTE 75'})
    if road['tlid'] in {195709843,195709847}:
        names.update({'STATE ROUTE 75 SB ON RAMP','STATE ROUTE 75 NB OFF RAMP'})
    if road['name']=='Mullinex Dr':
        names.add('MULLINIX DR')
    return names


def audit(grid, county, civil):
    by_name = {}
    for road in grid['roads']:
        for (x,y),(u,v) in zip(road['points'],road['points'][1:]):
            length = math.hypot(u-x,v-y)
            if not length:
                continue
            for name in aliases(road):
                by_name.setdefault(name,[]).append((x,y,(u-x)/length,(v-y)/length,length))
    matched_ids = {int(k) for k in grid['county']['countyRows']}
    counts = Counter()
    unmatched = []
    for f in county:
        props = f['properties']
        coords = f['geometry']['coordinates']
        if not in_scope(coords,civil):
            continue
        rid = props['ROADSEGID']
        if rid in matched_ids:
            counts['source-id-crosswalk'] += 1
            continue
        name = NAME(props['RD30FULL'])
        samples = hits = 0
        for x,y,tx,ty in SAMPLE([PROJECT(p) for p in coords]):
            samples += 1
            for u,v,ux,uy,length in by_name.get(name,[]):
                if abs(tx*ux+ty*uy)<.82:
                    continue
                t = min(length,max(0.,(x-u)*ux+(y-v)*uy))
                if math.hypot(x-u-t*ux,y-v-t*uy) <= 15:
                    hits += 1
                    break
        if not samples:
            raise ValueError(f'Zero-length county geometry {rid}')
        fraction = hits/samples
        result = ('all-samples-close' if hits==samples else 'mostly-close' if fraction>=.8 else
                  'partial' if hits else 'no-close-aligned-sample')
        counts[result] += 1
        unmatched.append({'roadsegid':rid,'name':name,'result':result,'within15m':hits,'samples':samples})
    return {'countyRoadSegments':sum(counts.values()),'results':dict(sorted(counts.items())),
            'requireReview':sorted(unmatched,key=lambda r:r['roadsegid'])}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ['grid','faces','facesmil']:
        p.add_argument(arg,type=Path)
    p.add_argument('--snapshot',type=Path)
    args = p.parse_args()
    rows = json.loads(args.snapshot.read_text())['features'] if args.snapshot else load_inventory()
    report = audit(json.loads(args.grid.read_text()),rows,civilian_faces(args.faces,args.facesmil))
    print(json.dumps(report,separators=(',',':')))
