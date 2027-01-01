"""Extract 2025 TIGER/Line public-road candidates in the Coronado Village and SR-75 corridor.

Usage: python scripts/gis/coronado-grid.py EDGES.zip FACES.zip FACESMIL.zip OUTPUT.json
The optional county crosswalk can be regenerated with coronado-county-evidence.py.
Rebuild offline after downloading the three official archives from TIGER2025/{EDGES,FACES,FACESMIL}.
"""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import runpy
import struct
import zipfile

SOURCE = runpy.run_path(str(Path(__file__).with_name('logan-census.py')))
ARCHIVES = {
    'edges': ('tl_2025_06073_edges', 'de5146d9b1b36aa4d5069ad7e1669dfad81c11a9af8d6bbdfdf9eb0034aecc77'),
    'faces': ('tl_2025_06073_faces', 'f94beb3635e90b250d16592acda2c1d1a2de2882fdb34fca3fdaf37f4b955ce8'),
    'facesmil': ('tl_2025_us_facesmil', '51bf934937b51b6351fd77ecedc475a167e2dd82c9d36c1534f44eeda6ea6107'),
}
BOUNDS = (-117.24, 32.575, -117.102, 32.711)
STREET_KINDS = {'S1100', 'S1200', 'S1400', 'S1630', 'S1640'}
# Southbound from the existing surveyed guide at 7th to the south-side 9th street stop line.
TO_NINTH = [195704543, 612889611, 612889612, 612883678, 645483644, 195354881]
NINTH_STOPS = {423354153, 5248427}


def dbf_columns(archive, stem, names):
    with zipfile.ZipFile(archive) as data:
        db = data.read(stem + '.dbf')
    count, start, size = struct.unpack_from('<IHH', db, 4)
    columns = {}
    pos = 1
    for i in range(32, start - 1, 32):
        name = db[i:i + 11].split(b'\0')[0].decode('ascii')
        width = db[i + 16]
        columns[name] = slice(pos, pos + width)
        pos += width
    if pos != size:
        raise ValueError('Malformed TIGER attribute table')
    fields = [columns[name] for name in names]
    for i in range(count):
        rec = db[start + i*size:start + (i+1)*size]
        if rec[:1] == b' ':
            yield [rec[field].strip() for field in fields]


def sha256(path):
    with open(path, 'rb') as f:
        digest = hashlib.sha256()
        for chunk in iter(lambda: f.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def select_features(roads, civic_faces, military_faces):
    main = set(SOURCE['STRAND'] + SOURCE['FROM_NINTH'] + SOURCE['FROM_ORANGE'] + TO_NINTH)
    missing = main - roads.keys()
    if missing:
        raise ValueError(f'Missing corridor TLIDs {sorted(missing)}')
    bridge = set(SOURCE['CHAINS'][-2] + SOURCE['CHAINS'][-1])
    ends = defaultdict(set)
    for tlid, road in roads.items():
        for node in (road['from'], road['to']):
            ends[node].add(tlid)

    def off_base(road):
        # Edges along an installation boundary may adjoin civilian land on one side.
        return bool(road['faces'] - military_faces)

    village = {
        tlid for tlid, road in roads.items()
        if road['faces'] & (civic_faces - military_faces)
        and min(y for x, y in road['coordinates']) >= 32.666
        and tlid not in bridge
    }
    region = dict.fromkeys(village, 'village')
    region.update(dict.fromkeys(main, 'strand'))
    corridor_nodes = {node for tlid in main for node in (roads[tlid]['from'], roads[tlid]['to'])}
    for node in sorted(corridor_nodes):
        for tlid in sorted(ends[node] - region.keys()):
            road = roads[tlid]
            # 9th is the route endpoint. Include the crossing street but stop the trunk there.
            if node in NINTH_STOPS and road['name'] != '9th St':
                continue
            if not off_base(road) or tlid in bridge or not road['name'] and road['mtfcc'] != 'S1630':
                continue
            region[tlid] = 'strand'
            # Each approach extends to its next decision node. Degree-two TIGER
            # splits are not intersections. Never extend by a near-match in XY.
            end = road['to'] if road['from'] == node else road['from']
            while end not in corridor_nodes and len(ends[end]) == 2:
                nxt = next(iter(ends[end] - {tlid}))
                next_road = roads[nxt]
                if (nxt in region or nxt in bridge or next_road['name'] != road['name']
                        or not off_base(next_road)):
                    break
                region[nxt] = 'strand'
                tlid = nxt
                end = next_road['to'] if next_road['from'] == end else next_road['from']
    # 7th crosses SR-75 and local Palm in two distinct junctions separated by
    # a short public connector. Keep all surveyed arms at Palm's stop lines.
    palm_seventh = 5248316
    if 195704545 not in region or roads[195704545]['to'] != palm_seventh:
        raise ValueError('Lost the connector between the paired 7th intersections')
    for tlid in ends[palm_seventh]:
        region.setdefault(tlid, 'strand')
    return region, main


def build(edges, faces, facesmil):
    for label, path in [('edges', edges), ('faces', faces), ('facesmil', facesmil)]:
        if sha256(path) != ARCHIVES[label][1]:
            raise ValueError(f'{label} archive differs from the registered 2025 source')
    civic = {int(fid) for fid, place in dbf_columns(faces, ARCHIVES['faces'][0], ['TFID', 'PLACEFP'])
             if place == b'16378'}
    military = {int(fid) for fid, in dbf_columns(facesmil, ARCHIVES['facesmil'][0], ['TFID'])}
    candidates = {}
    for tlid, name, kind, coordinates, meta in SOURCE['streets'](edges, True, bounds=BOUNDS, topology=True):
        if kind not in STREET_KINDS:
            continue
        structure = 'surface-candidate'
        if meta['PASSFLG'] == 'B':
            structure = 'deck'
        elif meta['DECKEDROAD'] in {'A','B','H','R'} or meta['PASSFLG'] in {'T','F'}:
            structure = 'crossing-review'
        elif tlid in {195709843,195709847,195667533}:
            # Two transitions sharing a TNID with the surveyed Coronado Bridge
            # deck, plus the bay crossing on Coronado Bay Road.
            structure = 'crossing-review'
        elif kind == 'S1630':
            structure = 'ramp'
        candidates[tlid] = {
            'tlid':tlid, 'name':name, 'mtfcc':kind, 'from':int(meta['TNIDF']), 'to':int(meta['TNIDT']),
            'coordinates':coordinates, 'structure':structure,
            'faces':{int(meta[key]) for key in ('TFIDL','TFIDR') if meta[key]},
        }
    region, main = select_features(candidates, civic, military)
    roads, nodes = [], {}
    for tlid in sorted(region):
        road = candidates[tlid]
        road.pop('faces')
        points = [SOURCE['projected'](p) for p in road.pop('coordinates')]
        road.update(points=points, region=region[tlid], access='unverified',
                    corridorRole='mainline' if tlid in main else 'approach' if region[tlid] == 'strand' else 'grid')
        roads.append(road)
        for node, xy in ((road['from'], points[0]), (road['to'], points[-1])):
            junction = nodes.setdefault(node, {'id':node, 'point':xy, 'roads':[]})
            if junction['point'] != xy:
                raise ValueError(f'Conflicting endpoints for TNID {node}')
            if tlid not in junction['roads']:
                junction['roads'].append(tlid)
    for first,second in zip(TO_NINTH,TO_NINTH[1:]):
        if candidates[first]['to'] != candidates[second]['from']:
            raise ValueError('Discontinuous southbound chain at 9th')
    return {'version':1, 'toNinth': TO_NINTH, 'sources':{k:v[0] for k,v in ARCHIVES.items()}, 'roads':roads,
            'nodes':[nodes[n] for n in sorted(nodes)]}


def attach_county_evidence(grid, evidence):
    records = evidence['countyRows']
    grid['county'] = {k:v for k,v in evidence.items() if k != 'edges'}
    used = set()
    for road in grid['roads']:
        key = str(road['tlid'])
        if key not in evidence['edges']:
            continue
        signed, distance_m = evidence['edges'][key]
        used.add(key)
        source = [dict(zip(evidence['sourceFields'],records[str(abs(i))])) for i in signed]
        road['county'] = {'segments':signed,'maxDistanceM':distance_m}
        if any(r['DEDSTAT'] == 'P' or r['SEGCLASS'] in {'7','Z','M'} for r in source):
            road['access'] = 'private-or-restricted'
        elif any(r['SEGCLASS'] in {'P','W','A'} or r['DEDSTAT'] == 'A' for r in source):
            road['access'] = 'classification-review'
        elif all(r['DEDSTAT'] == 'D' and r['SEGSTAT'] in {'M','C'} and r['PENDING'] == 'N'
                 for r in source):
            road['access'] = 'dedicated-inventory'
    if used != set(evidence['edges']):
        raise ValueError('County evidence refers to edges outside selected TIGER scope')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ['edges','faces','facesmil','output']:
        parser.add_argument(field, type=Path)
    parser.add_argument('--county-evidence',type=Path,
                        default=Path(__file__).with_name('data')/'coronado-county-evidence.json')
    args = parser.parse_args()
    data = build(args.edges, args.faces, args.facesmil)
    attach_county_evidence(data,json.loads(args.county_evidence.read_text()))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, separators=(',',':')) + '\n')


if __name__ == '__main__':
    main()
