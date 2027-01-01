"""Attach 2023 federal highway inventory counts to fully matched state-route traces.

python scripts/gis/coronado-through-lanes.py hpms.json coronadoStreetGrid.json coronadoIsland.json > coronadoThroughLanes.json
Fetch hpms.json with the exact HTTPS query printed by --source. Only the matched
inventory attributes and source IDs are retained. Count scope follows FHWA HPMS
Data Items 3 and 7. A two-way section reports its total across both directions.
"""
import json
import math
from pathlib import Path
import runpy
import sys
import urllib.parse

SERVICE = 'https://geo.dot.gov/server/rest/services/Hosted/HPMS_FULL_CA_2023/FeatureServer/0'
QUERY = dict(f='json', geometry='-117.202,32.578,-117.110,32.710', geometryType='esriGeometryEnvelope',
             inSR=4326, outSR=4326, spatialRel='esriSpatialRelIntersects', where='route_number IN (75,282) AND through_lanes>0',
             outFields='objectid,routeid,route_number,facility_type,through_lanes', returnGeometry='true',
             resultRecordCount=2000, geometryPrecision=6)
URL = SERVICE + '/query?' + urllib.parse.urlencode(QUERY)
PROJECT = runpy.run_path(str(Path(__file__).with_name('logan-census.py')))['projected']
MAX_DISTANCE = 7.0
MIN_TANGENT = math.cos(math.radians(18))


def records(data):
    if data.get('exceededTransferLimit') or data.get('spatialReference', {}).get('wkid') != 4326:
        raise ValueError('Incomplete inventory or unrecognized horizontal coordinates')
    # Index the federal line segments in 64 m map cells, including the
    # tolerance envelope. Candidate filtering and station checks are metric.
    index = {}
    for f in data['features']:
        a = f['attributes']
        if a['route_number'] not in (75, 282) or a['facility_type'] not in (1, 2) or not a['through_lanes']:
            continue
        attrs = (a['route_number'], a['facility_type'], a['through_lanes'], a['objectid'])
        for path in f['geometry']['paths']:
            points = [PROJECT(pt) for pt in path]
            for p, q in zip(points, points[1:]):
                dx, dz = q[0]-p[0], q[1]-p[1]
                length = math.hypot(dx, dz)
                if length < .01:
                    continue
                seg = (p, dx/length, dz/length, length, attrs)
                lo = [math.floor((min(v,w)-MAX_DISTANCE)/64) for v,w in zip(p,q)]
                hi = [math.floor((max(v,w)+MAX_DISTANCE)/64) for v,w in zip(p,q)]
                for ix in range(lo[0], hi[0]+1):
                    for iz in range(lo[1], hi[1]+1):
                        index.setdefault((ix, iz), []).append(seg)
    return index


def section(grid, island, source):
    index = records(source)
    routes = set(abs(ref) for ref in island['toBridge'] + island['fromBridge'])
    edges = []
    for road in grid['roads']:
        # Identify the candidate facility first; spatial distance alone could
        # otherwise transfer a highway count to an alley or parallel frontage.
        permitted = set()
        if road['corridorRole'] == 'mainline' or road['tlid'] in routes:
            permitted.add(75)
        if road['region']=='village' and road['name'] in ('3rd St','4th St','Alameda Blvd'):
            permitted.add(282)
        if not permitted or road['access'] in ('private-or-restricted', 'classification-review'):
            continue
        observed, refs, max_gap = set(), set(), 0
        def station(p, dx, dz):
            hits = []
            for q, ux, uz, length, attrs in index.get((math.floor(p[0]/64),math.floor(p[1]/64)),[]):
                if attrs[0] not in permitted or abs(dx*ux+dz*uz) < MIN_TANGENT:
                    continue
                along = max(0, min(length, (p[0]-q[0])*ux + (p[1]-q[1])*uz))
                gap = math.hypot(p[0]-q[0]-along*ux, p[1]-q[1]-along*uz)
                if gap <= MAX_DISTANCE:
                    hits.append((gap, attrs))
            if not hits:
                return False
            hits.sort()
            closest, attr = hits[0]
            plausible = [a for d,a in hits if d<=closest+1]
            if any(a[:3] != attr[:3] for a in plausible):
                return False
            observed.add(attr[:3])
            refs.update(a[3] for a in plausible)
            return closest

        valid = True
        for p,q in zip(road['points'],road['points'][1:]):
            length = math.dist(p,q)
            if length < .01:
                continue
            dx, dz = (q[0]-p[0])/length, (q[1]-p[1])/length
            steps = math.ceil(length/5)
            for i in range(steps+1):
                gap = station([p[0]+dx*i*length/steps,p[1]+dz*i*length/steps],dx,dz)
                if gap is False:
                    valid = False
                    break
                max_gap = max(max_gap, gap)
            if not valid:
                break
        if valid and len(observed)==1:
            route,facility,count=observed.pop()
            edges.append(dict(tlid=road['tlid'],route=route,facility=facility,throughTotal=count,
                              maxDistanceM=round(max_gap,2),objects=sorted(refs)))
    return dict(year=2023,source=SERVICE,manual='https://www.fhwa.dot.gov/Policyinformation/hpms/fieldmanual/page05.cfm',
                maxDistanceM=MAX_DISTANCE,maxStationStepM=5,maxTangentAngleDegrees=18,edges=edges)


if __name__ == '__main__':
    if sys.argv[1:]==['--source']:
        print(URL)
    else:
        hpms, grid, island = (json.loads(Path(p).read_text()) for p in sys.argv[1:])
        print(json.dumps(section(grid,island,hpms),separators=(',',':')))
