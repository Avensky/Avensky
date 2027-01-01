#!/usr/bin/env python3
"""Rebuild the I-5 North roadbed controls. Keep the original D24 tiles outside git.

Run with system GDAL, NumPy and SciPy:
  /usr/bin/python3 scripts/gis/i5-north-grade.py /path/to/cache [--fetch]
"""
import argparse
import json
from pathlib import Path
import runpy

import numpy as np

HERE = Path(__file__).resolve().parent
ROADS = HERE.parents[1]/'frontend/src/worldBuilder/roads'
TILES = {
    "491604":"42f7b2327b55551e9a47036221a83aa46bfcd035ff109635f5a65a9d67324642",
    "491605":"8fdd4f8d4a41b61dba8377bb7f2a52db5011e3486cdcfd453139241f39113f58",
    "492604":"7427e52a23df190a5f8c947d17c866d77d1428f8caa1d29287e202d7943523e9",
}
# The TIGER trace rides the inner shoulder near Palm. Follow the exposed
# northbound pavement there and pick up the county centerline after the exit.
PALM = [(14609,7083.3),(14660,7088),(14726,7099.6),(14796,7114.6),
        (14844,7128.7),(14884,7140.9)]


def build(cache, fetch):
    dem = runpy.run_path(str(HERE/'coronado-street-grades.py'))
    trace = json.loads((ROADS/'palmGridTrace.json').read_text())
    alignment = PALM + [(z,x) for x,z in reversed(trace['i5NB']) if z >= 14925]
    alignment.extend((z,x) for x,z in reversed(trace['i5CoronadoApproachNB']) if z > 15476)
    # Ground returns disappear below the Coronado overpass. Interpolate
    # between its open approaches instead of sampling the deck or the void.
    z = np.array([14609, *range(14620,15461,15), 14796, 14950,
                  *range(15490,15591,15), 15592], dtype=float)
    z = np.unique(z)
    center = np.interp(z, *np.transpose(alignment))
    slope = np.gradient(center,z)
    lateral = np.arange(-2,2.1,.5)/np.hypot(1,slope[:,None])
    east = center[:,None] + lateral
    south = z[:,None] - lateral*slope[:,None]
    pins = {f'USGS_OPR_CA_SanDiegoCo_D24_11SMS{k}.tif':v for k,v in TILES.items()}
    values,_ = dem['tile_samples'](east.ravel(),south.ravel(),cache,fetch,pins)
    block = values.reshape(east.shape)
    if not np.isfinite(block).all() or np.ptp(block,axis=1).max() > .4:
        raise ValueError("Invalid roadbed or large transverse step")
    heights = np.median(block,axis=1)
    if np.max(abs(np.diff(heights)/np.diff(z))) > .04:
        raise ValueError("Unexpected mainline grade")
    return [[int(t), round(float(h),3)] for t,h in zip(z,heights)]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    parser.add_argument('--fetch',action='store_true')
    args = parser.parse_args()
    args.cache.mkdir(parents=True,exist_ok=True)
    rows = build(args.cache,args.fetch)
    (ROADS/'i5NorthNavd88.json').write_text('[\n'+',\n'.join('  '+json.dumps(r) for r in rows)+'\n]\n')
