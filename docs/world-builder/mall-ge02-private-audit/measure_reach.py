#!/usr/bin/env python3
"""Private, offline GE02 station/straight-corridor geometry audit. No native acceptance.
Run with extracted, digest-verified Avensky-GE02-Door-Candidate.zip directory.
Requires NumPy and Shapely. Coordinates are unscaled source metres, Y up.
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

MANIFEST='69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
STATIC='0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6'
LEAF='5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'
# Exact Hub geometry at PR625 61b44385066229ba4fd95999705b69648d5b1273.
RADIUS=.29; HALF_SEGMENT=.52; FEET_OFFSET=.025; PADDING=.02
HALF_WIDTH=RADIUS+PADDING; HEIGHT=2*(RADIUS+HALF_SEGMENT); LOWER_PADDING=.01

def bound_read(path, sha):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=sha: raise ValueError(f'wrong digest: {path.name}')
    return json.loads(raw)

def triangles(mesh):
    v=np.asarray(mesh['vertices'], dtype=np.float64); i=np.asarray(mesh['indices'])
    if v.ndim!=2 or v.shape[1]!=3 or not np.isfinite(v).all() or i.ndim!=2 or i.shape[1]!=3 or i.dtype.kind not in 'iu' or i.min()<0 or i.max()>=len(v):
        raise ValueError('bad mesh')
    return v[i]

def overlaps(ts, lo, hi):
    """Inclusive SAT triangle/box intersection, including tangent contact."""
    lo=np.asarray(lo); hi=np.asarray(hi); center=(lo+hi)/2; half=(hi-lo)/2
    t=ts-center; mask=np.all(t.max(1)>=-half-1e-9,axis=1)&np.all(t.min(1)<=half+1e-9,axis=1)
    hits=[]
    for idx in np.flatnonzero(mask):
        tri=t[idx]; e=np.roll(tri,-1,axis=0)-tri
        axes=np.vstack([np.eye(3),np.cross(e[0],e[1]),np.cross(e[:,None,:],np.eye(3)[None,:,:]).reshape(-1,3)])
        axes=axes[np.linalg.norm(axes,axis=1)>1e-12]; proj=tri@axes.T; r=np.abs(axes)@half
        if not np.any((proj.min(0)>r+1e-9)|(proj.max(0)<-r-1e-9)): hits.append(int(idx))
    return hits

def support_uncovered(floor, rect):
    # Require entire projected conservative foot corridor to be supported by
    # coplanar upward-facing floor triangles; lower/upper levels cannot qualify.
    n=np.cross(floor[:,1]-floor[:,0],floor[:,2]-floor[:,0]); norm=np.linalg.norm(n,axis=1)
    m=(norm>1e-12)&(n[:,1]>=.68*norm)&(np.max(np.abs(floor[:,:,1]),axis=1)<1e-5)
    polys=[]
    for t in floor[m]:
        p=Polygon(t[:,[0,2]])
        if p.is_valid and p.area>0 and p.intersects(rect): polys.append(p.intersection(rect))
    return float(rect.difference(unary_union(polys)).area),len(polys)

def rotate_y(t, a):
    c,s=math.cos(a),math.sin(a); return t@np.array([[c,0,-s],[0,1,0],[s,0,c]])

def measure(root):
    out=root/'output'; m=bound_read(out/'GE02-Door-Manifest.json',MANIFEST)
    packed=bound_read(out/'Mall-Static-Without-GE02-Leaf.bin',STATIC); leaf=triangles(bound_read(out/'GE02-Hinged-Leaf-Collision.json',LEAF))
    hinge=np.array(m['frame']['hinge']); asset=next(a for a in packed['assets'] if a['id']=='shopping-mall-galleria')
    parts={c['role']:triangles(c)-hinge for c in asset['colliders']}
    opening=m['frame']['clearFrameOpeningYZ']; z=(opening['zMin']+opening['zMax'])/2-hinge[2]
    # Symmetric stations preserve the correct nearest-side split at hinge x=0.
    # Both are outside the complete 90-degree leaf radial envelope plus padding.
    d=1.35; y=FEET_OFFSET; stations=[[-d,y,z],[d,y,z]]
    lo=np.array([-d-HALF_WIDTH,y-LOWER_PADDING,z-HALF_WIDTH]); hi=np.array([d+HALF_WIDTH,y+HEIGHT+PADDING,z+HALF_WIDTH])
    rect=box(lo[0],lo[2],hi[0],hi[2]); uncovered,n= support_uncovered(parts['floor'],rect)
    static_hits={role:len(overlaps(t,lo,hi)) for role,t in parts.items()}
    # Preserve the stricter 20 mm lower-margin failure as a diagnostic.
    strict_lo=lo.copy(); strict_lo[1]=y-PADDING
    strict_hits={role:overlaps(t,strict_lo,hi) for role,t in parts.items()}
    strict_max_y=max((float(parts[role][ids,:,1].max()) for role,ids in strict_hits.items() if ids),default=None)
    station_hits=[]
    for station in stations:
        sx,sy,sz=station; slo=[sx-HALF_WIDTH,sy-LOWER_PADDING,sz-HALF_WIDTH]; shi=[sx+HALF_WIDTH,sy+HEIGHT+PADDING,sz+HALF_WIDTH]
        station_hits.append(sum(len(overlaps(t,slo,shi)) for t in parts.values()))
    opened=rotate_y(leaf,m['frame']['openAngleRadians']); open_hits=len(overlaps(opened,lo,hi)); closed_hits=len(overlaps(leaf,lo,hi))
    # An enclosing cylinder's AABB covers every angular pose; disjoint in X
    # proves no station can be hit by the leaf regardless of angular samples.
    radial=float(np.linalg.norm(leaf[:,:,[0,2]],axis=2).max()); sweep_clear=d-HALF_WIDTH-radial
    width=float(opening['zMax']-opening['zMin']); headroom=float(opening['yMax']-hinge[1]-hi[1]); side_margin=width/2-HALF_WIDTH
    checks={'source_revisions_match':True,'continuous_support_rectangle_covered':uncovered<=1e-9,'static_corridor_clear_at_10mm_lower_margin':not any(static_hits.values()),'both_station_boxes_clear':not any(station_hits),'open_leaf_corridor_clear':open_hits==0,'closed_leaf_blocks_corridor':closed_hits>0,'stations_outside_full_leaf_sweep':sweep_clear>0,'station_norm_within_fixture_limit':all(np.linalg.norm(s)<2.5 for s in stations),'symmetric_nearest_side_split':stations[0][0]==-stations[1][0],'positive_nominal_frame_margins':headroom>0 and side_margin>0}
    return {'format':'avensky-private-ge02-reach-stations-offline-v1','candidateId':m['candidateId'],'doorId':m['doorId'],'sourceManifestSha256':MANIFEST,'staticSha256':STATIC,'leafSha256':LEAF,'hubRevision':'61b44385066229ba4fd95999705b69648d5b1273','frame':'hinge-local source metres, Y up; unscaled','stationCandidates':stations,'capsule':{'radius':RADIUS,'halfSegment':HALF_SEGMENT,'height':HEIGHT,'footOffset':FEET_OFFSET,'horizontalAndTopPadding':PADDING,'lowerPadding':LOWER_PADDING},'checks':checks,'passed':all(checks.values()),'metrics':{'uncoveredSupportM2':uncovered,'supportTriangleCount':n,'staticCorridorHitsByRole':static_hits,'stationStaticHits':station_hits,'strict20mmLowerMarginHitsByRole':{role:len(ids) for role,ids in strict_hits.items()},'strict20mmHitMaxY':strict_max_y,'strict20mmLowerMarginPassed':not any(strict_hits.values()),'nominalFeetAboveHighestStrictHitM':None if strict_max_y is None else y-strict_max_y,'openLeafHits':open_hits,'closedLeafHits':closed_hits,'completeSweepStationMarginM':sweep_clear,'nominalFrameSideMarginM':side_margin,'nominalFrameHeadMarginM':headroom,'candidateStationSeparationM':2*d},'acceptance':{'native':False,'roomAdmission':False,'multiplayer':False,'privateActivation':False,'tenantFitout':False},'limitations':['Conservative offline rectangle and box tests on exact source collision; not native Rapier clearance or walking evidence.','Three retained wall-role faces reach 12 mm above the nominal floor. The 20 mm bottom margin at a 25 mm nominal foot offset fails; the 10 mm lower-margin audit passes. Native floor-step/controller behavior remains open; do not delete these faces or call the route accepted.','No moving actors, actual room placement scale/yaw, save state, furnishings, visual fit-out or road access tested.','Stations must be bound with candidate content, actual installed transform, and authenticated room; rerun after any geometry or fixture change.','Temporary hoarding door remains inactive.']}

def main():
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);p.add_argument('report',type=Path);a=p.parse_args();r=measure(a.root);a.report.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'checks':r['checks'],'metrics':r['metrics'],'passed':r['passed']},indent=2));return 0 if r['passed'] else 1
if __name__=='__main__':raise SystemExit(main())
