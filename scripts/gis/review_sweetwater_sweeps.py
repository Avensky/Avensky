#!/usr/bin/env python3
"""Inactive Sweetwater 1:8 geometry review. No installation or elevation inference.

Inputs are private SanGIS/SANDAG source exports; output stays private. Source
node levels are topology, never heights. Explicit route ID sequences ensure
geometric crossings are not accidentally interpreted as connections.
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from scipy.interpolate import BSpline
from scipy.optimize import lsq_linear
from scipy.spatial import cKDTree

# All directed provider-segment identities; no source coordinates embedded.
PATHS = {
    "south_to_east": [209348,131544,209351,209352],
    "north_approach": [139457,139483,139456],
    "street_feed": [139482,139467],
    "north_shared_sweep": [131536],
    "east_receiver": [131534,137581,112708],
    "west_to_north": [209320],
    "west_to_south": [209325,209350,131449,220911,220913,220914,209315],
}
# Physical GAME metres, proposed—not purported surveyed shoulder dimensions.
LANE=3.65; INNER=1.2; OUTER=2.5
DEV_LIMIT=1.25
RADIUS_REVIEW=30.0
ORIGIN=(-117.163,32.716); SCALE=.125

def project(p):
    return ((p[0]-ORIGIN[0])*111320*math.cos(math.radians(ORIGIN[1]))*SCALE,
            (ORIGIN[1]-p[1])*110574*SCALE)

def read_edges(files):
    edges={}
    wanted=set(sum(PATHS.values(),[]))
    pins={}
    for p in files:
        p=Path(p); raw=p.read_bytes(); pins[p.name]=hashlib.sha256(raw).hexdigest()
        document=json.loads(raw)
        if document.get('exceededTransferLimit'): raise ValueError('incomplete source export')
        for f in document['features']:
            a={k.lower():v for k,v in f['properties'].items()}; id=a['roadsegid']
            if id not in wanted: continue
            if a['segstat']!='M' or a['oneway'] not in ('F','B'):
                raise ValueError(f'not a forward maintained edge: {id}')
            if f['geometry']['type']!='LineString': raise ValueError('not a line')
            coords=f['geometry']['coordinates']
            if len(coords)<2 or not all(len(q)>=2 and all(math.isfinite(c) for c in q[:2]) for q in coords):
                raise ValueError('invalid source geometry')
            edge=(tuple(a[k] for k in ('fnode','f_level')),tuple(a[k] for k in ('tnode','t_level')),
                  tuple(project(q) for q in f['geometry']['coordinates']),a['rd20name'])
            if id in edges and edge!=edges[id]: raise ValueError(f'duplicate conflicting edge {id}')
            edges[id]=edge
    if wanted-edges.keys(): raise ValueError(f'missing edges {wanted-edges.keys()}')
    return edges,pins

def chain(ids,edges):
    points=[]; last=None
    for id in ids:
        u,v,p,_=edges[id]
        if last is not None and (u!=last or math.dist(points[-1],p[0])>.05):
            raise ValueError(f'incompatible node/level or endpoint at {id}')
        points.extend(p if not points else p[1:])
        last=v
    p=np.asarray(points)
    p=p[np.r_[True,np.linalg.norm(np.diff(p,axis=0),axis=1)>1e-7]]
    if len(p)<2: raise ValueError("zero-length route")
    return p,edges[ids[0]][0],last

def station(p):
    return np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]

def sample(p,step=.4):
    s=station(p); t=np.linspace(0,s[-1],max(3,math.ceil(s[-1]/step)+1))
    return t,np.column_stack([np.interp(t,s,p[:,i]) for i in range(2)])

def tangent(p,from_end=False,look=4):
    q=p[::-1] if from_end else p
    s=station(q); t=min(look,s[-1])
    v=np.array([np.interp(t,s,q[:,i]) for i in range(2)])-q[0]
    return v/np.linalg.norm(v)*(-1 if from_end else 1)

def fit(p,start=None,end=None):
    """Constrained C2 cubic B-spline over arclength: exact source junctions,
    explicitly shared endpoint headings, positive tangent handles, and
    progressively more spans. Prefer the greatest measured radius within the
    declared source-deviation budget; hold all remaining physical conflicts.
    """
    s,q=sample(p); length=s[-1]; t=s/length
    start=tangent(p) if start is None else start; end=tangent(p,True) if end is None else end
    candidates=[]
    _,dense=sample(p,.10)
    for spans in range(1,13):
        knots=np.r_[np.zeros(4),np.linspace(0,1,spans+1)[1:-1],np.ones(4)]
        n=len(knots)-4
        basis=BSpline.design_matrix(t,knots,3).toarray()
        # Control #1 and penultimate lie on the required start/end tangent.
        # Their positive handle lengths and all interior controls are unknowns.
        base=np.zeros((n,2));base[0:2]=p[0];base[-2:]=p[-1]
        columns=[]
        for ctrl, vec in [(1,start),(n-2,-end)]:
            g=np.zeros((n,2));g[ctrl]=vec;columns.append(g)
        for i in range(2,n-2):
            for axis in range(2):
                g=np.zeros((n,2));g[i,axis]=1;columns.append(g)
        # One-span cubic has two constrained handles and no free controls.
        A=np.column_stack([(basis@g).ravel() for g in columns])
        y=(q-basis@base).ravel()
        lo=np.r_[np.full(2,length/(spans*30)),np.full(len(columns)-2,-np.inf)]
        hi=np.r_[np.full(2,length*1.5/spans),np.full(len(columns)-2,np.inf)]
        D=np.diff(np.eye(n),n=2,axis=0)
        R=np.column_stack([(D@g).ravel() for g in columns]); ry=-(D@base).ravel()
        for lam in (0., .5, 2., 8., 30., 100.):
            A2=np.vstack((A,lam*R));y2=np.r_[y,lam*ry]
            sol=lsq_linear(A2,y2,bounds=(lo,hi))
            ctrl=base+sum((w*g for w,g in zip(sol.x,columns)),np.zeros_like(base))
            cs=BSpline(knots,ctrl,3)
            tt=np.linspace(0,1,max(3,math.ceil(length/.15)+1));r=cs(tt)
            v=cs(tt,1);a=cs(tt,2);speed=np.linalg.norm(v,axis=1)
            if speed.min()<length*.05:continue
            k=np.abs(v[:,0]*a[:,1]-v[:,1]*a[:,0])/speed**3
            dev=max(cKDTree(dense).query(r)[0].max(),cKDTree(r).query(dense)[0].max())
            candidates.append((float(dev),float(1/max(k.max(),1e-12)),r,spans,cs))
    if not candidates:raise ValueError('no regular spline fit')
    options=[c for c in candidates if c[0]<=DEV_LIMIT]
    return max(options,key=lambda c:c[1]) if options else min(candidates,key=lambda c:c[0])

def cross_section(lanes):
    return {'lanes':lanes,'laneWidthM':LANE,'innerShoulderM':INNER,'outerShoulderM':OUTER,
            'fullWidthM':lanes*LANE+INNER+OUTER}

def prepare(edges):
    paths={n:chain(ids,edges) for n,ids in PATHS.items()}
    # The source graph verifies the feeder joins, not the grade/number of lanes.
    for a,b in [('north_approach','north_shared_sweep'),('street_feed','north_shared_sweep'),
                ('south_to_east','east_receiver'),('north_shared_sweep','east_receiver')]:
        if paths[a][2]!=paths[b][1] or math.dist(paths[a][0][-1],paths[b][0][0])>.05:
            raise ValueError(f'not an actual source join: {a} -> {b}')
    join1=paths['north_shared_sweep'][0]; join2=paths['east_receiver'][0]
    j1=tangent(join1);j2=tangent(join2)
    end_tangents={'north_approach':j1,'street_feed':j1,'north_shared_sweep':j2,'south_to_east':j2}
    starts={'north_shared_sweep':j1,'east_receiver':j2}
    out={}; private={}
    for n,(p,u,v) in paths.items():
        dev,radius,f,sigma,cs=fit(p,starts.get(n),end_tangents.get(n))
        count=4 if n=='east_receiver' else 1 if n in ('north_approach','street_feed') else 2
        metrics={'sourceLengthM':float(station(p)[-1]),'fitLengthM':float(station(f)[-1]),
                 'bidirectionalSampledDeviationM':dev,'minimumSampledRadiusM':radius,
                 'cubicSpans':sigma,'section':cross_section(count),
                 'planScreenPassed':dev<=DEV_LIMIT and radius>=RADIUS_REVIEW}
        out[n]=metrics
        private[n]={'source':p.tolist(),'fit':f.tolist()}
    # Width collision screen on the two approaching lanes, excluding the actual
    # last 15 game m where an explicitly modeled taper/merge would be required.
    def separation(a,b):
        pa=np.asarray(private[a]['fit']); pb=np.asarray(private[b]['fit'])
        pa=pa[station(pa)<station(pa)[-1]-15];pb=pb[station(pb)<station(pb)[-1]-15]
        return float(cKDTree(pa).query(pb)[0].min())
    return {'activation':'held','horizontalScale':SCALE,'naturalVerticalScaleCandidate':.125,
            'sectionAssumptions':'proposed physical game metres; not surveyed widths',
            'deviationScreenM':DEV_LIMIT,'radiusReviewM':RADIUS_REVIEW,'routes':out,
            'mergeTopology':'source node+relative level confirmed for NB and feed, then SB and shared sweep',
            'streetFeedOrigin':'source confirms feed into NB sweep; E Street local access and lane count require independent verification',
            'elevationOrder':'owner design: higher street feed meets climbing NB, both climb and turn onto elevated SR54E ridge; no surveyed deck elevations assigned',
            'minPreMergeCenterSpacingExcludingLast15M':separation('north_approach','street_feed'),
            'separateFullShoulderCenterSpacingM':cross_section(1)['fullWidthM'],
            'physicalGates':['lane/shoulder taper and width conflicts','surveyed deck/soffit elevations and crossing clearance',
                             'land mask and ridge/river integration','navigation lane IDs and native wheel/contact replay']},private

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('inputs',nargs='+',type=Path);parser.add_argument('--output',type=Path,required=True)
    a=parser.parse_args()
    # Private source derivatives must not be written into a Git checkout.
    if any((p/'.git').exists() for p in (a.output.resolve(),*a.output.resolve().parents)):
        parser.error('output must be outside a Git checkout')
    edges,pins=read_edges(a.inputs);metrics,private=prepare(edges);metrics['sourceSHA256']=pins
    a.output.mkdir(parents=True,exist_ok=True)
    (a.output/'summary.json').write_text(json.dumps(metrics,indent=2)+'\n')
    (a.output/'private-fit.json').write_text(json.dumps(private)+'\n')
    print(json.dumps(metrics,indent=2))
if __name__=='__main__':main()
