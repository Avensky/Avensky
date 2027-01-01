"""Recover northbound traveled-way edges and the checkpoint's paved shoulder.

Run with the project root, a directory of the pinned public NAIP crops from
cays-repair-imagery.json, and the destination JSON. No room mesh is required.
Station increases northward from the prior Cays survey. Profile gaps preserve
two separate structure and intersection reviews.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.interpolate import LSQUnivariateSpline

SOURCES = Path(__file__).with_name('cays-repair-imagery.json')
# Approximate observed eastern concrete edge relative to the existing public
# center guide. These are only search windows; picks use local image gradients.
ANCHORS = [(9350,-.5),(9400,.4),(9460,1.2),(9580,.4),(9640,1.4),(9720,3.8),
           (9800,6.4),(9840,7.4),(9920,5.8),(9980,5.3),(10040,6.0),(10140,11.8),
           (10200,11.0),(10260,11.8),(10336,11.4),(10350,11.4)]
SPANS = [('south-of-cays-crossing',10336,10158),('between-crossings',10018,9584),
         ('north-of-coronado-bay-road',9446,9364)]
NORTH_HOLDS = [('57 0332L',10158,10018),('57 0333',9584,9446)]


def read_crops(cache):
    sources=json.loads(SOURCES.read_text())
    crops=[]
    for metadata in sources:
        path=cache/metadata['file']
        if hashlib.sha256(path.read_bytes()).hexdigest()!=metadata['sha256']:
            raise ValueError('Unrecognized pixels in '+path.name)
        pixels=np.asarray(Image.open(path).convert('L'),dtype=float)
        if pixels.shape!=(metadata['height'],metadata['width']):
            raise ValueError('Unrecognized dimensions in '+path.name)
        crops.append((metadata,pixels))
    return sources,crops


def local_fit(z, stations, offsets, radius=18.):
    ds=stations-z
    use=(abs(ds)<=radius)&np.isfinite(offsets)
    if np.sum(use)<4 or np.min(abs(ds[use]))>5:raise ValueError(f'No edge control near {z:g}')
    # Two robust fits reject pixels on vehicles and individual shoulder patches.
    weight=1/(1+(ds[use]/(radius*.52))**2)
    mat=np.column_stack([np.ones(np.sum(use)),ds[use],ds[use]**2])
    values=offsets[use]
    for _ in range(3):
        fit=np.linalg.lstsq(mat*weight[:,None],values*weight,rcond=None)[0]
        residual=abs(mat@fit-values)
        weight*=np.minimum(1,.19/np.maximum(.01,residual))
    return float(fit[0])


def highway_edge(stations, offsets):
    """C2 spline with one knot every ~24 m, robust to occluded road edges."""
    valid=np.isfinite(offsets)
    zs=stations[valid]; xs=offsets[valid]
    if len(zs)<10 or np.diff(zs).max()>9:
        raise ValueError('Insufficient edge pixels for highway curve')
    divisions=max(2,round((zs[-1]-zs[0])/24))
    knots=np.linspace(zs[0],zs[-1],divisions+1)[1:-1]
    weights=np.ones(len(zs))
    for _ in range(5):
        spline=LSQUnivariateSpline(zs,xs,knots,w=weights)
        errors=np.abs(spline(zs)-xs)
        weights=np.minimum(1,.17/np.maximum(.01,errors))
    return spline


def build(repo,cache):
    sources,crops=read_crops(cache)
    roads=repo/'frontend/src/worldBuilder/roads'
    route_path=roads/'strandNorth.json'
    route=np.array(json.loads(route_path.read_bytes()))
    route=route[np.argsort(route[:,1])]
    px=lambda z:np.interp(z,route[:,1],route[:,0])
    old=json.loads((roads/'caysNorthSurvey.json').read_text())['knots'][0]
    if old[0]!=10336:raise ValueError('Cays registration moved')
    def referenced_station(z):
        nodes=route[(route[:,1]>z)&(route[:,1]<10336)]
        seq=np.vstack([[px(z),z],nodes,[px(10336),10336]])
        return float(np.linalg.norm(np.diff(seq,axis=0),axis=1).sum())
    spans=[]
    for key,south,north in SPANS:
        # Sample beyond span ends for boundary derivatives. No road is generated
        # in this margin, and no fit on one side reads pixels across the hold.
        stations=np.arange(north-7,south+8,dtype=float)
        east=[];west=[];shoulder=[]
        col=np.arange(-15,22.001,.1)
        for z in stations:
            query=np.arange(z-4,z+4.01,1.)
            center=px(query)
            readings=[]
            for t,x in zip(query,center):
                meta,img=next((m,im) for m,im in crops if m['z0']<=t<m['z0']+.5*m['height'])
                readings.append(map_coordinates(img,[(t-meta['z0'])*2-.5+np.zeros(len(col)),
                    (x+col-meta['x0'])*2-.5],order=1))
            scan=np.median(readings,axis=0)
            grad=gaussian_filter1d(scan,3.5,order=1)/.1
            target=np.interp(z,*zip(*ANCHORS))
            pick=np.where(abs(col-target)<1.45)[0]
            er=pick[np.argmin(grad[pick])]
            ex=col[er]
            slope=(px(z+2)-px(z-2))/4
            lateral=np.hypot(1,slope)
            # Width gate plus the sign of the concrete/soil return rejects the
            # similarly strong gradient along the far side of the median curb.
            wl=np.where(((ex-col)/lateral>6.75)&((ex-col)/lateral<7.65))[0]
            wl=wl[np.argmax(grad[wl])]
            edge_e=px(z)+ex if grad[er]<-12 else np.nan
            edge_w=px(z)+col[wl] if grad[wl]>5 else np.nan
            east.append(edge_e);west.append(edge_w)
            sh=np.nan
            if key=='north-of-coronado-bay-road':
                # Dark paved shoulder to the lighter dirt strip; the independent
                # bike path lies another strip east and is outside this window.
                cand=np.where(((col-ex)/lateral>2.25)&((col-ex)/lateral<3.65))[0]
                i=cand[np.argmax(grad[cand])]
                if grad[i]>3.8: sh=px(z)+col[i]
            shoulder.append(sh)
        est=np.asarray(east);wst=np.asarray(west);shr=np.asarray(shoulder)
        # Preserve independently established wheel/shoulder controls on the
        # checkpoint. Fit the two longer open-road spans to continuous curves.
        if key=='north-of-coronado-bay-road':
            west_at=lambda z:local_fit(z,stations,wst)
            east_at=lambda z:local_fit(z,stations,est)
        else:
            west_at=highway_edge(stations,wst)
            east_at=highway_edge(stations,est)
        output=[];errors=[];raw=[]
        for z in range(south,north-1,-2):
            l=float(west_at(z));r=float(east_at(z))
            if key=='south-of-cays-crossing' and z>south-22:
                # Match both the value and first derivative of the earlier photo
                # survey. The small residual decays smoothly over 22 metres.
                dz=z-south; t=-dz/22
                for j,(edge,v,dv) in enumerate([(west_at,old[1],old[3]),(east_at,old[2],old[4])]):
                    base=edge(south)
                    tangent=edge.derivative()(south)
                    correction=(v-base)*(1-3*t*t+2*t*t*t)+(dv-tangent)*dz*(1-t)**2
                    if j==0:l+=correction
                    else:r+=correction
            idx=int(z-stations[0]);a=wst[idx];b=est[idx]
            if np.isfinite(a) and np.isfinite(b):errors.extend([abs(a-l),abs(b-r)])
            raw.append([int(z),round(a,2) if np.isfinite(a) else None,round(b,2) if np.isfinite(b) else None,
                        round(shr[idx],2) if np.isfinite(shr[idx]) else None])
            s=local_fit(z,stations,shr) if key=='north-of-coronado-bay-road' else None
            normal=np.hypot(1,(px(z+2)-px(z-2))/4)
            if not 6.6<(r-l)/normal<7.9:raise ValueError(f'Unconfirmed lane width at {z}')
            if s is not None and not 2.0<(s-r)/normal<3.85:raise ValueError(f'Unconfirmed shoulder at {z}')
            output.append([z,round(l,3),round(r,3),round(s,3) if s is not None else None])
        spans.append(dict(id=key,station0M=round(referenced_station(south),3),
                          sections=output,picks=raw,p95EdgeResidualM=round(float(np.quantile(errors,.95)),3)))
    return dict(version=1,source={'survey':'USDA 2022 California NAIP, CDFW public natural-color image service',
                 'sourcePixelM':.6,'crs':'EPSG:6340','images':sources,
                 'routeSha256':hashlib.sha256(route_path.read_bytes()).hexdigest()},
                spans=spans,holds=[dict(source=id,southZ=hi,northZ=lo) for id,hi,lo in NORTH_HOLDS])


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('repo','cache','output'):p.add_argument(name,type=Path)
    args=p.parse_args()
    args.output.write_text(json.dumps(build(args.repo,args.cache),separators=(',',':'),allow_nan=False)+'\n')
