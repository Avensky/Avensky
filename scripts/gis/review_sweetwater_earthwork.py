#!/usr/bin/env python3
"""Pure source-only support terrain prototype. Users supply local review
coordinates; never install a design or infer deck elevations from the DEM."""
import numpy as np
import shapely
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from review_sweetwater_short_spans import perpendicular,LANE,LEFT,RIGHT,SLOPE

def smooth01(t):
    t=np.clip(t,0,1);return t*t*t*(10-15*t+6*t*t)

def protected_grid_vertices(xs,ys,protected):
    """Do not add fill to ANY vertex of a cell touching a protected polygon."""
    x,y=np.meshgrid(xs,ys);n=len(xs)
    cells=shapely.box(x[:-1,:-1],y[:-1,:-1],x[1:,1:],y[1:,1:])
    blocked=shapely.intersects(cells,protected)
    safe=np.ones(x.shape,dtype=bool)
    safe[:-1,:-1]&=~blocked;safe[1:,:-1]&=~blocked;safe[:-1,1:]&=~blocked;safe[1:,1:]&=~blocked
    return safe.ravel(),blocked

def fit_earthwork(xs,ys,base,roads,protected):
    """Smooth embankment toe on either side of each short bridge. Keep
    complete cells clear of protected routes and every lower deck visible.
    A design-only hill may require a retaining wall when a toe cannot fit.
    """
    X,Y=np.meshgrid(xs,ys);q=np.column_stack([X.ravel(),Y.ravel()])
    h=np.asarray(base,dtype=float).ravel()
    if len(h)!=len(q) or not np.isfinite(h).all():raise ValueError('bad terrain grid')
    safe,blocked=protected_grid_vertices(xs,ys,protected)
    dist=shapely.distance(shapely.points(q),protected)
    fade=smooth01(dist/1.5)*safe
    terrain=h.copy();ceiling=np.full(len(q),np.inf);keep=np.zeros(len(q),bool)
    for r in roads:
        p=np.array(r['p']);z=np.array(r['z']);s=np.array(r['s']);n=perpendicular(p)
        d,i=cKDTree(p).query(q);o=np.sum((q-p[i])*n[i],axis=1);width=np.where(o>=0,r['leftM'],r['rightM'])
        outside=np.maximum(0,abs(o)-width);span=np.zeros(len(p),bool)
        for a,b in r['bridgeRanges']:span|=(s>=a)&(s<=b)
        rise=np.maximum(0,z[i]-.10-h)
        # Max derivative of quintic ease is 1.875. Toe length SLOPE*1.875
        # times rise limits its smooth free-side slope to 1H/SLOPE.
        toe=np.maximum(2,1.875*SLOPE*rise)
        candidate=rise*(1-smooth01(outside/toe))
        scale=np.where(outside<.02,safe,fade)
        proposed=h+candidate*scale*~span[i]
        terrain=np.maximum(terrain,proposed)
        keep|=(outside<.02)&~span[i]&safe
        ceiling=np.minimum(ceiling,z[i]-.10+outside*.7)
    fill=terrain-h
    blur=gaussian_filter(fill.reshape(X.shape),1.4,mode='nearest').ravel()
    terrain=h+np.where(keep,fill,fill*.55+blur*.45)*np.where(keep,1,fade)
    terrain=np.maximum(h,np.minimum(terrain,ceiling))
    terrain[~safe]=h[~safe]
    delta=terrain-h
    if np.any(delta[~safe]>1e-9):raise ValueError('earthwork enters protected-cell stencil')
    return terrain, {'gridVertices':len(q),'raisedVertices':int((delta>.1).sum()),
                     'blockedCells':int(blocked.sum()),'protectedVertexFillCount':0,
                     'maxFreeSideSlopeGradient':1/SLOPE,'activation':'held; fitted abutments and retaining toes need validation'}
