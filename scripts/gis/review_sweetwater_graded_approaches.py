"""Inactive engineered approach / continuous open gap fitting.

Coordinate inputs are private local design samples from the short-span review.
No terrain or game files are modified; no surveyed slope is implied.
"""
import numpy as np
import shapely
from shapely.geometry import Polygon
from scipy.spatial import cKDTree
from review_sweetwater_short_spans import perpendicular, SLOPE
from review_sweetwater_earthwork import protected_grid_vertices

def rounded_grade(t, rounding=.16):
    """Integrated smoothstep acceleration, constant interior grade and rounded toe.

    The normalized maximum derivative is 1/(1-rounding). Because the free-side
    grade length is rise*SLOPE/(1-rounding), the flat-base maximum is 1/SLOPE.
    """
    t=np.clip(np.asarray(t,dtype=float),0,1)
    u=np.clip(t/rounding,0,1)
    v=np.clip((1-t)/rounding,0,1)
    a=rounding*(u**3-.5*u**4)
    b=rounding*(v**3-.5*v**4)
    return np.where(t<rounding,a,np.where(t>1-rounding,1-rounding-b,t-rounding/2))/(1-rounding)

def slice_road(r,a,b):
    p=np.asarray(r['p'],float);s=np.asarray(r['s'],float);z=np.asarray(r['z'],float)
    if not (0<=a<b<=s[-1]+1e-7):raise ValueError('invalid station interval')
    x=np.r_[a,s[(s>a)&(s<b)],b]
    q=np.column_stack([np.interp(x,s,p[:,i]) for i in range(2)])
    # Interpolate actual whole-road unit normals at the ends so cross-section
    # orientation is identical on the bridge and on its approach pad.
    n0=perpendicular(p)
    n=np.column_stack([np.interp(x,s,n0[:,i]) for i in range(2)])
    n/=np.linalg.norm(n,axis=1,keepdims=True)
    return q,np.interp(x,s,z),n

def edges(r,a,b,margin=0):
    p,z,n=slice_road(r,a,b)
    return p+n*(r['leftM']+margin),p-n*(r['rightM']+margin),p,z,n

def polygon_edges(l,r):
    poly=Polygon(np.vstack([l,r[::-1]]))
    if not poly.is_valid:raise ValueError('self-intersecting approach or opening footprint')
    return poly

def open_bridge_zone(roads, paired=True, lateral_margin=8.):
    """Reserve full bridge footprints and the space between paired crossings.

    Ordered parallel crossings need a shared open gap, not two independent
    centerline-only holes. Keep both abutment cuts separate from this zone.
    A paired group has one span per connector heading the same way. Other
    crossings may call paired=False and retain individual openings.
    """
    spans=[]
    for r in roads:
        for a,b in r['bridgeRanges']:
            l,right,p,_,n=edges(r,a,b)
            spans.append((l,right,p,n))
    if not spans:return Polygon()
    own=[polygon_edges(l,r) for l,r,_,_ in spans]
    bridge_sweep=shapely.union_all(own)
    if not paired:
        opening=shapely.union_all([polygon_edges(l+n*lateral_margin,r-n*lateral_margin) for l,r,p,n in spans])
    else:
        if len(roads)!=2 or len(spans)!=2 or any(len(r['bridgeRanges'])!=1 for r in roads):
            raise ValueError('paired opening requires two one-span connectors')
        a,b=spans
        da=a[2][-1]-a[2][0];db=b[2][-1]-b[2][0]
        if da@db<=0:raise ValueError('paired routes must have matching station direction')
        n=(a[3].mean(axis=0)+b[3].mean(axis=0))/2
        lo,hi=sorted(spans,key=lambda x:x[2].mean(axis=0)@n)
        # Connect the physical outer edges. Add a lateral halo only on the
        # outside, never extending across the other deck's abutment.
        l=hi[0]+hi[3]*lateral_margin
        right=lo[1]-lo[3]*lateral_margin
        opening=polygon_edges(l,right)
    # A skewed pair can put part of an approach beside the opposite bridge.
    # The gap must be clear *between* decks, never erase an adjacent land pad.
    pads=[]
    for r in roads:
        for a,b in land_ranges(r):
            l,right,*_=edges(r,a,b,.35)
            pads.append(polygon_edges(l,right))
    land=shapely.union_all(pads)
    # Actual pavement of every bridge is inviolable.
    if land.intersection(bridge_sweep).area>1e-5:
        # Verge can touch the other route, so validate exact paved overlap.
        paved=shapely.union_all([polygon_edges(*edges(r,a,b)[:2]) for r in roads for a,b in land_ranges(r)])
        if paved.intersection(bridge_sweep).area>1e-5:
            raise ValueError('bridge pavement and land approach overlap')
    return opening.difference(land).union(bridge_sweep)

def land_ranges(r):
    end=float(r['s'][-1]);prev=0.
    for a,b in sorted(r['bridgeRanges']):
        if a<prev or b<=a or b>end+1e-7:raise ValueError('bad bridge interval')
        if a>prev:yield prev,a
        prev=b
    if end>prev:yield prev,end

def fit_graded_approaches(xs,ys,base,roads,protected,paired=True,lateral_margin=8.):
    """Make only two discrete approaches per short bridge; preserve the full
    bridge gap and corridor cells at native ground, even after neighboring fill.

    Decorative cover policy is a separate visual/material stage: planted
    shoulders/rounded slopes, selected rock revetment, concrete abutments
    where space is constrained. No rock or structure in exclusion geometry.
    """
    X,Y=np.meshgrid(xs,ys);q=np.column_stack([X.ravel(),Y.ravel()])
    h=np.asarray(base,dtype=float).ravel()
    if len(h)!=len(q) or not np.isfinite(h).all():raise ValueError('bad terrain grid')
    opening=open_bridge_zone(roads,paired,lateral_margin)
    combined=shapely.union_all([protected,opening])
    safe,blocked=protected_grid_vertices(xs,ys,combined)
    opening_safe,opening_blocked=protected_grid_vertices(xs,ys,opening)
    pts=shapely.points(q);near=shapely.distance(pts,combined)
    # Blend to natural toes before an exclusion; preserve full pavement plateau
    # outside the opening, even when space for the graded side is constrained.
    fade=rounded_grade(near/1.5)
    terrain=h.copy(); keep=np.zeros(len(q),bool)
    ceiling=np.full(len(q),np.inf)
    for r in roads:
        for a,b in land_ranges(r):
            l,right,p,z,n=edges(r,a,b,.35) # modest verge outside both shoulders
            pad=polygon_edges(l,right)
            distance=shapely.distance(pts,pad)
            _,i=cKDTree(p).query(q)
            rise=np.maximum(0,z[i]-.10-h)
            toe=np.maximum(2.,SLOPE*rise/(1-.16))
            slope=rise*(1-rounded_grade(distance/toe))
            on_pad=distance<1e-8
            desired=h+slope*np.where(on_pad,1,fade)*safe
            terrain=np.maximum(terrain,desired)
            keep|=on_pad&safe
        # Do not bury any adjacent deck in a higher neighboring approach.
        p=np.asarray(r['p']);z=np.asarray(r['z']);n=perpendicular(p)
        _,i=cKDTree(p).query(q);o=np.sum((q-p[i])*n[i],axis=1)
        outside=np.maximum(0,abs(o)-np.where(o>=0,r['leftM'],r['rightM']))
        ceiling=np.minimum(ceiling,z[i]-.10+outside*.7)
    terrain=np.maximum(h,np.minimum(terrain,ceiling))
    terrain[~safe]=h[~safe] # no smoothing or other pass may reintroduce fill
    delta=terrain-h
    if np.any(delta[~safe]>1e-9) or np.any(delta[~opening_safe]>1e-9):
        raise ValueError('fill in continuous open bridge gap / protected cells')
    return terrain,{'gridVertices':len(q),'raisedVertices':int((delta>.1).sum()),
        'blockedCells':int(blocked.sum()),'openingBlockedCells':int(opening_blocked.sum()),
        'protectedVertexFillCount':int((delta[~safe]>1e-9).sum()),
        'openingVertexFillCount':int((delta[~opening_safe]>1e-9).sum()),
        'openGapAreaM2':float(opening.area),'freeSideModelGrade':1/SLOPE,
        'activation':'held; physical grade, abutments and regional transitions not validated'}, opening

NATIVE=0
PLANTED=1
RIPRAP=2
CONCRETE=3

def classify_land_finish(fill,grade,allowed,outside_pavement,rock_preference,retaining=None):
    """Reusable terrain surface suggestions; not automatic engineering.

    A landscaped hill is planted by default, steeper selected areas may use
    stone armor, and concrete is confined to explicitly designed retaining
    patches. Native water/track/path/bridge cells and the road do not receive
    decorative fill, stone, or plants. Inputs use aligned terrain vertex arrays.
    """
    rise=np.asarray(fill,float); slope=np.asarray(grade,float)
    permitted=np.asarray(allowed,bool)&np.asarray(outside_pavement,bool)
    eligible=permitted&(rise>.18)
    result=np.zeros(rise.shape,dtype=np.uint8)
    result[eligible]=PLANTED
    result[eligible&(rise>1.5)&(slope>.22)&np.asarray(rock_preference,bool)]=RIPRAP
    if retaining is not None:
        result[eligible&np.asarray(retaining,bool)]=CONCRETE
    return result
