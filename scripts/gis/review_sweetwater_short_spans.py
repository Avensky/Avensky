#!/usr/bin/env python3
"""Inactive, physically sized local railroad crossing / earthwork module.
Never modifies the regional 1:8 frame. Outputs private source-derived coordinates.
Actual surveyed pavement/track/deck dimensions not claimed.
"""
import argparse, json, math
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
import shapely
from shapely.geometry import LineString, Polygon, box, Point
from shapely.affinity import affine_transform
from review_sweetwater_support import read_complete, projected, Ground, sha
from review_sweetwater_sweeps import station
from review_sweetwater_exits import normalized_profile

FT=.3048
LANE=12*FT;LEFT=5*FT;RIGHT=10*FT
BIKE_PAVED=10*FT;BIKE_SHOULDER=2*FT;BIKE_SIDE_CLEAR=3*FT;BIKE_HEADROOM=10*FT
BIKE_RESERVE=BIKE_PAVED/2+BIKE_SIDE_CLEAR
RAIL_RESERVE=2.5 # preliminary game swept-envelope reserve from each track center
RAIL_HEADROOM=6.5 # provisional trolley + overhead wire envelope, not surveyed/standard
STRUCTURE_DEPTH=.65 # illustrative design
ABUTMENT_SETBACK=2.0
BANK_RESERVE=5.0
PAIR_LANES=2 # screenshot review assumption, validate actual counts separately
SLOPE=3.0 # preview 3H:1V side slope; use retaining where toe conflicts
THETA=math.radians(68)
A=np.array([math.cos(THETA),math.sin(THETA)])
B=np.array([math.sin(THETA),-math.cos(THETA)])
CENTER=np.array([708.,906.])
# Local module bounds in rotated prior source frame, not a new world frame.
YL,YH=-5.,29.

def map_xy(p):
    p=np.asarray(p)-CENTER
    return np.column_stack([p@A,p@B])
def map_geom(g):
    return affine_transform(g,[A[0],A[1],B[0],B[1],-CENTER@A,-CENTER@B])
def local_xy(p,factor,anchor):
    return (np.asarray(p)-anchor)*factor
def local_geom(g,factor,anchor):
    return affine_transform(g,[factor,0,0,factor,-anchor[0]*factor,-anchor[1]*factor])
def unlocal(p,factor,anchor):
    q=np.asarray(p)/factor+anchor
    return CENTER+q[:,0,None]*A+q[:,1,None]*B

def section(lanes=2):
    return {'lanes':lanes,'laneM':LANE,'leftM':LEFT,'rightM':RIGHT,
            'fullPavedM':lanes*LANE+LEFT+RIGHT}
def perpendicular(p):
    p=np.asarray(p);d=np.gradient(p,axis=0);d/=np.linalg.norm(d,axis=1,keepdims=True)
    return np.column_stack([-d[:,1],d[:,0]])
def road_footprint(p,lanes=2):
    p=np.asarray(p);n=perpendicular(p);half=lanes*LANE/2
    left=p+(half+LEFT)*n;right=p-(half+RIGHT)*n
    poly=Polygon(np.vstack([left,right[::-1]]))
    if not poly.is_valid:raise ValueError('folded pavement envelope')
    return poly,left,right
def sample_route(p,step=.5):
    p=np.asarray(p);s=station(p);t=np.linspace(0,s[-1],max(3,math.ceil(s[-1]/step)+1))
    return np.column_stack([np.interp(t,s,p[:,i]) for i in range(2)])
def crop_monotonic(p):
    p=map_xy(p)
    # Selected section of source routes is monotonic toward the bay.
    idx=(p[:,1]>=YL-3)&(p[:,1]<=YH+3)
    q=p[idx]; q=q[np.argsort(q[:,1])]
    keep=np.r_[True,np.diff(q[:,1])>1e-7];q=q[keep]
    if len(q)<4 or q[0,1]>YL or q[-1,1]<YH:raise ValueError('source does not cover review module')
    y=np.linspace(YH,YL,300);x=CubicSpline(q[:,1],q[:,0])(y)
    return np.column_stack([x,y])
def parts(g):
    if g.is_empty:return
    if g.geom_type=='LineString':yield g
    elif hasattr(g,'geoms'):
        for a in g.geoms:yield from parts(a)
def obstacle_mask(geojson,clip,where=lambda p:True):
    g=[]
    for f in geojson['features']:
        if not where(f['properties']):continue
        q=map_geom(projected(f['geometry'])).intersection(clip)
        if not q.is_empty:g.append(q)
    return shapely.union_all(g)

def overlap_test(ref,factor,anchor,river,spur):
    paths={k:sample_route(local_xy(p,factor,anchor)) for k,p in ref.items()}
    footprints={k:road_footprint(p)[0] for k,p in paths.items()}
    a,b=footprints.values()
    river_gap=local_geom(river,factor,anchor).buffer(BANK_RESERVE)
    spur_gap=local_geom(spur,factor,anchor).buffer(RAIL_RESERVE)
    return paths,footprints,{'pavementOverlapM2':float(a.intersection(b).area),
      'pavementGapM':float(a.distance(b)),
      'bankOverlapM2':float(sum(q.intersection(river_gap).area for q in footprints.values())),
      'spurOverlapM2':float(sum(q.intersection(spur_gap).area for q in footprints.values()))}

def intervals(flags,s,extra=ABUTMENT_SETBACK,merge_gap=7.):
    ranges=[];flags=np.asarray(flags,bool);s=np.asarray(s)
    starts=np.where(flags&~np.r_[False,flags[:-1]])[0];ends=np.where(flags&~np.r_[flags[1:],False])[0]
    for a,b in zip(starts,ends):
        aa=max(0,float(s[a])-extra);bb=min(float(s[-1]),float(s[b])+extra)
        if ranges and aa-ranges[-1][1]<=merge_gap:ranges[-1][1]=bb
        else:ranges.append([aa,bb])
    return ranges

def fit_module(roads,rail,bike,waters,ground):
    p0=roads['previous']['west_to_north'];p1=roads['exits']['wb_common']
    ref={'54_to_5n':crop_monotonic(p0['fit']),'54_to_5s':crop_monotonic(p1['fit'])}
    anchor=np.array([-28.,7.5])
    clip=box(-120,-24,20,65)
    river=map_geom(shapely.from_wkt(waters['river'])).intersection(clip)
    wet=map_geom(shapely.from_wkt(waters['wetland'])).intersection(clip)
    rails=obstacle_mask(rail,clip,lambda p:p.get('tracktype')=='Mainline' and p.get('svcname1')=='Blue Line')
    spur=obstacle_mask(rail,clip,lambda p:p.get('tracktype')=='Spur')
    bikeway=obstacle_mask(bike,clip,lambda p:p.get('bike_class')==1)
    if rails.is_empty or bikeway.is_empty:raise ValueError('missing rail or bike centerline coverage')
    # Test physical widths at regional placement, then find the smallest
    # local reference enlargement in 0.25 increments. No regional transforms.
    _,_,base=overlap_test(ref,1.,anchor,river,spur)
    chosen=None
    for f in np.arange(1.,8.0001,.25):
        paths,foots,m=overlap_test(ref,float(f),anchor,river,spur)
        if m['pavementOverlapM2']<1e-6 and m['pavementGapM']>=.75 and m['bankOverlapM2']<1e-6 and m['spurOverlapM2']<1e-6:
            chosen=(float(f),paths,foots,m);break
    if chosen is None:raise ValueError('no physical-width local module within full-size reference')
    factor,paths,foots,m=chosen
    rg=local_geom(rails,factor,anchor);bg=local_geom(bikeway,factor,anchor)
    rr=rg.buffer(RAIL_RESERVE);br=bg.buffer(BIKE_RESERVE)
    # Preserve full bank strip and source wetland. Track and bike path floor
    # samples are provisional bare-earth-based model grades, not deck surveys.
    wr=local_geom(wet,factor,anchor);rv=local_geom(river,factor,anchor)
    result={};details={}
    for n,p in paths.items():
        s=station(p);_,L,R=road_footprint(p)
        # Full swept road sections, not centerline-only crossings.
        cells=[Polygon([L[i],R[i],R[i+1],L[i+1]]) for i in range(len(p)-1)]
        rh=np.array([q.intersects(rr) for q in cells]);bh=np.array([q.intersects(br) for q in cells]);wh=np.array([q.intersects(wr) for q in cells])
        if not rh.any():raise ValueError('expected rail crossing missing')
        ranges=intervals(np.r_[rh|bh,False],s,extra=ABUTMENT_SETBACK+.5,merge_gap=12.)
        # Candidate heights use actual base ground plus hypothetical relative grade.
        # Set entire profile offset from the maximum obstacle-floor requirement.
        ground_y,_=ground.sample(unlocal(p,factor,anchor));gy=(ground_y-.765)*.125
        if not np.isfinite(gy).all():raise ValueError('unknown terrain under path')
        raw,_,_=normalized_profile(s,s[-1],3.,0.)
        req=[];checks=[]
        def addcheck(i,mask,headroom,kind):
            q=cells[i].intersection(mask)
            if q.is_empty:return
            # Grid samples in actual footprint overlap, plus polygon vertex and center probes.
            xmin,ymin,xmax,ymax=q.bounds
            gx=np.arange(xmin,xmax+.6,.5);gy2=np.arange(ymin,ymax+.6,.5)
            X,Y=np.meshgrid(gx,gy2);pts=np.column_stack([X.ravel(),Y.ravel()])
            pts=pts[shapely.intersects(shapely.points(pts),q)]
            extra=[[q.centroid.x,q.centroid.y]]
            if q.geom_type=='Polygon':extra.extend(list(q.exterior.coords))
            pts=np.vstack([pts,extra])
            val,_=ground.sample(unlocal(pts,factor,anchor))
            if not np.isfinite(val).all():raise ValueError('unknown obstacle floor')
            floor=float(((val-.765)*.125).max())
            # Conservative designed top height above grade + nominal floor surfacing.
            floor+=.2 if kind=='rail' else .12
            clearance=headroom+STRUCTURE_DEPTH+floor
            req.append(clearance-min(raw[i:i+2]))
            checks.append((i,kind,floor,headroom))
        for i in np.flatnonzero(rh):addcheck(i,rr,RAIL_HEADROOM,'rail')
        for i in np.flatnonzero(bh):addcheck(i,br,BIKE_HEADROOM,'bike')
        offset=max(max(req),.25)+.20
        z=raw+offset
        gaps={'rail':[],'bike':[]}
        for i,kind,floor,need in checks:
            gap=float(min(z[i:i+2])-STRUCTURE_DEPTH-floor);gaps[kind].append(gap)
        for i in np.flatnonzero(rh|bh):
            if not any(a<=s[i] and s[i+1]<=b+1e-7 for a,b in ranges):raise ValueError('obstruction outside bridge span')
        # No proposal for on-ground fill where protected corridor intersects
        supported=np.array([not any(a<=s[i] and s[i+1]<=b+1e-7 for a,b in ranges) for i in range(len(s)-1)])
        if np.any(supported&(rh|bh)):raise ValueError('support enters rail/trail corridor')
        # A 2 m land-side pad may support the transition between the modeled
        # ground and bridge. Full sections of pad cannot enter obstructions.
        pads=[]
        for a,b in ranges:
            pads.extend([(max(0,a-2.),a),(b,min(float(s[-1]),b+2.))])
        for lo,hi in pads:
            idx=(s[:-1]<hi-1e-7)&(s[1:]>lo+1e-7)
            if np.any(idx&(rh|bh)):raise ValueError('abutment pad overlaps obstacle')
        if any(gaps[k] and min(gaps[k])+1e-8<need for k,need in [('rail',RAIL_HEADROOM),('bike',BIKE_HEADROOM)]):raise ValueError('insufficient model clearance')
        bridge=sum(b-a for a,b in ranges)
        result[n]={'localLengthM':float(s[-1]),'spanCount':len(ranges),'bridgeLengthM':bridge,'abutmentPadLengthEachM':2.,'abutmentPadObstacleScreenPassed':True,'landApproachLengthM':float(s[-1]-bridge),
          'railSoffitClearanceModelMinM':min(gaps['rail']) if gaps['rail'] else None,
          'bikeSoffitClearanceModelMinM':min(gaps['bike']) if gaps['bike'] else None,
          'wetlandOverlapM2':float(foots[n].intersection(wr).area),
          'crossSection':section(),'activation':'held; local physical-width module only'}
        details[n]={'p':p.tolist(),'z':z.tolist(),'s':s.tolist(),'left':L.tolist(),'right':R.tolist(),'bridgeRanges':ranges,
                    'groundCenter':gy.tolist()}
    # local terrain / map output private only. Retain 1:8 natural ground height.
    scene={'factor':factor,'anchor':anchor.tolist(),'rails':rg.wkt,'railReserve':rr.wkt,'bikeway':bg.wkt,'bikeReserve':br.wkt,'river':rv.wkt,
           'bankReserve':rv.buffer(BANK_RESERVE).difference(rv).wkt,'wetland':wr.wkt,'spur':local_geom(spur,factor,anchor).wkt,
           'routes':details,'ref':{k:p.tolist() for k,p in ref.items()}}
    metrics={'activation':'held','sourceRoadFrame':.125,'localReferenceFactor':factor,'localReferenceHorizontal':factor*.125,
      'regionalPhysicalFit':base,'localPhysicalFit':m,'routeMetrics':result,
      'bike':{'pavedM':BIKE_PAVED,'shoulderEachM':BIKE_SHOULDER,'horizontalReserveWidthM':2*BIKE_RESERVE,'requiredHeadroomM':BIKE_HEADROOM},
      'rail':{'physicalReserveHalfWidthM':RAIL_RESERVE,'illustrativeHeadroomM':RAIL_HEADROOM},
      'structureDepthM':STRUCTURE_DEPTH,'sourceFrameRemainsUnchanged':True,'surveyedDeckHeights':False,
      'nextGate':'regional transition and lane/width fitting, independently measured deck and railway/path grades, fill toe, support/clearance/native validation'}
    return metrics,scene

def main():
    p=argparse.ArgumentParser();p.add_argument('--sources',type=Path,required=True);p.add_argument('--previous',type=Path,required=True);p.add_argument('--masks',type=Path,required=True)
    p.add_argument('--dem',type=Path,required=True);p.add_argument('--dem-info',type=Path,required=True);p.add_argument('--dem-receipt',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    a=p.parse_args()
    if any((q/'.git').exists() for q in (a.output.resolve(),*a.output.resolve().parents)):p.error('private outputs must stay outside Git')
    rail,_=read_complete(a.sources,'rail');bike,_=read_complete(a.sources,'bike')
    ground=Ground(a.dem,a.dem_info,json.load(open(a.dem_receipt))['source']['rasterSha256'])
    m,scene=fit_module(json.load(open(a.previous)),rail,bike,json.load(open(a.masks)),ground)
    m['sourceCounts']={'rail':len(rail['features']),'bike':len(bike['features'])};m['railSHA256']=sha(a.sources/'rail-private.json')
    a.output.mkdir(parents=True,exist_ok=True);(a.output/'summary.json').write_text(json.dumps(m,indent=2));(a.output/'private-module.json').write_text(json.dumps(scene))
    print(json.dumps(m,indent=2))
if __name__=='__main__':main()
