#!/usr/bin/env python3
"""Bake the eight source-reviewed terrain cells required by the Cays vehicle footprint.

Each 10 m page is sampled in EPSG:6340 from the pinned 2024 half-metre terrain.
Aerial review covers each entire cell. Ground underneath an original asphalt
triangle is lowered only as necessary to keep the physical pavement on top.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

import numpy as np
from scipy.optimize import linprog

from cays_installed_surface import read_layers, COLLISION_PIN


# The list is bounded to the road-speed stopping horizon of the actual repair.
# The aerial review in cays-bay-ground-imagery.json identifies its source.
CELLS = ((486900,3610380), (486880,3610440), (486880,3610450), (486870,3610460),
         (486860,3610480), (486830,3610470), (486890,3610420), (486850,3610510))


def triangulation(u,v):
    """Vertex offsets and barycentric weights; matches add_street_ground."""
    # Native input NW, SW, NE, SE, diagonal SW to NE.
    if u+v <= 1.:
        return [(0,0,1.-u-v),(0,1,v),(1,0,u)]
    return [(1,1,u+v-1.),(1,0,1.-v),(0,1,1.-u)]


def bake(repo,cache,room):
    folder=repo/'scripts/gis'
    sys.path.insert(0,str(folder.resolve()))
    spec=importlib.util.spec_from_file_location('cays_dem',folder/'coronado-street-grades.py')
    grade=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(grade)
    meta=json.loads((repo/'frontend/src/worldBuilder/roads/coronadoStreetGrades.json').read_bytes())['source']
    origin=np.array(grade.ORIGIN)
    keys=sorted({(e+dx,n-dy) for e,n in CELLS for dx in (0,5,10) for dy in (0,5,10)})
    keys_index={v:i for i,v in enumerate(keys)}
    grid=np.array(keys)
    xy=(grid-origin)*np.array([1.,-1.])
    raw,tile_pins=grade.tile_samples(*xy.T,cache,False,meta['tilesSha256'])
    if not np.isfinite(raw).all():raise ValueError('Missing ground vertices')
    source=raw-2.
    layer=read_layers(room,grade.ORIGIN,xy)
    limits=[]
    R=[];P=[];geometry=[];ranges={};review={}
    for e,n in CELLS:
        z=origin[1]-n
        x=e-origin[0]
        key=(e,n)
        distances=[float(np.hypot(xb-np.clip(xb,e,e+10),yb-np.clip(yb,n-10,n)))
                   for xb,yb in meta['structureReviewPointsEPSG6340'].values()]
        if min(distances)<=meta['structureReviewRadiusM']:
            raise ValueError('Structure footprint calibration required.')
        uv=np.linspace(0.,10.,41)
        uu,vv=np.meshgrid(uv,uv)
        samples=np.column_stack([x+uu.ravel(),z+vv.ravel()])
        h,_=grade.tile_samples(*samples.T,cache,False,meta['tilesSha256'])
        if not np.isfinite(h).all():raise ValueError('Nodata in terrain cell.')
        ranges[key]=[round(float(h.min()),3),round(float(h.max()),3)]
        road=layer[2].query(samples)
        earth=layer[1].query(samples)
        live=np.isfinite(road)&(~np.isfinite(earth)|(road>=earth-.015))
        review[key]={'points':len(h),'pavementSamples':int(live.sum()),'structureClearanceM':round(min(distances),2)}
        for i,(u,v) in enumerate(zip(uu.ravel(),vv.ravel())):
            c=min(1,int(u//5));r=min(1,int(v//5))
            basis=triangulation(u/5-c,v/5-r)
            weights=np.zeros(len(keys))
            for a,b,w in basis:
                weights[keys_index[(e+5*(c+a),n-5*(r+b))]]=w
            predicted=weights@source
            geometry.append((key,weights,predicted,float(h[i]-2.)))
            if live[i]:
                R.append(weights);P.append(predicted-road[i]+.025)
    if R:
        A=np.array(R);b=np.array(P)
        res=linprog(np.ones(len(keys)),A_ub=-A,b_ub=-b,bounds=(0.,.7),method='highs')
        if not res.success:raise ValueError('Five-metre earth panels conflict with a preserved road.')
        lowering=np.maximum(0.,np.ceil(res.x*10000.)/10000.)
    else:
        lowering=np.zeros(len(keys))
    value=np.round(source-lowering,4)
    tiles=[]
    for e,n in CELLS:
        phase=[(w@value-ground) for k,w,_,ground in geometry if k==(e,n)]
        coarse=[keys_index[(e+dx,n-dy)] for dy in (0,5,10) for dx in (0,5,10)]
        tiles.append({'key':[e,n],'rows':np.round(value[coarse].reshape(3,3),4).tolist(),
                      'terrainRangeNavd88M':ranges[(e,n)],'maxCompressionErrorM':round(float(np.max(np.abs(phase))),3),
                      'maxUnderPavementLoweringM':round(float(np.max(lowering[coarse])),3),
                      **review[(e,n)]})
    return {'version':1,'tiles':tiles,'source':{'horizontal':'EPSG:6340','vertical':'USGS San Diego County D24 0.5 m NAVD88, local Y = NAVD88 - 2 m',
            'demTilesSha256':tile_pins,'photo':'USDA NAIP 2022, CDFW natural-color ImageServer; complete 10 m terrestrial footprint review',
            'aerialReview':'cays-bay-ground-imagery.json','collisionSha256':COLLISION_PIN,'permittedUse':'Ordinary ground only; does not establish traffic lane or shoulder use.'}}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('cache','room','output'):p.add_argument(name,type=Path)
    p.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2])
    args=p.parse_args()
    args.output.write_text(json.dumps(bake(args.repo,args.cache,args.room),separators=(',',':'),allow_nan=False)+'\n')
