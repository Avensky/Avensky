"""Scan all active original source scene nodes for unhandled visual aperture hits."""
import sys,json
from pathlib import Path
import numpy as np
from clip_west_apertures import accessor,sha
from prepare_west_pilots import glb,hits

def matrix(n):
    if 'matrix' in n:return np.array(n['matrix']).reshape(4,4).T
    x,y,z,w=n.get('rotation',[0,0,0,1]);s=np.array(n.get('scale',[1,1,1]));m=np.eye(4)
    m[:3,:3]=np.array([[1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w],[2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w],[2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y]])*s
    m[:3,3]=n.get('translation',[0,0,0]);return m

def scan(path,receipt,out):
    raw=Path(path).read_bytes();r=json.loads(Path(receipt).read_text())
    if sha(raw)!=r['sourceSha256']:raise ValueError('wrong source')
    d,b=glb(raw);stack=[(i,np.eye(4)) for i in d['scenes'][d.get('scene',0)]['nodes']];seen=set();count=0;prims=0;results={u:[] for u in r['units']}
    while stack:
        i,parent=stack.pop();n=d['nodes'][i];m=parent@matrix(n)
        if i in seen:raise ValueError('duplicate instance path')
        seen.add(i);stack.extend((c,m) for c in n.get('children',[]))
        if 'mesh' not in n:continue
        count+=1
        for pi,p in enumerate(d['meshes'][n['mesh']]['primitives']):
            prims+=1;a=d['accessors'][p['attributes']['POSITION']];lo,hi=np.array(a['min']),np.array(a['max']);corners=np.array([[x,y,z] for x in [lo[0],hi[0]] for y in [lo[1],hi[1]] for z in [lo[2],hi[2]]]);corners=corners@m[:3,:3].T+m[:3,3];lo,hi=corners.min(0),corners.max(0)
            units=[u for u,v in r['units'].items() if np.all(hi>=v['bounds'][0]) and np.all(lo<=v['bounds'][1])]
            if not units:continue
            if p.get('mode',4)!=4:raise ValueError('nontriangle aperture primitive')
            xyz=accessor(d,b,p['attributes']['POSITION']).astype(float)@m[:3,:3].T+m[:3,3];indices=accessor(d,b,p['indices']).reshape(-1,3) if 'indices' in p else np.arange(len(xyz)).reshape(-1,3);ts=xyz[indices]
            for u in units:
                ids=hits(ts,*r['units'][u]['bounds'])
                if len(ids):results[u].append({'nodeIndex':i,'node':n.get('name'),'primitive':pi,'hits':len(ids)})
    report={'sourceSha256':sha(raw),'sceneNodes':len(seen),'meshNodes':count,'primitivesScanned':prims,'units':{}}
    for u,found in results.items():
        expected={(x['nodeIndex'],x['primitive']):x['intersecting'] for x in r['units'][u]['visual']};actual={(x['nodeIndex'],x['primitive']):x['hits'] for x in found};report['units'][u]={'hits':found,'unexpected':[x for x in found if (x['nodeIndex'],x['primitive']) not in expected],'mismatches':[x for x in found if (x['nodeIndex'],x['primitive']) in expected and x['hits']!=expected[(x['nodeIndex'],x['primitive'])]],'missingExpected':len(expected.keys()-actual.keys())}
    Path(out).write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')
if __name__=='__main__':scan(*sys.argv[1:])
