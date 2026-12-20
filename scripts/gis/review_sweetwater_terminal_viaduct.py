"""Source-only owner-directed support ownership for long connector flyovers.
No coordinates, surveyed design, terrain installation or live-world writes.
"""
from dataclasses import dataclass
import numpy as np

@dataclass(frozen=True)
class TerminalViaduct:
    length: float
    start: float
    end: float
    def __post_init__(self):
        if not np.isfinite([self.length,self.start,self.end]).all() or not 0 < self.start < self.end < self.length:
            raise ValueError('continuous viaduct must have two nonempty terminal approaches')
    def validate_crossings(self, intervals, margin=0.):
        if margin<0:raise ValueError('negative crossing margin')
        for a,b in intervals:
            if not np.isfinite([a,b]).all() or not 0<=a<=b<=self.length or a-margin<self.start or b+margin>self.end:
                raise ValueError('obstruction outside the continuous flyover')
        return self
    def ground_ranges(self):
        return ((0.,self.start),(self.end,self.length))
    def bridge_ranges(self):
        return ((self.start,self.end),)
    def elevated(self,stations):
        s=np.asarray(stations,float)
        if not np.isfinite(s).all() or np.any((s<0)|(s>self.length+1e-7)):raise ValueError('station outside connector')
        return (s>=self.start)&(s<=self.end)
    def screen_fill(self,base,candidate,stations):
        # Source ownership matters: this ramp cannot introduce an island
        # in the gap even if another route rests on separate adjacent land.
        h=np.asarray(base,float);c=np.asarray(candidate,float);span=self.elevated(stations)
        if h.shape!=c.shape or h.shape!=span.shape or not np.isfinite(h).all() or not np.isfinite(c).all():
            raise ValueError('misaligned terrain or route station data')
        return np.where(span,h,np.maximum(h,c))

def combine_independent_fill(base,fill_by_owner,protected,flyover_mask,soffit,headroom):
    """Combine independently screened fills, keep protected corridor cells
    unchanged and allow independently shaped hills only below the soffit
    allowance. Ground above the allowance is an unresolved conflict, not
    authorization to cut the base or bury the bridge.
    """
    h=np.asarray(base,float);prot=np.asarray(protected,bool);bridge=np.asarray(flyover_mask,bool)
    ceiling=np.asarray(soffit,float)-headroom
    if not np.isfinite(h).all() or h.shape!=prot.shape or h.shape!=bridge.shape or h.shape!=ceiling.shape or headroom<0 or not np.isfinite(ceiling[bridge]).all():
        raise ValueError('misaligned clearance raster')
    result=h.copy()
    for v in fill_by_owner:
        a=np.asarray(v,float)
        if a.shape!=h.shape or not np.isfinite(a).all():raise ValueError('misaligned fill')
        result=np.maximum(result,a)
    conflict=bridge & (h>ceiling+1e-7)
    result[bridge]=np.minimum(result[bridge],np.maximum(h[bridge],ceiling[bridge]))
    result[prot]=h[prot]
    return result,{'baseClearanceConflictVertices':int(conflict.sum()),
                   'protectedRaisedVertices':int(((result>h+1e-7)&prot).sum())}
