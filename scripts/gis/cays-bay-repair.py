#!/usr/bin/env python3
"""Bake the bounded, ground-level Cays retrofit from surveyed rails and the frozen room.

Usage: cays-bay-repair.py ALIGNMENT.json DEM_CACHE NORMAL_ROOM OUTPUT.json --repo REPO
The two physically measured end ties and the western rim use installed pavement.
Longitudinal and transverse transitions move back to the public D24 source.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import sys

import numpy as np


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def easing(value):
    t = np.clip(value, 0., 1.)
    return t*t*(3.-2.*t)


def build(paths, cache, room, repo):
    source = repo/'scripts/gis'
    sys.path.insert(0, str(source.resolve()))
    grade = module('cays_street_grade', source/'coronado-street-grades.py')
    native = module('cays_native_surface', Path(__file__).with_name('cays_installed_surface.py'))
    metadata = json.loads((repo/'frontend/src/worldBuilder/roads/coronadoStreetGrades.json').read_bytes())['source']

    # Camera coordinates are east-positive X and south-positive Z in metres.
    south, north = 9444., 9376.
    span = next((span for span in paths['spans'] if min(r['z'] for r in span['rows']) <= north and
                 max(r['z'] for r in span['rows']) >= south), None)
    if not span:
        raise ValueError('Both physical ties require one continuous measured ground span.')
    survey = sorted(span['rows'], key=lambda r:r['z'])
    line = np.array([[r['z'], r['westX'], r['eastX'], r['shoulderX']] for r in survey])
    if np.any(np.diff(line[:,0])<=0):
        raise ValueError('Expected monotonically ordered ground survey sections.')
    if np.max(np.diff(line[(line[:,0]>=north-2)&(line[:,0]<=south+2),0])) > 4.:
        raise ValueError('Survey is missing part of the retrofit.')
    def photo(z):
        # For steering only, continue the tangent of the terminal survey row
        # if the first/last few stock steering metres leave the public span.
        out = []
        for col in range(1,4):
            x = np.interp(z,line[:,0],line[:,col])
            for k,j,test in ((0,1,z<line[0,0]),(-1,-2,z>line[-1,0])):
                if np.any(test):
                    slope=(line[k,col]-line[j,col])/(line[k,0]-line[j,0])
                    x[test] = line[k,col]+slope*(z[test]-line[k,0])
            out.append(x)
        return np.column_stack(out)

    zs=np.arange(south,north-1,-2.)
    if zs[-1] != north:
        raise ValueError('Use a whole number of two-metre sections.')
    zz=np.arange(south+8.,north-12.1,-2.)
    west,east,outer=photo(zz).T
    if np.any((east-west<6.5)|(east-west>8.5)|(outer-east<1.)|(outer-east>5.)):
        raise ValueError('Expected a measured ground-level two-lane road and an outer shoulder.')
    layer=native.read_layers(room,grade.ORIGIN,np.array([[np.min(west)-12.,zz.min()-5.],[np.max(outer)+5.,zz.max()+5.]]))
    def rays(x,z):
        xy=np.column_stack([x,z]); earth=layer[1].query(xy);road=layer[2].query(xy)
        valid=np.isfinite(road)&(~np.isfinite(earth)|(road>=earth-.015))
        return np.where(valid,road,np.nan),earth
    # The unmodified asphalt ends inside the photographed through lane at both
    # ties. Use the smallest tested constant offset that lands the full road
    # and a 0.2 m edge margin on connected native pavement, including runouts.
    left_edge=west.copy();right_edge=east.copy()
    offsets=[]
    for limit,tail in ((south,zz>=south),(north,zz<=north)):
        offsets.append(None)
        zt=zz[tail]
        for offset in np.arange(0.,3.51,.05):
            xx=(left_edge[tail,None]+(right_edge[tail,None]-left_edge[tail,None])*np.linspace(0.,1.,17))-offset
            xx=np.c_[xx,right_edge[tail]+.23-offset]
            road,_=rays(xx.ravel(),np.broadcast_to(zt[:,None],xx.shape).ravel())
            if np.all(np.isfinite(road)):
                offsets[-1]=float(np.round(offset+.08,2))
                break
        if offsets[-1] is None:
            raise ValueError('No continuous terminal pavement donor at '+str(limit))

    shrink_s=easing((zz-9424.)/(south-9424.))
    shrink_n=easing((9398.-zz)/(9398.-north))
    taper=shrink_s+shrink_n
    shift=offsets[0]*shrink_s+offsets[1]*shrink_n
    right_edge-=shift;left_edge-=shift
    section=np.column_stack([left_edge,(left_edge+right_edge)/2.,right_edge,
                             right_edge+(outer-east)*(1.-taper)+.20*taper])
    zmat=np.broadcast_to(zz[:,None],section.shape)
    raw,pins=grade.tile_samples(section.ravel(),zmat.ravel(),cache,False,metadata['tilesSha256'])
    if not np.isfinite(raw).all():
        raise ValueError('Nodata in the source pavement.')
    expected=raw.reshape(section.shape)-2.
    native_y,earth=rays(section.ravel(),zmat.ravel())
    native_y=native_y.reshape(section.shape);earth=earth.reshape(section.shape)
    contact=np.where(np.isfinite(native_y),native_y,earth)
    if not np.isfinite(native_y[zz>=south]).all() or not np.isfinite(native_y[zz<=north]).all():
        raise ValueError('Pavement is incomplete at a tie.')
    if not np.isfinite(native_y[:,0]).all():
        raise ValueError('West rail must land on real pavement throughout.')
    inside=(zz<=south)&(zz>=north)
    for (e,n) in metadata['structureReviewPointsEPSG6340'].values():
        if np.min(np.hypot(grade.ORIGIN[0]+section[inside]-e,grade.ORIGIN[1]-zmat[inside]-n)) <= metadata['structureReviewRadiusM']+2.:
            raise ValueError('Protected structure within the physical patch.')

    # Full-width ties at the two end cuts. Where the legacy road runs laterally
    # along the west margin, leave its actual elevation at the cut. Keep open
    # ground and the D24 asphalt on their own grades, including road crossfall.
    south_index = np.flatnonzero(zz == south)[0]
    north_index = np.flatnonzero(zz == north)[0]
    south_bias = native_y[south_index] - expected[south_index]
    north_bias = native_y[north_index] - expected[north_index]
    # Ignore old dirt underneath a through lane as the patch widens. Carry the
    # terminal pavement-to-survey residual smoothly from each *asphalt* end.
    y = expected + shrink_s[:,None]*south_bias + shrink_n[:,None]*north_bias
    y[:,0]=native_y[:,0]
    # Feather the outside edge to surviving terrain if present, with missing
    # terrain left at its measured D24 height. This rail is outside traffic.
    y[:,3]=np.where(np.isfinite(contact[:,3]),contact[:,3],expected[:,3])
    rows=np.column_stack([zz,section[:,0],y[:,0],section[:,1],y[:,1],section[:,2],y[:,2],section[:,3],y[:,3]])
    rows=rows[inside]
    guides={}
    for i,name in enumerate(('inner','outer')):
        x=(section[:,i]+section[:,i+1])/2
        mesh_y=(y[:,i]+y[:,i+1])/2
        pavement,_=rays(x,zz)
        mesh_y[~inside]=pavement[~inside]
        if not np.isfinite(mesh_y).all():
            raise ValueError('Steering guide misses installed or repaired pavement.')
        guides[name]=np.round(np.column_stack([x,mesh_y,zz]),4).tolist()
    rows = feather_shoulder(rows, layer, grade, cache, metadata['tilesSha256'])
    return {'version':1,'rows':np.round(rows,4).tolist(),'guides':guides,
            'source':{'horizontal':'USDA NAIP 2022; two through lanes and outside shoulder',
                      'vertical':'USGS CA SanDiegoCo D24 0.5 m, NAVD88 minus 2 m in the local world',
                      'groundTilesSha256':pins,'normalManifestSha256':native.MANIFEST_PIN,
                      'collisionSha256':native.COLLISION_PIN,
                      'structuresExcludedBeyondM':metadata['structureReviewRadiusM']+2,
                      'southTieZ':south,'northTieZ':north,'photoInteriorZ':[9398,9424],
                      'tipSetbackXM':dict(zip(('south','north'),offsets)),
                      'terminals':'Inboard native-pavement taps. Continuous surveyed widths in the interior; shoulder tapers to 0.20 m at the installed end cuts.'}}



def feather_shoulder(rows, layers, grade, cache, pins):
    """Resolve the outside edge inside the measured shoulder; preserve the lane rails.

    A 2 m section can span an entire old ground triangle or a missing strip of
    verge. Check every 12.5 cm, then keep only the knots needed by the geometry.
    Ground height jumps at old page/road boundaries must not become vertical
    steps on the driveable shoulder or be projected across missing terrain.
    """
    descending = rows[:,0]
    zz = np.arange(descending[-1], descending[0]+.01, .125)
    fine = np.column_stack([zz] + [np.interp(zz,descending[::-1],col[::-1]) for col in rows[:,1:].T])
    # Read the remaining side of the cut; the half-centimetre offset disambiguates
    # page/triangle boundaries shared with old geometry removed by the installer.
    x = fine[:,7]
    side = np.column_stack([x+.003,zz])
    road = layers[2].query(side)
    earth = layers[1].query(side)
    use_road = np.isfinite(road) & (~np.isfinite(earth) | (road>=earth-.015))
    native = np.where(use_road,road,earth)
    raw, _ = grade.tile_samples(x,zz,cache,False,pins)
    source = raw-2.
    exists = np.isfinite(native)
    if not exists[0] or not exists[-1]:
        raise ValueError('Physical ends must have real outside pavement.')
    target = np.where(exists,native,source)
    # Blend to surveyed earth within voids, constrained to the photographed
    # shoulder. This supplies no geometry or material outside its measured rim.
    missing=np.flatnonzero(~exists)
    for part in np.split(missing,np.flatnonzero(np.diff(missing)>1)+1):
        if not len(part): continue
        a,b=part[0]-1,part[-1]+1
        blend=np.interp(zz[part],[zz[a],zz[b]],[native[a]-source[a],native[b]-source[b]])
        dist=np.minimum(zz[part]-zz[a],zz[b]-zz[part])
        target[part]+=blend*(1.-easing(dist/2.))
    # The old verge has isolated discontinuities. Limit shoulder longitudinal
    # slopes to 12% and crossfall to 13%, centered around the actual source,
    # rather than adding a vertical step on the new shoulder.
    lateral=.13*(x-fine[:,5])
    target=np.clip(target,fine[:,6]-lateral,fine[:,6]+lateral)
    floor,ceiling=target.copy(),target.copy()
    step=.125*.12
    for ordered in (range(1,len(zz)), range(len(zz)-2,-1,-1)):
        previous=ordered[0]-ordered.step
        for i in ordered:
            floor[i]=max(floor[i],floor[previous]-step)
            ceiling[i]=min(ceiling[i],ceiling[previous]+step)
            previous=i
    fine[:,8]=np.clip((floor+ceiling)/2,fine[:,6]-lateral,fine[:,6]+lateral)
    fine[0,8]=rows[-1,8]
    fine[-1,8]=rows[0,8]
    keep=set(np.searchsorted(zz,descending))
    def refine(a,b):
        if b<=a+1:return
        fit=np.interp(zz[a:b+1],zz[[a,b]],fine[[a,b],8])
        error=np.abs(fit-fine[a:b+1,8])
        k=int(np.argmax(error))+a
        if error[k-a]>.002:
            keep.add(k);refine(a,k);refine(k,b)
    stops=sorted(keep)
    for a,b in zip(stops,stops[1:]):refine(a,b)
    return fine[sorted(keep, reverse=True)]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('alignment','cache','room','output'):
        parser.add_argument(name,type=Path)
    parser.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2])
    args=parser.parse_args()
    result=build(json.loads(args.alignment.read_bytes()),args.cache,args.room,args.repo)
    args.output.write_text(json.dumps(result,separators=(',',':'),allow_nan=False)+'\n')


if __name__=='__main__':
    main()
