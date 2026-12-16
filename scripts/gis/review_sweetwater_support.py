#!/usr/bin/env python3
"""Local Sweetwater support-land and active-travel review; no world writes.

Uses the fixed regional 1:8 frame, measured bare-earth and independent source
transport/hydrography. No deck elevation inferred from a ground return.
Outputs contain private derived coordinates and must not be checked into Git.
"""
import argparse, hashlib, json, math, subprocess, tempfile
from pathlib import Path
from collections import Counter
import numpy as np
from shapely import box, points, polygons, intersects, covers, union_all, make_valid
from shapely.geometry import shape, Polygon, LineString
from shapely.affinity import affine_transform
from review_sweetwater_sweeps import PATHS, read_edges, prepare, project, station, cross_section

ORIGIN=(-117.163,32.716)
SCALE=.125
DATUM=.765
LAND_MIN_NAVD88=1.486 # prior #660 local land screen, not a water stage
CELL=2.0
BIKE_RESERVE=2.5 # game metres from mapped center, design reserve, not official width
BANK_RESERVE=5.0 # user requested both banks kept clear until dedicated trail fit
BERM_REVIEW_EXTENSION=6.0 # screen, not default berm width; calculate toe using actual deck
# Bounded I-5/SR-54 crossing, not upstream reservoir or SR-905 work.
BOUNDS=(610.,790.,826.,1048.)
AX=111320*math.cos(math.radians(ORIGIN[1]))*SCALE
AZ=110574*SCALE

def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def load(p):return json.loads(Path(p).read_text())

def projected(g):
    return affine_transform(shape(g),[AX,0,0,-AZ,-ORIGIN[0]*AX,ORIGIN[1]*AZ])

def clipped_union(doc,clip,predicate=lambda p: True):
    geoms=[]
    for f in doc['features']:
        if not predicate(f['properties']):continue
        g=projected(f['geometry'])
        if not g.is_valid: g=make_valid(g)
        if g.intersects(clip):geoms.append(g.intersection(clip))
    return union_all(geoms)

def read_complete(src,name):
    doc=load(src/f'{name}-private.json')
    query=load(src/f'{name}-query.json')
    ids=load(src/f'{name}-ids.json')
    expected=set(ids.get('objectIds') or [])
    actual={int(next(v for k,v in f['properties'].items() if k.lower()=='objectid')) for f in doc['features']}
    if doc.get('exceededTransferLimit') or actual!=expected or len(actual)!=query['count'] or len(actual)!=len(doc['features']):
        raise ValueError('incomplete or duplicate source inventory '+name)
    return doc,query

class Ground:
    def __init__(self,raster,info,expected_hash):
        if sha(raster)!=expected_hash:raise ValueError('DEM digest differs from reviewed #658 source')
        info=load(info);gt=info['geoTransform'];size=info['size']
        # Verify the original raster metadata against the pinned review receipt.
        actual=json.loads(subprocess.check_output(['gdalinfo','-json',str(raster)]))
        if actual['size']!=size or not np.allclose(actual['geoTransform'],gt,rtol=0,atol=1e-12):
            raise ValueError('DEM metadata mismatch')
        if gt[2] or gt[4] or gt[1]<=0 or gt[5]>=0:raise ValueError('unsupported grid')
        self.gt=np.asarray(gt);self.size=size
        with tempfile.TemporaryDirectory() as t:
            dst=Path(t)/'terrain.bin'
            subprocess.run(['gdal_translate','-q','-of','ENVI','-ot','Float32',str(raster),str(dst)],check=True)
            header=(dst.with_suffix('.hdr')).read_text().lower()
            if 'byte order = 0' not in header:raise ValueError('unexpected endian')
            self.a=np.fromfile(dst,dtype='<f4').reshape(size[1],size[0])
    def sample(self,p):
        p=np.atleast_2d(p); lon=ORIGIN[0]+p[:,0]/AX;lat=ORIGIN[1]-p[:,1]/AZ
        cx=(lon-self.gt[0])/self.gt[1]-.5;cy=(lat-self.gt[3])/self.gt[5]-.5
        x=np.floor(cx).astype(int);y=np.floor(cy).astype(int)
        ok=(x>=0)&(y>=0)&(x<self.a.shape[1]-1)&(y<self.a.shape[0]-1)
        out=np.full(len(p),np.nan); floor=out.copy()
        ix=np.flatnonzero(ok); i=x[ix];j=y[ix];u=cx[ix]-i;v=cy[ix]-j
        q=np.column_stack([self.a[j,i],self.a[j,i+1],self.a[j+1,i],self.a[j+1,i+1]])
        valid=np.isfinite(q).all(axis=1)&(np.abs(q)<10000).all(axis=1)
        val=(q[:,0]*(1-u)+q[:,1]*u)*(1-v)+(q[:,2]*(1-u)+q[:,3]*u)*v
        out[ix[valid]]=val[valid];floor[ix[valid]]=q[valid].min(axis=1)
        return out,floor

def make_coast_water(plan,clip):
    # Exact source vertex-event trapezoids, no scanline stretching.
    out=[]
    xmin,zmin,xmax,zmax=clip.bounds
    if not covers(box(*plan['domain']),clip):raise ValueError('outside coastal plan coverage')
    for band in plan['bands']:
        z0,z1=band['z0'],band['z1']
        if z1<zmin or z0>zmax:continue
        for l0,r0,l1,r1,kind in band['spans']:
            if kind!='water' or min(l0,l1)>xmax or max(r0,r1)<xmin:continue
            q=Polygon([(l0,z0),(r0,z0),(r1,z1),(l1,z1)])
            if not q.is_valid:q=make_valid(q)
            if not q.is_empty:out.append(q)
    return union_all(out).intersection(clip)

def wetland_union(plan,clip):
    out=[]
    for w in plan['wetlands']:
        if not clip.intersects(box(*w['bounds'])):continue
        q=Polygon(w['rings'][0],w['rings'][1:])
        if not q.is_valid:q=make_valid(q)
        out.append(q.intersection(clip))
    return union_all(out)

def toe_distance(ground,xz,normal,deck_y,half_width,side,slope=2.,limit=30.,step=.5):
    """Illustrative game fill fitting given an independently verified deck Y.
    A toe is the first dry-ground intersection of a descending side slope.
    Never guess a deck from bare earth. Missing ground and cuts are held.
    """
    if deck_y is None or not math.isfinite(deck_y):return None,'deck-height-required'
    if side not in (-1,1) or slope<=0 or half_width<=0:raise ValueError('bad section')
    d=np.r_[half_width,np.arange(half_width+step,half_width+limit+step/2,step)]
    g=np.asarray(ground(xz+d[:,None]*normal*side),dtype=float)
    if not np.isfinite(g[0]):return None,'unknown-ground'
    if g[0]>deck_y+1e-8:return None,'cut-or-retaining-wall-review'
    fill=deck_y-(d-half_width)/slope-g
    for i in range(len(d)):
        if not np.isfinite(g[i]):return None,'unknown-ground'
        if fill[i]<=0:
            if i==0:return float(d[0]),'at-grade'
            t=fill[i-1]/(fill[i-1]-fill[i])
            return float(d[i-1]+t*(d[i]-d[i-1])),'toe'
    return None,'toe-outside-search'

def classify_footprint(footprint,water,wetland,bank,bike,roads,terrain_valid):
    """A conservative, full-plan overlap screen. No fill authorization."""
    reasons=[]
    for n,g in [('water',water),('wetland',wetland),('bank-trail-reserve',bank),
                ('mapped-bike',bike),('other-road',roads)]:
        if not g.is_empty and footprint.intersects(g):reasons.append(n)
    if not terrain_valid:reasons.append('unknown-or-low-ground')
    return reasons

def ground_mesh(ground,clip,water,wetland):
    x0,z0,x1,z1=clip.bounds
    xs=np.arange(x0,x1+CELL/2,CELL);zs=np.arange(z0,z1+CELL/2,CELL)
    X,Z=np.meshgrid(xs,zs)
    xy=np.column_stack([X.ravel(),Z.ravel()])
    elev,floor=ground.sample(xy);y=(elev-DATUM)*SCALE
    v=np.column_stack([xy[:,0],y,xy[:,1]])
    left=np.arange((len(zs)-1)*(len(xs)-1)).reshape(len(zs)-1,len(xs)-1)
    iy,ix=np.indices(left.shape);a=(iy*len(xs)+ix).ravel()
    b=a+1;c=a+len(xs);d=c+1
    # All full cells must be free of source water/wetland; buffer one grid metre.
    cells=box(xy[a,0],xy[a,1],xy[d,0],xy[d,1])
    wet=intersects(cells,union_all([water,wetland]).buffer(1.25))
    # Exact independent DEM center and four corners: do not infer low-water ground.
    _,center_floor=ground.sample((xy[a]+xy[d])/2)
    valid=(floor[np.column_stack([a,b,c,d])]>LAND_MIN_NAVD88).all(axis=1)&(center_floor>LAND_MIN_NAVD88)&~wet
    # Every triangle has upward Y winding in the X/Y/Z frame.
    faces=np.vstack([np.column_stack([a[valid],c[valid],b[valid]]),np.column_stack([b[valid],c[valid],d[valid]])])
    used,inv=np.unique(faces.ravel(),return_inverse=True)
    return v[used],inv.reshape((-1,3)),{'totalCells':int(len(a)),'clearCells':int(valid.sum()),
            'wetOrWaterCells':int(wet.sum()),'heldCells':int(len(a)-valid.sum())},xy,elev,valid,cell_centers(xy,a,d)

def cell_centers(xy,a,d):return (xy[a]+xy[d])/2

def route_screen(fit,ground,water,wetland,bank,bike,road_features,clip,padding):
    summary={};private={}
    for name,path in fit.items():
        p=np.asarray(path['fit']);s=station(p);step=np.linspace(0,s[-1],math.ceil(s[-1]/2)+1)
        centers=np.column_stack([np.interp(step,s,p[:,i]) for i in range(2)])
        lanes=4 if name=='east_receiver' else 1 if name in ('north_approach','street_feed') else 2
        width=cross_section(lanes)['fullWidthM'];half=width/2
        excluded=set(PATHS[name])
        # Keep all *other* road source paths; don't silently overlap or connect them.
        other=union_all([g.buffer(10.3 if c in ('1','2') else 3.5)
                 for k,c,g in road_features if k not in excluded])
        counts=Counter();rows=[];ground_ranges=[]
        for i in range(len(centers)-1):
            p0,p1=centers[i:i+2];d=p1-p0;n=np.array([-d[1],d[0]])/np.linalg.norm(d)
            mid=(p0+p1)/2
            ext=half+BERM_REVIEW_EXTENSION
            foot=LineString([p0,p1]).buffer(ext,cap_style='flat')
            if not clip.covers(points(*mid)):continue
            if not padding.covers(foot):raise ValueError('route footprint extends beyond source coverage')
            # Full profile probes on both shoulders and beyond, including toes.
            cross=mid+np.linspace(-ext,ext,math.ceil(2*ext/.5)+1)[:,None]*n
            probe=np.vstack([cross,p0+n*ext,p0-n*ext,p1+n*ext,p1-n*ext])
            val,floor=ground.sample(probe)
            ok=np.isfinite(floor).all() and (floor>LAND_MIN_NAVD88).all()
            reasons=classify_footprint(foot,water,wetland,bank,bike,other,ok)
            if not reasons:counts['dry-footprint-candidate']+=1
            for reason in reasons:counts[reason]+=1
            counts['segments']+=1
            if np.isfinite(val).all(): ground_ranges.append([float(val.min()),float(val.max())])
            rows.append({'p0':p0.tolist(),'p1':p1.tolist(),'reasons':reasons,
                         'groundMinY':float((val.min()-DATUM)*SCALE) if np.isfinite(val).all() else None,
                         'groundMaxY':float((val.max()-DATUM)*SCALE) if np.isfinite(val).all() else None})
        summary[name]={'screen':dict(counts),'nominalRoadWidthM':width,
                       'reviewFootprintWidthM':width+2*BERM_REVIEW_EXTENSION,
                       'groundHeightRangeGameM':[float((min(g[0] for g in ground_ranges)-DATUM)*SCALE),float((max(g[1] for g in ground_ranges)-DATUM)*SCALE)] if ground_ranges else None,
                       'activation':'held; no independent deck height or approved trail clearance'}
        private[name]=rows
    return summary,private

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--dem',type=Path,required=True)
    ap.add_argument('--dem-info',type=Path,required=True);ap.add_argument('--dem-receipt',type=Path,required=True)
    ap.add_argument('--coast',type=Path,required=True);ap.add_argument('--output',type=Path,required=True)
    args=ap.parse_args()
    if any((p/'.git').exists() for p in (args.output.resolve(),*args.output.resolve().parents)):ap.error('private output cannot be inside Git')
    s=args.sources;out=args.output;out.mkdir(parents=True,exist_ok=True)
    clip=box(*BOUNDS);padding=clip.buffer(24);coast=load(args.coast)
    src={}
    for n in ('roads','bike','hydro-water','hydro-line'):
        doc,query=read_complete(s,n)
        lon0,lat0,lon1,lat1=map(float,query['params']['geometry'].split(','))
        coverage=box((lon0-ORIGIN[0])*AX,(ORIGIN[1]-lat1)*AZ,(lon1-ORIGIN[0])*AX,(ORIGIN[1]-lat0)*AZ)
        if not coverage.covers(padding):raise ValueError('insufficient source coverage '+n)
        src[n]=doc
    edges,_=read_edges([s/'roads-private.json']);fit_metrics,fit=prepare(edges)
    ground=Ground(args.dem,args.dem_info,load(args.dem_receipt)['source']['rasterSha256'])
    sea=make_coast_water(coast,padding)
    water=clipped_union(src['hydro-water'],padding)
    river=clipped_union(src['hydro-water'],padding,lambda p:p.get('featuretypelabel')=='River')
    hydro_lines=clipped_union(src['hydro-line'],padding)
    # 3DHP waterbody polygons and the reviewed coastal wetland mask are
    # independent; legacy NHD services unavailable during this review.
    wet=wetland_union(coast,padding);wat=union_all([sea,water])
    # Reserve both banks, even where only one is in the official bike inventory.
    # This is NOT an automatically generated/surveyed bike path.
    bank=union_all([river.buffer(BANK_RESERVE).difference(river),hydro_lines.buffer(2.5).difference(wat)])
    bikelines=clipped_union(src['bike'],padding);bike=bikelines.buffer(BIKE_RESERVE)
    roads=[]
    for f in src['roads']['features']:
        p=f['properties'];g=projected(f['geometry'])
        if g.intersects(padding):roads.append((p['roadsegid'],str(p['segclass']),g.intersection(padding)))
    v,faces,mesh_stats,xy,elev,valid,grid_centers=ground_mesh(ground,clip,wat,union_all([wet,hydro_lines.buffer(2.5)]))
    if not len(faces):raise ValueError('no verified dry cells')
    normals=np.cross(v[faces[:,1]]-v[faces[:,0]],v[faces[:,2]]-v[faces[:,0]])
    if not (normals[:,1]>0).all():raise ValueError('invalid mesh winding')
    route_stats,rows=route_screen(fit,ground,wat,wet,bank,bike,roads,clip,padding)
    # distinguish existing natural ground from proposed fill, no deck assigned.
    result={'activation':'held','scope':'local I-5/SR54 only','cellSizeGameM':CELL,
            'frame':{'horizontal':SCALE,'naturalVertical':SCALE,'numericalNAVD88OriginM':DATUM},
            'mesh':{**mesh_stats,'vertices':len(v),'triangles':len(faces),
                    'dryAreaGameM2':float(mesh_stats['clearCells']*CELL**2),
                    'heightGameM':[float(v[:,1].min()),float(v[:,1].max())]},
            'sourceCounts':{n:len(d['features']) for n,d in src.items()},'sourceDigests':{n:sha(s/f'{n}-private.json') for n in src},
            'demSHA256':sha(args.dem),'coastSHA256':sha(args.coast),'fitSourceEdges':len(edges),
            'flowlineReviewHalfWidthGameM':2.5,'legacyNHD':'unavailable; no legacy review claimed',
            'protectedBankReserveGameM':BANK_RESERVE,'mappedBikeReserveHalfWidthGameM':BIKE_RESERVE,
            'bikeClassCounts':dict(Counter(f['properties']['bike_class'] for f in src['bike']['features'])),
            'routeScreens':route_stats,'deckAssigned':False,'trailRouteActivated':False,'nativeTested':False}
    (out/'summary.json').write_text(json.dumps(result,indent=2)+'\n')
    np.savez_compressed(out/'private-dry-mesh.npz',vertices=v,faces=faces)
    np.savez_compressed(out/'private-grid.npz',xy=xy,elev=elev,valid=valid,centers=grid_centers)
    (out/'private-routes.json').write_text(json.dumps({'fit':fit,'screens':rows}))
    (out/'private-masks.json').write_text(json.dumps({k:g.wkt for k,g in [('water',wat),('river',river),('wetland',wet),('bank',bank),('bike',bikelines)]}))
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
