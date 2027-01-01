"""Cross-check TIGER lines against San Diego County's published road attributes.

Run with a TIGER grid, an output file and optionally --snapshot for a saved ROADS_ALL
GeoJSON query. By default query the official feature layer. This crosswalk contains
identifiers and inventory facts only. County lines never replace TIGER geometry.
"""
import argparse
import collections
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import re
import runpy
from urllib.parse import urlencode
from urllib.request import urlopen

PROJECT = runpy.run_path(str(Path(__file__).with_name('logan-census.py')))['projected']
LAYER = 'https://gis-public.sandiegocounty.gov/arcgis/rest/services/sdep_warehouse/ROADS_ALL/FeatureServer/0'
BOXES = [(-117.23,32.666,-117.146,32.71),(-117.18,32.626,-117.128,32.666),
         (-117.144,32.595,-117.117,32.626),(-117.134,32.581,-117.10,32.595)]
FIELDS = 'OBJECTID,ROADSEGID,FNODE,TNODE,DEDSTAT,FUNCLASS,SEGCLASS,SEGSTAT,PENDING,ONEWAY,RD30FULL,F_LEVEL,T_LEVEL'
ATTRIBUTES = ('DEDSTAT','FUNCLASS','SEGCLASS','SEGSTAT','PENDING','ONEWAY','F_LEVEL','T_LEVEL')
MAX_DISTANCE = 9.0
CELL = 40


def fetch_box(box):
    query = dict(f='geojson',where='1=1',geometry=','.join(map(str, box)),inSR=4326,
                 geometryType='esriGeometryEnvelope',spatialRel='esriSpatialRelIntersects',
                 outFields=FIELDS,outSR=4326,orderByFields='OBJECTID',resultRecordCount=2000)
    records = []
    while True:
        query['resultOffset'] = len(records)
        with urlopen(LAYER + '/query?' + urlencode(query), timeout=65) as resp:
            page = json.load(resp)
        if 'features' not in page:
            raise ValueError(page.get('error', 'Missing county road features'))
        records.extend(page['features'])
        if len(page['features']) < query['resultRecordCount']:
            return records


def namekey(name):
    s = (name or '').upper().replace('AVENIDA ', 'AVE ')
    return re.sub(r'\b0+(\d)', r'\1', s)


def build_index(features):
    cells = collections.defaultdict(list)
    records = {}
    for f in features:
        props = f['properties']
        rid = props['ROADSEGID']
        records[rid] = [props[k] for k in ATTRIBUTES]
        geom = f['geometry']
        lines = geom['coordinates'] if geom['type'] == 'MultiLineString' else [geom['coordinates']]
        for line in lines:
            xy = [PROJECT(p[:2]) for p in line]
            for a, b in zip(xy, xy[1:]):
                x, z = a
                dx, dz = b[0]-x, b[1]-z
                length = math.hypot(dx, dz)
                if length <= 0:
                    continue
                segment = (namekey(props['RD30FULL']), rid, x, z, dx/length, dz/length, length)
                # Index occupied cells plus tolerance, including long diagonal segments.
                steps = math.ceil(length/(CELL/2))
                occupied = set()
                for j in range(steps+1):
                    px, pz = x+dx*j/steps, z+dz*j/steps
                    for i in range(math.floor(px/CELL)-1, math.floor(px/CELL)+2):
                        for k in range(math.floor(pz/CELL)-1, math.floor(pz/CELL)+2):
                            occupied.add((i,k))
                for cell in occupied:
                    cells[cell].append(segment)
    return cells, records


def samples(points):
    for (x,z), (x2,z2) in zip(points, points[1:]):
        dx, dz = x2-x, z2-z
        length = math.hypot(dx,dz)
        if length == 0:
            continue
        n = max(1,math.ceil(length/12))
        for i in range(n):
            f = (i+0.5)/n
            yield x+dx*f,z+dz*f,dx/length,dz/length


def match(road, cells):
    names = {namekey(road['name'])}
    if not road['name']:
        return None
    if road['corridorRole'] == 'mainline':
        names.update({'SILVER STRAND BLVD','STATE ROUTE 75','PALM AVE'})
    matches = set()
    max_error = 0.
    for x,z,ux,uz in samples(road['points']):
        candidates = {}
        for name,rid,sx,sz,vx,vz,length in cells.get((math.floor(x/CELL),math.floor(z/CELL)), ()):
            dot = vx*ux+vz*uz
            if name not in names or abs(dot) < 0.88:
                continue
            along = max(0.,min(length,(x-sx)*vx+(z-sz)*vz))
            d = math.hypot(x-sx-along*vx,z-sz-along*vz)
            if d <= MAX_DISTANCE:
                key = rid if dot >= 0 else -rid
                candidates[key] = min(candidates.get(key,1e9), d)
        if not candidates:
            return None
        ranked = sorted((d,k) for k,d in candidates.items())
        # Different matching roads at equal distance may be opposing carriageways.
        # A tie right at a shared end is also held conservatively for inspection.
        if len(ranked) > 1 and ranked[1][0]-ranked[0][0] < 0.35:
            return None
        max_error = max(max_error,ranked[0][0])
        matches.add(ranked[0][1])
    if not matches or any(-k in matches for k in matches):
        return None
    return [sorted(matches,key=abs),round(max_error,2)]


def compile_evidence(grid, features):
    cells, records = build_index(features)
    edges = {r['tlid']:e for r in grid['roads'] if (e := match(r,cells))}
    used = sorted({abs(i) for ids,_ in edges.values() for i in ids})
    return {'source':LAYER,'sourceFields':list(ATTRIBUTES),'maxDistanceM':MAX_DISTANCE,
            'minTangentCos':0.88,'maxStationStepM':12,'ambiguousMarginM':0.35,
            'countyRows':{i:records[i] for i in used},'edges':edges}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('grid',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--snapshot',type=Path,help='Previously downloaded GeoJSON FeatureCollection')
    args = p.parse_args()
    if args.snapshot:
        features = json.loads(args.snapshot.read_text())['features']
    else:
        with ThreadPoolExecutor(max_workers=4) as pool:
            by_id = {f['properties']['OBJECTID']:f for part in pool.map(fetch_box, BOXES) for f in part}
        features = list(by_id.values())
    result = compile_evidence(json.loads(args.grid.read_text()),features)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(result,separators=(',',':'))+'\n')
