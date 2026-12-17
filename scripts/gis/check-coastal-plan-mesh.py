#!/usr/bin/env python3
"""Check classified horizontal mesh rows against private source; no native/elevation claim."""
import argparse
from bisect import bisect_left, bisect_right
import hashlib
from importlib.util import spec_from_file_location, module_from_spec
import json
from pathlib import Path

spec=spec_from_file_location('installed_coast',Path(__file__).with_name('check-installed-coastline.py'))
gate=module_from_spec(spec)
spec.loader.exec_module(gate)


def audit_mesh(plan, mesh, step=.5, tolerance=.001):
    gate.validate(plan,None)
    if not (0<step<=.5 and 0<=tolerance<=.001):
        raise ValueError('Expected <=1 mm tolerance and <= .5 m spacing')
    if mesh['frame']!=plan['frame'] or mesh['domain']!=plan['domain'] or mesh['sourceSha256']!=plan['sourceSha256']:
        raise ValueError('Incorrect source mesh binding')
    w,n,e,s=plan['domain'];bands=plan['bands']; starts=[b['z0'] for b in bands]
    rows=sorted({n+(i+.5)*step for i in range(int((s-n)/step)+1) if n+(i+.5)*step<s}
                |{(b['z0']+b['z1'])/2 for b in bands})
    classified={k:[[] for _ in rows] for k in ('land','water')}
    count=0
    for tile in mesh['tiles']:
        pts=[(x,0,z) for x,z in tile['verticesXZ']]
        for face in tile['faces']:
            surface=face['surface']; ids=face['indices']
            if surface not in classified or len(ids)!=3 or len(set(ids))!=3 or any(i<0 or i>=len(pts) for i in ids):
                raise ValueError('Malformed plan face')
            poly=[pts[i] for i in ids];zs=[p[2] for p in poly]
            for i in range(bisect_left(rows,min(zs)),bisect_left(rows,max(zs))):
                hit=gate.slice_poly(poly,rows[i])
                if hit: classified[surface][i].append(hit)
            count+=1
    errors={'excessLandM':0,'missingLandM':0,'excessWaterM':0,'missingWaterM':0}
    failures=0; micro_failures=0
    for i,z in enumerate(rows):
        expected_land=gate.band_intervals(bands[bisect_right(starts,z)-1],z)
        expected_water=gate.subtract([(w,e)],expected_land)
        actual_land=gate.clip(classified['land'][i],w,e)
        actual_water=gate.clip(classified['water'][i],w,e)
        values={'excessLandM':gate.width(gate.subtract(actual_land,expected_land)),
                'missingLandM':gate.width(gate.subtract(expected_land,actual_land)),
                'excessWaterM':gate.width(gate.subtract(actual_water,expected_water)),
                'missingWaterM':gate.width(gate.subtract(expected_water,actual_water))}
        failures+=max(values.values())>tolerance
        micro_failures+=max(values.values())>.000001
        for k,v in values.items():errors[k]=max(errors[k],v)
    return {'rows':len(rows),'planFaces':count,'failedRows':failures,'rowsAboveOneMicrometre':micro_failures,'toleranceM':tolerance,'maxAggregateRowDiscrepancyM':errors,
            'pass':failures==0,'scope':'classified horizontal mesh only; no elevation, collider, render budget, water, road or physical fit validation'}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--coast',required=True,type=Path);p.add_argument('--mesh',required=True,type=Path)
    a=p.parse_args();raw=a.coast.read_bytes();mesh_raw=a.mesh.read_bytes()
    mesh=json.loads(mesh_raw);sha=hashlib.sha256(raw).hexdigest()
    if mesh.get('coastPlanSha256')!=sha:raise ValueError('Exact input coast plan hash differs')
    result=audit_mesh(json.loads(raw),mesh)
    result['sha256']={'coast':sha,'mesh':hashlib.sha256(mesh_raw).hexdigest()}
    print(json.dumps(result,indent=2))
    return 0 if result['pass'] else 1


if __name__=='__main__':raise SystemExit(main())
