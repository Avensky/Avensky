#!/usr/bin/env python3
"""Compact exact shoreline source into per-sector, on-demand XZ constraints.

No global triangle inflation, no elevation inference, no native world mutation.
The private #657 input stays the source of truth; exact endpoints are preserved.
"""
from bisect import bisect_right
from hashlib import sha256
from importlib.util import spec_from_file_location,module_from_spec
import argparse
import json
import math
from pathlib import Path
import subprocess

spec=spec_from_file_location('coastal_mesh',Path(__file__).with_name('build-coastal-plan-mesh.py'))
M=module_from_spec(spec);spec.loader.exec_module(M)
# Merge only redundant collinear samples within sub-nanometre game precision.
MERGE_TOL=1e-10


def lerp(a,b,t):return a+(b-a)*t


def spans_at(band,z):
    t=(z-band['z0'])/(band['z1']-band['z0'])
    return [(lerp(a,c,t),lerp(b,d,t),s) for a,b,c,d,s in band['spans']]


def cut_band(band,rect):
    x0,z0,x1,z1=rect
    lo=max(z0,band['z0']);hi=min(z1,band['z1'])
    if lo>=hi:return []
    cuts={lo,hi};a,b=band['z0'],band['z1']
    for l,r,ll,rr,_ in band['spans']:
        for x,y in ((l,ll),(r,rr)):
            if x==y:continue
            for w in (x0,x1):
                z=a+(w-x)*(b-a)/(y-x)
                if lo<z<hi:cuts.add(z)
    out=[]
    def clamp(x):return max(x0,min(x1,x))
    zs=sorted(cuts)
    for a,b in zip(zs,zs[1:]):
        middle=spans_at(band,(a+b)/2)
        front=spans_at(band,a);back=spans_at(band,b)
        # A span collapsing at an endpoint is retained iff it exists in the
        # positive-area interior. Therefore source spits are not discarded.
        spans=[[clamp(u),clamp(v),clamp(w),clamp(x),s]
               for (l,r,s),(u,v,_),(w,x,_) in zip(middle,front,back)
               if clamp(l)<clamp(r)]
        if not spans:raise ValueError('Empty local source band')
        out.append({'z0':a,'z1':b,'spans':spans})
    return out


def join(a,b):
    if a['z1']!=b['z0'] or len(a['spans'])!=len(b['spans']):return None
    t=(a['z1']-a['z0'])/(b['z1']-a['z0']);spans=[]
    for (l,r,ll,rr,s),(u,v,uu,vv,q) in zip(a['spans'],b['spans']):
        if s!=q or max(abs(ll-u),abs(rr-v),abs(lerp(l,uu,t)-ll),abs(lerp(r,vv,t)-rr))>MERGE_TOL:return None
        spans.append([l,r,uu,vv,s])
    return {'z0':a['z0'],'z1':b['z1'],'spans':spans}


def classify(bands,x,z):
    band=bands[bisect_right([b['z0'] for b in bands],z)-1]
    for lo,hi,s in spans_at(band,z):
        if lo<=x<hi:return s
    return None


def build_sector_bands(source,sector_size=250.):
    expected=M.validate_source(source)
    if not math.isfinite(sector_size) or sector_size<1:raise ValueError('Invalid sector size')
    west,north,east,south=source['domain'];tiles=[];total={'land':0.,'water':0.};unmerged=0;checks=0;error=0.
    for iz in range(math.floor(north/sector_size),math.ceil(south/sector_size)):
        z0,z1=max(north,iz*sector_size),min(south,(iz+1)*sector_size)
        row=[b for b in source['bands'] if b['z0']<z1 and b['z1']>z0]
        for ix in range(math.floor(west/sector_size),math.ceil(east/sector_size)):
            x0,x1=max(west,ix*sector_size),min(east,(ix+1)*sector_size)
            rect=[x0,z0,x1,z1];raw=[b for r in row for b in cut_band(r,rect)];unmerged+=len(raw);merged=[]
            for b in raw:
                candidate=join(merged[-1],b) if merged else None
                if candidate:merged[-1]=candidate
                else:merged.append(b)
            # Independently compare all original local event endpoints plus
            # midpoints with the compact version. A merge cannot erase topology.
            starts=[b['z0'] for b in merged]
            for b in raw:
                mid=(b['z0']+b['z1'])/2
                m=merged[bisect_right(starts,mid)-1]
                for z in (b['z0'],mid,b['z1']):
                    old,new=spans_at(b,z),spans_at(m,z)
                    if len(old)!=len(new) or any(s!=q for (_,_,s),(_,_,q) in zip(old,new)):
                        raise ValueError('Compact plan changed topology')
                    err=max(abs(a-c) for (a,b,_),(c,d,_) in zip(old,new))
                    err=max(err,max(abs(b-d) for (a,b,_),(c,d,_) in zip(old,new)))
                    if err>1e-8:raise ValueError('Compact plan altered source boundary')
                    error=max(err,error);checks+=1
            # Check full sector area and land/water areas without a mesh.
            for b in merged:
                for l,r,ll,rr,s in b['spans']:total[s]+=((r-l)+(rr-ll))*(b['z1']-b['z0'])/2
            uniform=(len(merged)==1 and len(merged[0]['spans'])==1)
            tiles.append({'sector':[ix,iz],'bounds':rect,'uniformSurface':merged[0]['spans'][0][4] if uniform else None,
                          'bands':[] if uniform else merged})
    residual={s:abs(total[s]-expected[s]) for s in total}
    if max(residual.values())>max(1e-7,sum(expected.values())*1e-10):raise ValueError('Compact plan changed source area')
    return {'version':1,'kind':'coastal-sector-bands','activation':'inactive','frameRevision':source['frameRevision'],
            'frame':source['frame'],'domain':source['domain'],'sourceSha256':source['sourceSha256'],
            'sectorSizeM':sector_size,'verticalStatus':'unresolved: no heights or collision','tiles':tiles,
            'metrics':{'sectorCount':len(tiles),'uniformSectors':sum(t['uniformSurface'] is not None for t in tiles),
                       'mixedSectors':sum(t['uniformSurface'] is None for t in tiles),'unmergedBands':unmerged,
                       'compactBands':sum(len(t['bands']) for t in tiles),'boundaryEndpointAndMidpointChecks':checks,
                       'maxBoundaryDifferenceM':error,'landWaterAreaResidualM2':residual}}


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--coast-plan',required=True,type=Path)
    p.add_argument('--private-output',required=True,type=Path);p.add_argument('--sector-size',type=float,default=250.)
    args=p.parse_args(argv);output=args.private_output.resolve()
    try:root=Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True,stderr=subprocess.DEVNULL).strip()).resolve()
    except subprocess.CalledProcessError:root=None
    if output.is_relative_to(Path(__file__).resolve().parents[2]) or root and output.is_relative_to(root):raise ValueError('Private constraints outside checkout only')
    if output.exists() or output==args.coast_plan.resolve():raise ValueError('Refuse to overwrite source/result')
    raw=args.coast_plan.read_bytes();result=build_sector_bands(json.loads(raw),args.sector_size)
    result['coastPlanSha256']=sha256(raw).hexdigest();output.parent.mkdir(parents=True,exist_ok=True)
    with output.open('x') as f:json.dump(result,f,separators=(',',':'));f.write('\n')
    print(json.dumps(result['metrics'],indent=2))


if __name__=='__main__':main()
