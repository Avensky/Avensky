#!/usr/bin/env python3
"""Inactive owner-directed WB/E Street descent and merge review; no world writes."""
import argparse, json, math
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from review_sweetwater_sweeps import (PATHS, project, chain, station, tangent, fit, cross_section,
                                    DEV_LIMIT, RADIUS_REVIEW, prepare)
from review_sweetwater_support import read_complete, sha

# Preserve source directed graph and relative node levels.  WB is source label
# for traffic traveling from SR-54 toward I-5 / the bay.
EXIT_PATHS={
    'wb_common':[209325,209350,131449,220911,220913,220914],
    'wb_to_i5s':[209315,139500],
    'wb_to_e_st':[209314],
    'i5s_to_e_st':[209316,139460,139461],
    'e_st_shared':[139470],
    'i5s_through':[139486,139499],
    'i5s_after_merge':[139459],
    'e_st_nb_feed':[139494],
}
JOIN_PAIRS=[
    ('wb_common','wb_to_i5s'),
    ('wb_common','wb_to_e_st'),
    ('wb_to_e_st','e_st_shared'),
    ('i5s_to_e_st','e_st_shared'),
    ('wb_to_i5s','i5s_after_merge'),
    ('i5s_through','i5s_after_merge'),
]
NOMINAL_LANES={'wb_common':2,'wb_to_i5s':1,'wb_to_e_st':1,'i5s_to_e_st':1,
               'e_st_shared':2,'i5s_through':4,'i5s_after_merge':4,'e_st_nb_feed':1}

def unpack(source,needed):
    edges={}
    for f in source['features']:
        a={k.lower():v for k,v in f['properties'].items()}; i=a['roadsegid']
        if i not in needed:continue
        if i in edges or f['geometry']['type']!='LineString' or a['segstat']!='M' or a['oneway'] not in ('F','B'):
            raise ValueError(f'invalid edge: {i}')
        q=f['geometry']['coordinates']
        if len(q)<2 or not all(len(p)>=2 and all(math.isfinite(c) for c in p[:2]) for p in q):
            raise ValueError(f'invalid coordinates: {i}')
        edges[i]=((a['fnode'],a['f_level']),(a['tnode'],a['t_level']),
                  tuple(project(p) for p in q),a['rd20name'])
    if set(edges)!=needed:raise ValueError(f'missing edge IDs {needed-set(edges)}')
    return edges

def assert_join(a,b):
    if a[2]!=b[1] or math.dist(a[0][-1],b[0][0])>.05:
        raise ValueError('join must agree in node ID, level, and position')

def unit(v):
    return v/np.linalg.norm(v)

def normalized_profile(s,length,h0,h1,g0=0.,g1=0.,a0=0.,a1=0.):
    """Quintic profile with endpoint position, grade and curvature continuity.
    Heights may be actual game metres only if independently verified; preview
    uses dimensionless example units.  Slopes therefore are not road grades.
    """
    if length<=0:raise ValueError('nonpositive path length')
    t=np.asarray(s,dtype=float)/length
    if np.any(t<0) or np.any(t>1):raise ValueError('outside profile')
    c=np.empty(6);c[:3]=[h0,g0*length,a0*length**2/2]
    c[3:]=np.linalg.solve([[1,1,1],[3,4,5],[6,12,20]],
      [h1-c[:3].sum(),g1*length-c[1]-2*c[2],a1*length**2-2*c[2]])
    h=np.polynomial.polynomial.polyval(t,c)
    d=np.polynomial.polynomial.polyval(t,np.arange(1,6)*c[1:])/length
    dd=np.polynomial.polynomial.polyval(t,np.arange(2,6)*np.arange(1,5)*c[2:])/length**2
    return h,d,dd

def demo_profiles(fits):
    # Relative design units only.  1=illustrative high ridge; 0=I-5 deck.
    # Fork carries a common height/grade. E-St shared node likewise. The actual
    # deck anchors, required grades, crossing clearance are all still unknown.
    limits={'wb_common':(1.,.62), 'wb_to_i5s':(.62,0.),'wb_to_e_st':(.62,.16),
            'i5s_to_e_st':(0.,.16),'e_st_shared':(.16,.22),'i5s_through':(0.,0.),'i5s_after_merge':(0.,0.)}
    result={}
    # Smooth nonzero shared descending grade keeps the fork from flattening.
    lengths={k:float(station(np.asarray(fits[k]['fit']))[-1]) for k in limits}
    gd=-.005 # dimensionless height units/game m; NOT a physical road grade
    # End of E-St feeders uses common flat tangent.  Shared approach can then
    # climb gently or descend based on independently supplied street anchor.
    for k,(a,b) in limits.items():
        s=station(np.asarray(fits[k]['fit']))
        g0=gd if k in ('wb_to_i5s','wb_to_e_st') else 0.
        g1=gd if k=='wb_common' else 0.
        h,d,dd=normalized_profile(s,lengths[k],a,b,g0,g1)
        result[k]={'stationGameM':s.tolist(),'relativeHeight':h.tolist(),'dUds':d.tolist(),'d2Uds2':dd.tolist()}
    return result

def build(source):
    needed=set(sum(PATHS.values(),[])+sum(EXIT_PATHS.values(),[])+[137737,38478,25374,208820])
    edges=unpack(source,needed)
    p={k:chain(ids,edges) for k,ids in EXIT_PATHS.items()}
    for a,b in JOIN_PAIRS:assert_join(p[a],p[b])
    # Both endpoint joins to I-5 S must use level 1; at node 108084 the
    # WB-to-I5S ramp is level 1 while I5S-to-E Street crosses at level 2.
    endpoint=edges[139500][1]
    if endpoint!=edges[139459][0] or endpoint!=edges[139499][1]:raise ValueError('I5S merge mismatch')
    if edges[209316][0]!=edges[139486][0]:raise ValueError('I5S exit split mismatch')
    if edges[209315][1][0]!=edges[139460][1][0] or edges[209315][1]==edges[139460][1]:
        raise ValueError('expected grade-separated SB ramp crossing')
    if edges[139494][1]!=edges[139482][0]:raise ValueError('E Street feed origin mismatch')
    if edges[209325][0]!=edges[137737][1]:raise ValueError('SR54 WB source junction mismatch')
    if edges[139470][1]!=edges[38478][1]:raise ValueError('E Street destination mismatch')
    if edges[139494][0]!=edges[25374][0] or edges[139494][0]!=edges[208820][1]:raise ValueError('E Street origin mismatch')
    if math.dist(edges[209315][2][-1],edges[139460][2][-1])>.05:raise ValueError('grade crossing source positions mismatch')
    # Shared tangent at each fork or merge; exact node coordinates retained.
    j0=unit(tangent(p['wb_to_i5s'][0])+tangent(p['wb_to_e_st'][0]))
    j1=tangent(p['e_st_shared'][0])
    j2=tangent(np.asarray(edges[139459][2]))
    main_start=tangent(np.asarray(edges[139486][2]))
    _,old=prepare({k:edges[k] for k in set(sum(PATHS.values(),[]))})
    j3=tangent(np.asarray(old['street_feed']['fit']))
    starts={'wb_to_i5s':j0,'wb_to_e_st':j0,'e_st_shared':j1,'i5s_to_e_st':main_start,'i5s_after_merge':j2}
    ends={'wb_common':j0,'wb_to_e_st':j1,'i5s_to_e_st':j1,'wb_to_i5s':j2,'e_st_nb_feed':j3,'i5s_through':j2}
    result={}; metrics={}
    for k,(q,_,__) in p.items():
        dev,r,f,n,cs=fit(q,starts.get(k),ends.get(k))
        result[k]={'fit':f.tolist(),'source':q.tolist(),'startUnitTangent':unit(cs(0.,1)).tolist(),'endUnitTangent':unit(cs(1.,1)).tolist()}
        metrics[k]={'sourceLengthM':float(station(q)[-1]),'fitLengthM':float(station(f)[-1]),
          'maxDeviationM':dev,'minRadiusM':r,'cubicSpans':n,'reviewSection':cross_section(NOMINAL_LANES[k]),
          'planScreenPassed':dev<=DEV_LIMIT and r>=RADIUS_REVIEW}
    for a,b in JOIN_PAIRS:
        if not np.allclose(result[a]['endUnitTangent'],result[b]['startUnitTangent'],atol=1e-10):raise ValueError('tangent discontinuity')
    # Conservative pre-merge width check, not an exact pavement taper.
    def sep(a,b,trim=15.):
        x=np.asarray(result[a]['fit']);y=np.asarray(result[b]['fit'])
        x=x[station(x)<station(x)[-1]-trim];y=y[station(y)<station(y)[-1]-trim]
        return float(cKDTree(x).query(y)[0].min())
    spacing=sep('wb_to_e_st','i5s_to_e_st')
    return {'activation':'held','sourceEdges':len(needed),'routeMetrics':metrics,
       'eStreetPreMergeMinSpacingM':spacing,'shoulderPairSpacingRequiredM':cross_section(1)['fullWidthM'],
       'crossing':'same node number 108084, different relative level: do not connect',
       'vertical':'normalized-only demonstration; independently verified deck anchors required',
       'physicalGates':['source-radius/deviation review','merge width and lane tapers','independent deck heights and grade separation',
                        'bank/bikeway and support conflict validation','native wheel/contact/navigation replay']}, {'previous':old,'exits':result,'profiles':demo_profiles(result)}

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--sources',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    args=p.parse_args()
    if any((q/'.git').exists() for q in (args.output.resolve(),*args.output.resolve().parents)):p.error('private output must be outside Git')
    doc,query=read_complete(args.sources,'roads')
    metrics,private=build(doc);metrics['sourceSHA256']=sha(args.sources/'roads-private.json')
    args.output.mkdir(parents=True,exist_ok=True)
    (args.output/'summary.json').write_text(json.dumps(metrics,indent=2)+'\n')
    (args.output/'private-exits.json').write_text(json.dumps(private))
    print(json.dumps(metrics,indent=2))
if __name__=='__main__':main()
