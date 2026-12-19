"""Private source GLB visual aperture composition; never install or publish derivatives."""
import copy, io, json, sys
from pathlib import Path
import numpy as np
from prepare_west_pilots import glb, hits, digest, checked
from clip_west_apertures import accessor, candidate
from compose_west_collision import append_accessor, encode, require
from audit_west_visual_coverage import matrix

KEYS = ('POSITION','NORMAL','TEXCOORD_0','TEXCOORD_1')


def scan(d,b,bounds):
    found = []
    seen = set()
    count = 0
    stack = [(i,np.eye(4)) for i in d['scenes'][d.get('scene',0)]['nodes']]
    while stack:
        i,parent = stack.pop(); n=d['nodes'][i]; m=parent@matrix(n)
        require(i not in seen,'duplicate scene path'); seen.add(i)
        stack.extend((c,m) for c in n.get('children',[]))
        if 'mesh' not in n: continue
        for pi,p in enumerate(d['meshes'][n['mesh']]['primitives']):
            count+=1
            a=d['accessors'][p['attributes']['POSITION']]; lo,hi=a['min'],a['max']
            corners=np.array([[x,y,z] for x in [lo[0],hi[0]] for y in [lo[1],hi[1]] for z in [lo[2],hi[2]]])@m[:3,:3].T+m[:3,3]
            relevant=[u for u,(l,h) in bounds.items() if np.all(corners.max(0)>=l) and np.all(corners.min(0)<=h)]
            if not relevant: continue
            require(p.get('mode',4)==4,'unsupported primitive in opening')
            xyz=accessor(d,b,p['attributes']['POSITION']).astype(float)@m[:3,:3].T+m[:3,3]
            idx=accessor(d,b,p['indices']).reshape(-1,3) if 'indices' in p else np.arange(len(xyz)).reshape(-1,3)
            for u in relevant:
                k=hits(xyz[idx],*bounds[u])
                if len(k): found.append((u,i,pi,len(k)))
    return found,len(seen),count


def run(source,fragment_dir,collision_receipt,out):
    source=Path(source); folder=Path(fragment_dir); out=Path(out)
    raw=source.read_bytes(); fr=(folder/'receipt.json').read_bytes(); cr=Path(collision_receipt).read_bytes()
    require(digest(fr)=='06b5ddfed866c0540c198dac5792921800e81c487a9716dd919addf161801ec4','fragment receipt revision')
    require(digest(cr)=='6a526ae28aaa2ef19847e690e71042093527ede7644aed5fde21e98c8d16cecc','collision receipt revision')
    r,c=json.loads(fr),json.loads(cr)
    require(digest(raw)==r['sourceSha256'],'source revision')
    d,old=glb(raw); original=copy.deepcopy(d); del raw
    b=bytearray(old); changes={}; expected={}; reports=[]; bounds={}
    with checked(folder/'private-aperture-fragments.zip',r['fragmentArchiveSha256']) as z:
        for unit,v in r['units'].items():
            lo,hi=np.array(v['bounds']); newlo=lo.copy(); newlo[1]=c['units'][unit]['newLowerBound']; bounds[unit]=(newlo,hi)
            require(hi[1]==c['units'][unit]['upperBound'],'height mismatch')
            for e in v['visual']:
                ni,pi=e['nodeIndex'],e['primitive']; n=d['nodes'][ni]; mi=n['mesh']; p=d['meshes'][mi]['primitives'][pi]
                require(sum(x.get('mesh')==mi for x in d['nodes'])==1 and not any(k in n for k in ('matrix','rotation','scale','skin','children')),'nonexclusive source mesh')
                require(p.get('mode',4)==4 and set(p['attributes'])==set(KEYS) and p['material']==e['materialIndex'],'primitive contract')
                trans=np.array(n.get('translation',[0,0,0])); a=[accessor(d,old,p['attributes'][k]).astype(float) for k in KEYS]; a[0]+=trans
                ts=np.concatenate(a,axis=1)[accessor(d,old,p['indices']).reshape(-1,3)]
                _,prior=candidate(ts,lo,hi)
                for key,value in prior.items():
                    saved=np.load(io.BytesIO(z.read(f'{unit}/visual/{ni}-{pi}/{key}.npy')),allow_pickle=False)
                    require(np.array_equal(value,saved),'prior fragment mismatch')
                s,patch=candidate(ts,newlo,hi); mask=np.ones(len(ts),bool); mask[patch['replace_indices']]=False
                retained=patch['retained_fragments'].copy()
                normals=retained[:,:,3:6]; lengths=np.linalg.norm(normals,axis=2,keepdims=True)
                require(np.all(lengths>1e-8),'zero clipped normal'); normals/=lengths
                merged=np.concatenate([ts[mask],retained]); merged[:,:,:3]-=trans
                merged=merged.astype('<f4'); key=(mi,pi); expected[key]=merged
                if not len(merged): changes[key]=None
                else:
                    verts,idx=np.unique(merged.reshape(-1,10),axis=0,return_inverse=True)
                    q=copy.deepcopy(p); q['attributes']={k:append_accessor(d,b,verts[:,a0:a1].copy(),kind,5126,34962) for k,a0,a1,kind in zip(KEYS,[0,3,6,8],[3,6,8,10],['VEC3','VEC3','VEC2','VEC2'])}
                    q['indices']=append_accessor(d,b,idx.reshape(-1).astype('<u4'),'SCALAR',5125,34963); changes[key]=q
                reports.append(dict(unit=unit,nodeIndex=ni,meshIndex=mi,primitive=pi,material=p['material'],newTriangles=len(merged),**s))
    original_hits,scene_nodes,primitive_count=scan(original,old,bounds)
    require({(u,i,p) for u,i,p,_ in original_hits}=={(x['unit'],x['nodeIndex'],x['primitive']) for x in reports},'new threshold intersects unexpected visual primitive')
    for mi,mesh in enumerate(d['meshes']):
        rebuilt=[]
        for pi,p in enumerate(mesh['primitives']):
            q=changes.get((mi,pi),p)
            if q is None: continue
            if (mi,pi) in expected:
                attrs=np.concatenate([accessor(d,b,q['attributes'][k]) for k in KEYS],axis=1)
                require(np.array_equal(attrs[accessor(d,b,q['indices']).reshape(-1,3)],expected[(mi,pi)]),'attribute roundtrip')
            rebuilt.append(q)
        require(bool(rebuilt),'empty mesh'); mesh['primitives']=rebuilt
    strict={u:(l+1e-5,h-1e-5) for u,(l,h) in bounds.items()}
    remaining,n2,p2=scan(d,b,strict); require(not remaining and n2==scene_nodes,'remaining visual obstruction')
    require(d['nodes']==original['nodes'] and d['scenes']==original['scenes'],'node identity changed')
    for k in ('images','textures','materials','samplers','extensionsUsed'):
        require(d.get(k)==original.get(k),'resource identity changed '+k)
    require(b[:len(old)]==old,'original binary changed')
    output=encode(d,b); rd,rb=glb(output)
    require(rd==d and rb==b,'encoded GLB mismatch')
    out.mkdir(parents=True,exist_ok=True); (out/'west-visual-candidate.glb').write_bytes(output)
    report=dict(evidenceClass='offline full source visual GLB composition, not runtime',active=False,nativeAccepted=False,deployedRevision=None,sourceSha256=r['sourceSha256'],collisionCandidateSha256=c['candidateSha256'],collisionReceiptSha256=digest(cr),candidateSha256=digest(output),candidateBytes=len(output),originalBytes=source.stat().st_size,sceneNodes=scene_nodes,originalPrimitives=primitive_count,candidatePrimitives=p2,changedPrimitives=len(changes),removedEmptyPrimitives=sum(x is None for x in changes.values()),strictInteriorHits=0,originalBinaryPreserved=True,resourcesPreserved=True,attributeRoundtrip=True,units={u:{'bounds':[l.tolist(),h.tolist()]} for u,(l,h) in bounds.items()},primitives=reports)
    (out/'receipt.json').write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')


if __name__=='__main__': run(*sys.argv[1:])
