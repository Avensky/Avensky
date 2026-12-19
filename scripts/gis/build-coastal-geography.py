#!/usr/bin/env python3
"""Build a private, inactive exact-plan coastal candidate from downloaded survey vectors.

No vertical datums, ocean depths, grade fits, roads, colliders or layout writes are invented.
"""
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
import argparse
import json
import math
import subprocess

FRAME_REV = '8936913b77ce71f693213561c2d261402719a2d1'
FRAME_PATH = 'frontend/src/worldBuilder/generation/binationalFrame.json'
DEFAULT_DOMAIN = (-1350.0, -260.0, 1750.0, 1920.0)  # west, north, east, south (world X/Z)
EPS = 1e-7


def project(point, frame):
    lon, lat = frame['origin']
    scale = frame['horizontalScale']
    return ((point[0]-lon)*111320*math.cos(math.radians(lat))*scale,
            (lat-point[1])*110574*scale)


def projected_lines(data, frame):
    out = []
    for feature in data['features']:
        geometry = feature['geometry']
        if not geometry:
            raise ValueError('missing coastline geometry')
        typ = geometry['type']
        if typ not in ('LineString', 'MultiLineString'):
            raise ValueError(f'expected coastline lines, got {typ}')
        lines = [geometry['coordinates']] if typ == 'LineString' else geometry['coordinates']
        for line in lines:
            if len(line) < 2:
                raise ValueError('degenerate coastline line')
            out.append([project(p, frame) for p in line])
    if not out:
        raise ValueError('empty coastline')
    if not all(math.isfinite(v) for line in out for p in line for v in p):
        raise ValueError('non-finite coastline')
    return out


@dataclass(frozen=True)
class Segment:
    x0: float
    z0: float
    x1: float
    z1: float

    def x_at(self, z):
        return self.x0+(z-self.z0)*(self.x1-self.x0)/(self.z1-self.z0)


def build_bands(lines, domain):
    """All source vertex Z coordinates are exact strip events.

    A west-facing open-Pacific seed and east-facing mainland seed determine
    parity. Reject unclosed/crossing geometry rather than stretching a coast.
    All interior coastline edge endpoints retain their source-interpolated X.
    """
    west, north, east, south = domain
    if not all(map(math.isfinite, domain)) or not west < east or not north < south:
        raise ValueError('invalid domain')
    starts, ends = defaultdict(list), defaultdict(list)
    events = {north, south}
    unique = set()
    for line in lines:
        for a, b in zip(line, line[1:]):
            if a[1] > b[1]:
                a, b = b, a
            if a[1] == b[1]:
                # Horizontal source edges delimit topology on adjacent bands.
                if north < a[1] < south:
                    events.add(a[1])
                continue
            seg = Segment(*a, *b)
            z0, z1 = max(seg.z0, north), min(seg.z1, south)
            if not z0 < z1:
                continue
            clipped = Segment(seg.x_at(z0), z0, seg.x_at(z1), z1)
            if any(x < west-EPS or x > east+EPS for x in (clipped.x0, clipped.x1)):
                raise ValueError(f'coast outside analysis window; cannot certify west/east seeds: {clipped}')
            if clipped in unique:
                raise ValueError('duplicate source coastline segment')
            unique.add(clipped)
            starts[z0].append(clipped)
            ends[z1].append(clipped)
            events.update((z0,z1))
    if not unique:
        raise ValueError('no coastline within analysis window')
    active = set()
    bands = []
    dry_area = wet_area = 0.0
    max_crossings = 0
    max_crossing_error = 0.0
    stations = sorted(events)
    for za, zb in zip(stations, stations[1:]):
        for s in ends[za]:
            active.remove(s)
        active.update(starts[za])
        zm = (za+zb)/2
        sorted_edges = sorted(active,key=lambda e:e.x_at(zm))
        max_crossings = max(max_crossings,len(sorted_edges))
        if not sorted_edges or len(sorted_edges)%2 != 1:
            raise ValueError(f'unresolved coastline parity at Z={zm:.8f}: {len(sorted_edges)} edges')
        xmid=[s.x_at(zm) for s in sorted_edges]
        if any(b-a<EPS for a,b in zip(xmid,xmid[1:])):
            raise ValueError(f'ambiguous overlapping coastline at Z={zm:.8f}')
        left=[west]+[s.x_at(za) for s in sorted_edges]+[east]
        right=[west]+[s.x_at(zb) for s in sorted_edges]+[east]
        if any(b<a-EPS for row in (left,right) for a,b in zip(row,row[1:])):
            raise ValueError(f'coastline edges cross inside band Z={za:.8f}..{zb:.8f}')
        spans = []
        for i, (x0,x1,y0,y1) in enumerate(zip(left,left[1:],right,right[1:])):
            # Width may legitimately collapse at a source vertex; no polygon gap.
            area=((x1-x0)+(y1-y0))*(zb-za)/2
            if area < -EPS:
                raise ValueError('negative strip area')
            if i%2: dry_area+=max(0,area)
            else: wet_area+=max(0,area)
            spans.append([x0,x1,y0,y1,'land' if i%2 else 'water'])
        # Analytic validation: every interior boundary comes directly from source.
        max_crossing_error=max(max_crossing_error, *(abs(spans[i][1]-s.x_at(za)) for i,s in enumerate(sorted_edges)), *(abs(spans[i][3]-s.x_at(zb)) for i,s in enumerate(sorted_edges)))
        bands.append({'z0':za,'z1':zb,'spans':spans})
    total=(east-west)*(south-north)
    if abs(dry_area+wet_area-total)>max(EPS,total*1e-9):
        raise ValueError('candidate does not partition entire domain')
    return bands, {'bandCount':len(bands),'coastlineSegments':len(unique),'maxDistinctCrossings':max_crossings,
                   'areaM2':total,'landAreaM2':dry_area,'waterAreaM2':wet_area,'unresolvedBands':0,
                   'partitionErrorM2':abs(dry_area+wet_area-total),'maxSourceBoundaryErrorM':max_crossing_error}


def horizontal_source_edges(lines, domain):
    west,north,east,south=domain
    return [[min(a[0],b[0]),max(a[0],b[0]),a[1]]
            for line in lines for a,b in zip(line,line[1:])
            if a[1]==b[1] and a[0]!=b[0] and north<=a[1]<south
            and min(a[0],b[0])<=east and max(a[0],b[0])>=west]


def independently_validate_rows(lines,bands,domain,step=.5):
    """Brute-force every half-world-metre row, independent of event sweep."""
    west,north,east,south=domain
    z=north+step/2
    stations=[b['z0'] for b in bands]
    edges=[(a,b) for line in lines for a,b in zip(line,line[1:]) if a[1]!=b[1]]
    checks=0
    maxerr=0.
    while z<south:
        expected=sorted(a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1])
                        for a,b in edges if min(a[1],b[1])<=z<max(a[1],b[1]))
        band=bands[bisect_right(stations,z)-1]
        t=(z-band['z0'])/(band['z1']-band['z0'])
        actual=[s[1]+(s[3]-s[1])*t for s in band['spans'][:-1]]
        if len(expected)!=len(actual) or len(expected)%2!=1:
            raise ValueError(f'independent row mismatch at {z}')
        err=max(abs(a-b) for a,b in zip(expected,actual))
        if err>EPS:raise ValueError(f'independent row mismatch at {z}: {err}')
        maxerr=max(maxerr,err)
        checks+=1
        z+=step
    return {'independentRows':checks,'independentRowMaxErrorM':maxerr,
            'independentRowStepM':step}


def bounds_for_rings(rings):
    pts = [p for ring in rings for p in ring]
    return [min(p[0] for p in pts),min(p[1] for p in pts),max(p[0] for p in pts),max(p[1] for p in pts)]


def overlap(a,b):
    return a[0]<=b[2] and a[2]>=b[0] and a[1]<=b[3] and a[3]>=b[1]


def projected_overlays(data, frame, domain, kind):
    """Overlay GIS bay boundaries as labels only; never cut/fill the coastline.

    All NWI polygons are reserved against game building placement pending review.
    Their data classification is retained, including deepwater/river classes.
    """
    out=[]
    for feature in data['features']:
        g=feature['geometry']
        if not g: raise ValueError(f'missing {kind} geometry')
        if g['type'] not in ('Polygon','MultiPolygon'): raise ValueError(f'unexpected {kind} geometry: {g["type"]}')
        polys=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
        p=feature['properties']
        for i,poly in enumerate(polys):
            rings=[[project(v,frame) for v in ring] for ring in poly]
            if not rings or any(len(ring)<4 or ring[0]!=ring[-1] for ring in rings):
                raise ValueError(f'unclosed/degenerate {kind} ring')
            if not all(math.isfinite(v) for ring in rings for point in ring for v in point):
                raise ValueError('non-finite polygon')
            bounds=bounds_for_rings(rings)
            if not overlap(bounds,domain): continue
            if kind=='wetland':
                identity=str(p.get('OBJECTID'))
                if not p.get('ATTRIBUTE') or not p.get('WETLAND_TYPE') or p.get('OBJECTID') is None:
                    raise ValueError('NWI source needs ATTRIBUTE, WETLAND_TYPE, OBJECTID')
                props={'sourceId':identity,'code':p['ATTRIBUTE'],'class':p['WETLAND_TYPE'],'noBuildingPlacement':True}
            else:
                if not p.get('name'): raise ValueError('bay source needs name')
                props={'sourceId':str(p.get('objectid')),'name':p['name'],'classificationOnly':True}
            out.append({**props,'polygonIndex':i,'bounds':bounds,'rings':rings})
    if not out: raise ValueError(f'no {kind} polygons in domain')
    return out


def on_ring(x,z,ring):
    for (a,b),(c,d) in zip(ring,ring[1:]):
        area=(c-a)*(z-b)-(d-b)*(x-a)
        if abs(area)<=EPS and min(a,c)-EPS<=x<=max(a,c)+EPS and min(b,d)-EPS<=z<=max(b,d)+EPS:return True
    return False


def ring_contains(x,z,ring):
    count=0
    for (a,b),(c,d) in zip(ring,ring[1:]):
        if min(b,d)<=z<max(b,d) and x<a+(z-b)*(c-a)/(d-b):count+=1
    return bool(count%2)


def overlay_contains(x,z,item):
    west,north,east,south=item['bounds']
    if not (west<=x<=east and north<=z<=south):return False
    rings=item['rings']
    # Conservative building policy: wetland boundary, including hole boundary,
    # is reserved while true hole interiors are not reserved by this overlay.
    if any(on_ring(x,z,r) for r in rings):return True
    return ring_contains(x,z,rings[0]) and not any(ring_contains(x,z,r) for r in rings[1:])


def classify_plan(candidate,x,z):
    west,north,east,south=candidate['domain']
    if not (west <= x <= east and north <= z < south):
        return {'surface':'unknown','noBuildingPlacement':True,'wetlands':[],'bayLabels':[]}
    bands=candidate['bands']
    band=bands[bisect_right([b['z0'] for b in bands],z)-1]
    t=(z-band['z0'])/(band['z1']-band['z0'])
    kind='unknown'
    for i,span in enumerate(band['spans']):
        a,b,c,d,cls=span
        lo=a+(c-a)*t;hi=b+(d-b)*t
        if lo<=x<hi or (i==len(band['spans'])-1 and x==hi):
            kind=cls;break
    wetlands=[{'code':o['code'],'class':o['class'],'sourceId':o['sourceId']} for o in candidate['wetlands'] if overlay_contains(x,z,o)]
    bay=[o['name'] for o in candidate['bayLabels'] if overlay_contains(x,z,o)]
    if (any(abs(x-(s[1]+(s[3]-s[1])*t))<=EPS for s in band['spans'][:-1])
        or any(abs(z-hz)<=EPS and a-EPS<=x<=b+EPS for a,b,hz in candidate.get('horizontalEdges',[]))):
        kind='shoreline'
    return {'surface':kind,'noBuildingPlacement':kind!='land' or bool(wetlands),'wetlands':wetlands,'bayLabels':bay}


def read_json(path):return json.loads(path.read_bytes())


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--coast',required=True,type=Path)
    p.add_argument('--bays',required=True,type=Path)
    p.add_argument('--wetlands',required=True,type=Path)
    p.add_argument('--frame',type=Path,help='optional current frame JSON; otherwise pinned git revision')
    p.add_argument('--private-output',required=True,type=Path,help='outside the git repo; source-derived candidate not redistributable')
    p.add_argument('--domain',nargs=4,type=float,default=DEFAULT_DOMAIN)
    args=p.parse_args(argv)
    raw_frame=args.frame.read_bytes() if args.frame else subprocess.check_output(['git','show',FRAME_REV+':'+FRAME_PATH])
    frame=json.loads(raw_frame)
    if frame['origin']!=[-117.163,32.716] or frame['horizontalScale']!=.125 or frame['verticalScale']!=.28:
        raise ValueError('unexpected frame: no implicit origin or scale changes')
    try:
        git_root=Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True,stderr=subprocess.DEVNULL).strip()).resolve()
    except subprocess.CalledProcessError:
        git_root=None
    if git_root and args.private_output.resolve().is_relative_to(git_root):
        raise ValueError('private source-derived geometry output cannot be stored inside git repo')
    raw={'coast':args.coast.read_bytes(),'bays':args.bays.read_bytes(),'wetlands':args.wetlands.read_bytes()}
    data={k:json.loads(v) for k,v in raw.items()}
    if any(d.get('type')!='FeatureCollection' or not d.get('features') for d in data.values()):raise ValueError('missing/invalid source FeatureCollection')
    domain=args.domain
    lines=projected_lines(data['coast'],frame)
    bands,metrics=build_bands(lines,domain)
    horizontal=horizontal_source_edges(lines,domain)
    metrics.update(independently_validate_rows(lines,bands,domain))
    metrics['horizontalSourceEdges']=len(horizontal)
    bay=projected_overlays(data['bays'],frame,domain,'bay')
    wetlands=projected_overlays(data['wetlands'],frame,domain,'wetland')
    candidate={'version':1,'kind':'coastal-plan-source','activation':'inactive','frameRevision':FRAME_REV,
               'frame':frame,'domain':domain,'sourceSha256':{'frame':sha256(raw_frame).hexdigest(),**{k:sha256(v).hexdigest() for k,v in raw.items()}},
               'verticalStatus':'unresolved: measured elevation/bathymetry + tidal datum required; no Y emitted',
               'layoutIdentity':'unchanged; consume as source for existing terrain IDs, no world writes',
               'bands':bands,'horizontalEdges':horizontal,'bayLabels':bay,'wetlands':wetlands,'metrics':{**metrics,'bayPolygonParts':len(bay),'wetlandPolygonParts':len(wetlands)}}
    args.private_output.parent.mkdir(parents=True,exist_ok=True)
    args.private_output.write_text(json.dumps(candidate,separators=(',',':'))+'\n')
    print(json.dumps({**candidate['metrics'],'privateOutput':str(args.private_output),'activation':candidate['activation']},indent=2))


if __name__=='__main__':main()
