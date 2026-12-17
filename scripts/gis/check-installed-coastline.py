#!/usr/bin/env python3
"""Independent row-wise gate comparing installed natural terrain at sea level to #657's exact coastal source.

Only a supplied, explicitly approved freshwater polygon can excuse dry-to-wet
change. Never excuses land fill. No runtime writes or source redistribution.
"""
import argparse
from bisect import bisect_left, bisect_right
import hashlib
import json
import math
from pathlib import Path

EPS = 1e-8
DEFAULT_PREFIXES = ('binational-land-', 'south-bay-coast-')


def union(intervals):
    out=[]
    for a,b in sorted((a,b) for a,b in intervals if b-a>EPS):
        if out and a<=out[-1][1]+EPS:
            out[-1]=(out[-1][0],max(b,out[-1][1]))
        else:
            out.append((a,b))
    return out


def subtract(a,b):
    """Sorted disjoint interval difference."""
    out=[]
    for lo,hi in a:
        for x,y in b:
            if y<=lo: continue
            if x>=hi: break
            if x>lo: out.append((lo,min(hi,x)))
            lo=max(lo,y)
            if lo>=hi: break
        if hi-lo>EPS: out.append((lo,hi))
    return out


def clip(intervals, west, east):
    return union((max(west,a),min(east,b)) for a,b in intervals)


def width(intervals):
    return sum(b-a for a,b in intervals)


def world_point(obj,p):
    yaw=math.radians(obj.get('yaw',0))
    c,s=math.cos(yaw),math.sin(yaw)
    x,y,z=[v*d for v,d in zip(p,obj['size'])]
    a,b,d=obj['position']
    return a+x*c+z*s,b+y,d-x*s+z*c


def natural_faces(world,prefixes=DEFAULT_PREFIXES):
    for obj in world['authored_layout']['objects']:
        g=obj.get('terrain')
        if not (obj.get('solid') and g and obj['id'].startswith(prefixes)):
            continue
        if g.get('surface') not in (None,'grass','dirt','sand','mud') or g.get('traffic'):
            continue
        n=g['columns']; p=[world_point(obj,q) for q in g['points']]
        if n<2 or len(p)%n or len(p)<2*n or any(not math.isfinite(v) for q in p for v in q):
            raise ValueError('Invalid terrain grid: '+obj['id'])
        for a in range(len(p)-n):
            if (a+1)%n==0: continue
            b=a+n
            yield [p[a],p[b],p[a+1]]
            yield [p[a+1],p[b],p[b+1]]


def clip_dry(poly,level):
    out=[]
    for a,b in zip(poly[-1:]+poly[:-1],poly):
        da=a[1]-level; db=b[1]-level
        if (da>0)!=(db>0):
            t=da/(da-db)
            out.append(tuple(x+t*(y-x) for x,y in zip(a,b)))
        if db>0: out.append(b)
    return out


def slice_poly(poly,z):
    # Half-open crossing rule; sample rows avoid source event boundaries.
    hits=[]
    for a,b in zip(poly,poly[1:]+poly[:1]):
        if min(a[2],b[2])<=z<max(a[2],b[2]):
            hits.append(a[0]+(z-a[2])*(b[0]-a[0])/(b[2]-a[2]))
    return (min(hits),max(hits)) if len(hits)>=2 else None


def band_intervals(band,z):
    t=(z-band['z0'])/(band['z1']-band['z0'])
    return union((a+(c-a)*t,b+(d-b)*t) for a,b,c,d,kind in band['spans'] if kind=='land')


def ring_intervals(ring,z):
    hits=sorted(a+(z-b)*(c-a)/(d-b)
                for (a,b),(c,d) in zip(ring,ring[1:]) if min(b,d)<=z<max(b,d))
    if len(hits)%2: raise ValueError('Invalid river polygon parity')
    return union(zip(hits[::2],hits[1::2]))


def river_intervals(mask,z):
    if mask is None: return []
    return union(v for poly in mask['polygons'] for v in subtract(
        ring_intervals(poly[0],z),union(v for ring in poly[1:] for v in ring_intervals(ring,z))))


def validate(plan,mask):
    if plan.get('kind')!='coastal-plan-source' or plan.get('version')!=1:
        raise ValueError('Expected #657 coastal-plan-source v1')
    frame=plan['frame']
    if frame.get('origin')!=[-117.163,32.716] or frame.get('horizontalScale')!=.125:
        raise ValueError('Unexpected world frame')
    if plan['metrics'].get('unresolvedBands')!=0:
        raise ValueError('Coastline has unresolved bands')
    west,north,east,south=plan['domain']
    if not west<east or not north<south: raise ValueError('Invalid domain')
    prev=north
    for band in plan['bands']:
        if abs(band['z0']-prev)>EPS or band['z1']<=band['z0']:
            raise ValueError('Invalid band coverage')
        if not band['spans'] or any(s[4] not in ('land','water') for s in band['spans']):
            raise ValueError('Invalid source surfaces')
        for i,j in ((0,1),(2,3)):
            edge=west
            for s in band['spans']:
                if abs(s[i]-edge)>EPS or s[j]<s[i]-EPS:
                    raise ValueError('Source spans do not partition domain')
                edge=s[j]
            if abs(edge-east)>EPS: raise ValueError('Incomplete source span coverage')
        prev=band['z1']
    if abs(prev-south)>EPS: raise ValueError('Incomplete source band coverage')
    if mask is not None:
        if mask.get('kind')!='approved-freshwater-river-exception' or mask.get('frame')!=frame or not mask.get('approvalReference') or not mask.get('polygons'):
            raise ValueError('River exception must be explicit and use the same frame')
        for poly in mask['polygons']:
            if not poly: raise ValueError('Empty river polygon')
            for ring in poly:
                if len(ring)<4 or ring[0]!=ring[-1] or any(len(p)!=2 or not all(math.isfinite(v) for v in p) for p in ring):
                    raise ValueError('Invalid river ring')


def audit(plan,world,mask=None,step=.5,tolerance=.1,sea_level=0,prefixes=DEFAULT_PREFIXES):
    if not (0<step<=.5 and 0<=tolerance<=.1 and math.isfinite(sea_level)):
        raise ValueError('Use <=0.5 m row spacing and <=0.1 m aggregate row tolerance')
    validate(plan,mask)
    w,n,e,s=plan['domain']; bands=plan['bands']; starts=[b['z0'] for b in bands]
    rows=sorted({n+(i+.5)*step for i in range(math.ceil((s-n)/step)) if n+(i+.5)*step<s}
                |{(b['z0']+b['z1'])/2 for b in bands})
    coverage=[[] for _ in rows]; dry=[[] for _ in rows]; count=0
    for face in natural_faces(world,prefixes):
        zs=[p[2] for p in face]
        if max(zs)<=n or min(zs)>=s or max(p[0] for p in face)<w or min(p[0] for p in face)>e: continue
        count+=1; dry_poly=clip_dry(face,sea_level)
        for i in range(bisect_left(rows,min(zs)),bisect_left(rows,max(zs))):
            full=slice_poly(face,rows[i])
            if full: coverage[i].append(full)
            part=slice_poly(dry_poly,rows[i]) if len(dry_poly)>=3 else None
            if part: dry[i].append(part)
    if not count: raise ValueError('No natural terrain faces in domain')
    result={'rows':len(rows),'candidateFaces':count,'failedRows':0,
            'maxMissingBedWidthM':0,'maxUnauthorizedDryingM':0,'maxUnauthorizedFloodingM':0,
            'maxPermittedRiverCutM':0}
    examples=[]
    for i,z in enumerate(rows):
        source=band_intervals(bands[bisect_right(starts,z)-1],z)
        actual=clip(dry[i],w,e); cover=clip(coverage[i],w,e)
        missing=subtract([(w,e)],cover)
        fill=subtract(actual,source); flood=subtract(source,actual)
        permitted=clip(river_intervals(mask,z),w,e)
        unauthorized=subtract(flood,permitted)
        values={'maxMissingBedWidthM':width(missing),'maxUnauthorizedDryingM':width(fill),
                'maxUnauthorizedFloodingM':width(unauthorized),
                'maxPermittedRiverCutM':width(flood)-width(unauthorized)}
        for k,v in values.items(): result[k]=max(result[k],v)
        if max(values[k] for k in ('maxMissingBedWidthM','maxUnauthorizedDryingM','maxUnauthorizedFloodingM'))>tolerance+EPS:
            result['failedRows']+=1
            if len(examples)<12: examples.append({'z':z,**values})
    result.update(pass_=result['failedRows']==0,examples=examples,seaLevelM=sea_level,toleranceM=tolerance,
                  scope='horizontal terrain waterline only; no visual water, structures, runtime collider, depth or routing acceptance')
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--coast',required=True,type=Path);p.add_argument('--world',required=True,type=Path)
    p.add_argument('--river',type=Path,help='explicit approved freshwater mask; omit to allow no exception')
    p.add_argument('--sea-level',type=float,default=0)
    p.add_argument('--step',type=float,default=.5);p.add_argument('--tolerance',type=float,default=.1)
    p.add_argument('--ground-prefix',action='append',help='explicit natural terrain object prefixes; defaults to the current generator')
    args=p.parse_args()
    paths={k:v for k,v in [('coast',args.coast),('world',args.world),('river',args.river)] if v}
    raw={k:v.read_bytes() for k,v in paths.items()}
    data={k:json.loads(v) for k,v in raw.items()}
    result=audit(data['coast'],data['world'],data.get('river'),args.step,args.tolerance,args.sea_level,
                 tuple(args.ground_prefix) if args.ground_prefix else DEFAULT_PREFIXES)
    result['sha256']={k:hashlib.sha256(v).hexdigest() for k,v in raw.items()}
    print(json.dumps(result,indent=2))
    return 0 if result['pass_'] else 1


if __name__=='__main__': raise SystemExit(main())
