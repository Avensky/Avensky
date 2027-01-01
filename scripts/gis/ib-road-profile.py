"""Build gameplay elevation controls for 9th to Saturn from the IB ground survey.

Usage: python3 scripts/gis/ib-road-profile.py /path/to/Street-controls.csv [--check]
The source is the Imperial Beach D24 half-metre survey reduced to grade
controls. Only derived road heights go in the game. Retain the installed
9th Street crown as a vertical tie, independent of tide or water settings.
"""
import argparse
import bisect
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'frontend/src/worldBuilder/roads'
SOURCE = '8afd4cb74800d3011f42d4e91cef8165d895b593a9b2ad2f4958bb1d3e3da9a9'


def build(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE:
        raise ValueError('Expected the reviewed IB street control export')
    with source.open(newline='') as f:
        rows = list(csv.DictReader(f))
    anchor = next(float(r['navd88_m']) for r in rows if r['site'] == 'J107')
    trace = json.loads((ROOT / 'palmGridTrace.json').read_text())

    def profile(names, field, west, east, spacing):
        # Work on monotonic, at-grade sections only. The export splits
        # ranges at structures and other areas that need a separate fit.
        values = sorted({(float(r[field]),float(r['navd88_m'])) for r in rows
                         if r['street'] in names and west <= float(r[field]) <= east})
        if not values or max(b[0]-a[0] for a,b in zip(values,values[1:])) > 10.001:
            raise ValueError('Missing road profile or unreviewed crossing')
        def height(s):
            i = max(1,min(len(values)-1,bisect.bisect_left(values,(s,))))
            (a,ya),(b,yb) = values[i-1:i+1]
            if b == a or s < a-.01 or s > b+.01:
                raise ValueError('Incomplete or multilevel profile')
            return ya+(yb-ya)*(s-a)/(b-a)
        # Filter centimetre-scale sampling noise over 12 metres, but keep
        # actual intersections and the two shared route endpoints.
        first,last = values[0][0],values[-1][0]
        stations = list(range(round(first)+spacing,round(last)-spacing//2,spacing))
        smooth = [[s,round(sum(height(s+k) for k in range(-6,7))/13-anchor,4)]
                  for s in stations]
        return [[first,round(values[0][1]-anchor,4)],*smooth,[last,round(values[-1][1]-anchor,4)]]

    # The route frame and survey differ slightly in X/Z. Tie each axis
    # to the exact game intersections, never snap the installed 9th seam.
    south = trace['coronadoWest'] + trace['imperialBeachWest'][1:]
    named = {r['site']:round(float(r['navd88_m'])-anchor,4) for r in rows if r['site']}
    boulevard = profile({'Imperial Beach Blvd','Coronado Ave'}, 'x_m',4546.83,6569.70,20)
    saturn = profile({'Saturn Blvd'},'z_m',14861.06,15471.32,20)
    if not any(s == trace['saturn'][-1] for s in south) or boulevard[-1][1] != saturn[-1][1]:
        raise ValueError('Saturn intersection does not close')
    return dict(boulevard=lock_junctions(boulevard,rows,named),saturn=saturn)


def lock_junctions(profile,rows,named):
    # Use unfiltered tie values instead of interpolating across cross streets.
    for site in ('J115','J123','J132','J142','J153','J171','J181','J227','J242'):
        x = float(next(r['x_m'] for r in rows if r['site'] == site))
        profile = [r for r in profile if abs(r[0]-x)>8] + [[x,named[site]]]
    return sorted(profile)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('controls',type=Path)
    parser.add_argument('--check',action='store_true')
    args = parser.parse_args()
    result = json.dumps(build(args.controls),separators=(',',':')).replace('],[','],\n[')+'\n'
    target = ROOT / 'ibRoadRise.json'
    if args.check:
        if result != target.read_text():
            raise ValueError('Stale road profile')
    else:
        target.write_text(result)
