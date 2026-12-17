"""Source-only paired highway geometry review.

The river-axis reflection is a template and diagnostic, never a replacement
for verified directed road centerlines. Embankment elevations and road decks
remain independent. Inputs are local private reference coordinates.
"""
from dataclasses import dataclass
import numpy as np
from scipy.spatial import cKDTree

@dataclass(frozen=True)
class Reflection:
    origin: tuple
    direction: tuple
    def __post_init__(self):
        v=np.asarray(self.direction,float);o=np.asarray(self.origin,float)
        if o.shape!=(2,) or v.shape!=(2,) or not np.isfinite(np.r_[v,o]).all() or np.linalg.norm(v)<=1e-12:
            raise ValueError('invalid reflection axis')
    def points(self,points):
        p=np.asarray(points,float)
        if p.ndim!=2 or p.shape[1]!=2 or not np.isfinite(p).all():raise ValueError('invalid plan points')
        a=np.asarray(self.origin,float);v=np.asarray(self.direction,float);v/=np.linalg.norm(v)
        d=p-a
        return a+2*(d@v)[:,None]*v-d

def mirror_review(axis,upper_plan,lower_plan):
    """Diagnostic only: nearest source counterpart, no snapping or rewriting."""
    p=axis.points(upper_plan);q=np.asarray(lower_plan,float)
    if len(p)<2 or len(q)<2 or q.ndim!=2 or q.shape[1]!=2 or not np.isfinite(q).all():
        raise ValueError('invalid sweeps')
    d,_=cKDTree(q).query(p);r,_=cKDTree(p).query(q)
    return {'mirroredUpperToLowerMedianM':float(np.median(d)),
            'mirroredUpperToLowerMeanM':float(np.mean(d)),
            'mirroredUpperToLowerMaxM':float(np.max(d)),
            'lowerToMirroredUpperMedianM':float(np.median(r)),
            'lowerToMirroredUpperMaxM':float(np.max(r)),
            'sourcePlanUnchanged':True}

def rounded_mound_radius(points,center,radii,angle=0.):
    points=np.asarray(points,float);c=np.asarray(center,float);r=np.asarray(radii,float)
    if c.shape!=(2,) or r.shape!=(2,) or np.any(r<=0) or not np.isfinite(np.r_[c,r,angle]).all():
        raise ValueError('invalid mound shape')
    v=points-c;a=np.cos(angle);b=np.sin(angle)
    return np.hypot((a*v[:,0]+b*v[:,1])/r[0],(-b*v[:,0]+a*v[:,1])/r[1])

def smooth01(t):
    t=np.clip(t,0.,1.);return t*t*t*(10+t*(-15+6*t))

def paired_mounds(points,base,axis,center,radii,heights,allowed,angle=0.,flat_top=.28):
    """Share a rounded plan template across the river; keep separate crowns
    and preserve all native ground. Heights are absolute model elevations,
    not surveyed slopes; each mound is an independent fill owner.

    The reflected template is evaluated through the inverse reflection (the
    reflection is its own inverse). Protected route, water, and deck masks
    are provided by the caller and retained even on a mirrored footprint.
    """
    q=np.asarray(points,float);h=np.asarray(base,float);ok=np.asarray(allowed,bool)
    z=np.asarray(heights,float)
    if q.ndim!=2 or q.shape[1]!=2 or h.shape!=(len(q),) or ok.shape!=h.shape or z.shape!=(2,) or not np.isfinite(np.r_[h,z,q.ravel()]).all() or not 0<=flat_top<1:
        raise ValueError('invalid mound inputs')
    out=[];masks=[]
    for pts,crown in [(q,z[0]),(axis.points(q),z[1])]:
        r=rounded_mound_radius(pts,center,radii,angle)
        weight=1-smooth01((r-flat_top)/(1-flat_top))
        # Max with existing ground: the paired infields do not carve terrain.
        proposal=h+np.maximum(0,crown-h)*weight*ok
        out.append(proposal)
        masks.append((r<1)&ok)
    return out,masks

def crossing_screen(upper_p,upper_z,lower_p,lower_z,upper_halfwidth,lower_halfwidth,
                    slab_depth,headroom,sample_padding=.0):
    """Conservative full-pavement candidate overlap screen. Compare all
    nearby center samples within both maximum cross-section halfwidths plus
    sample padding. Overlap may be overestimated; no survey/structural claim.
    Independent profiles ensure physical over/under rather than flattening.
    """
    a=np.asarray(upper_p,float);b=np.asarray(lower_p,float)
    za=np.asarray(upper_z,float);zb=np.asarray(lower_z,float)
    v=np.asarray([upper_halfwidth,lower_halfwidth,slab_depth,headroom,sample_padding],float)
    if a.ndim!=2 or b.ndim!=2 or a.shape[1]!=2 or b.shape[1]!=2 or len(a)<2 or len(b)<2 or za.shape!=(len(a),) or zb.shape!=(len(b),) or not np.isfinite(np.r_[a.ravel(),b.ravel(),za,zb,v]).all() or np.any(v<0):
        raise ValueError('invalid crossing inputs')
    radius=upper_halfwidth+lower_halfwidth+sample_padding
    near=cKDTree(b).query_ball_point(a,radius)
    pairs=[(i,j,float(za[i]-slab_depth-zb[j])) for i,js in enumerate(near) for j in js]
    if not pairs:raise ValueError('expected flyover crossing not found')
    low=min(pairs,key=lambda x:x[2])
    return {'possibleOverlapPairs':len(pairs),'minModeledHeadroomM':low[2],
            'screenPassed':low[2]>=headroom,'requiredHeadroomM':headroom,
            'upperIndexAtMinimum':low[0],'lowerIndexAtMinimum':low[1]}
