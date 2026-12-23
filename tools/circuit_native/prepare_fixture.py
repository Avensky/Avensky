"""Private, read-only native collision diagnostic exporter; no live loader."""
import argparse, csv, hashlib, json, struct, zipfile
from pathlib import Path
from collections import Counter, defaultdict
import numpy as np
from scipy.ndimage import gaussian_filter1d

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def rays(x,y,t,shifts):
    n=np.c_[-t[:,1],t[:,0]]
    for shift in shifts:
        q=np.stack([x+front*1.285*t+(side*.76+shift)*n for front,side in [(1,1),(1,-1),(-1,1),(-1,-1)]],axis=1)
        yield shift,np.c_[q[:,:,0].ravel(),np.repeat(y,4),q[:,:,1].ravel()]
def main():
    a=argparse.ArgumentParser()
    for name in ('mesh','labels','design','trace-dir','ledger','out'):
        a.add_argument('--'+name,type=Path,required=True)
    a.add_argument('--mesh-sha256',required=True)
    a.add_argument('--east-origin',type=float,required=True)
    a.add_argument('--north-origin',type=float,required=True)
    g=a.parse_args();g.out.mkdir(parents=True,exist_ok=True)
    if sha(g.mesh)!=g.mesh_sha256: raise ValueError('unmatched private mesh')
    z=dict(np.load(g.mesh,allow_pickle=False)); lab=dict(np.load(g.labels,allow_pickle=False))
    groups=[];alltri=[]
    for va,fa,la in [('v','f','road'),('pv','pf','patch'),('mv','mf','merge')]:
        v=z[va].astype('<f4');f=z[fa].astype('<u4');l=lab[la]
        assert v.ndim==2 and v.shape[1]==3 and f.ndim==2 and f.shape[1]==3 and len(l)==len(f)
        assert np.isfinite(v).all() and f.max()<len(v)
        alltri.append(v[f])
        for name in np.unique(l):
            ff=f[l==name]; ids,idx=np.unique(ff,return_inverse=True)
            groups.append((str(name),v[ids],idx.reshape(-1,3).astype('<u4')))
    t=np.concatenate(alltri).astype(float)
    assert np.all(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])[:,1]>1e-7)
    # Native window accounting uses the exact D24 west/north key convention.
    en=np.stack([t[:,:,0]+g.east_origin-.25,t[:,:,2]-g.north_origin-.25],axis=-1)
    owner=np.floor(en.mean(axis=1)/10).astype(np.int32)*10
    tiles,counts=np.unique(owner,axis=0,return_counts=True)
    lo=np.floor(en.min(axis=1)/10).astype(np.int32)*10
    hi=np.floor(en.max(axis=1)/10).astype(np.int32)*10
    halo=np.max(np.maximum(owner-lo,hi-owner),axis=0)
    # AABB-bounded owner halo for every exact triangle. Do not clip or snap vertices.
    refs=defaultdict(set)
    for k,l,h in zip(owner,lo,hi):
        key=tuple(map(int,k))
        for x in range(int(l[0]),int(h[0])+10,10):
            for y in range(int(l[1]),int(h[1])+10,10): refs[(x,y)].add(key)
    window_faces={tuple(map(int,k)):int(n) for k,n in zip(tiles,counts)}
    with zipfile.ZipFile(g.ledger) as ledger:
        raw=ledger.read('cells.csv').decode()
    dry={(int(r['west']),-int(r['north'])) for r in csv.DictReader(raw.splitlines())}
    assert len(dry)>0
    probes=[];blocks=[];offset=0;loop_scope=[]
    def append(name,q):
        nonlocal offset
        q=np.asarray(q,dtype='<f4');assert np.isfinite(q).all()
        probes.append(q);blocks.append(dict(name=name,start=offset,count=len(q)));offset+=len(q)
    for name in ['clockwise_candidate','counterclockwise_candidate']:
        p=np.loadtxt(g.trace_dir/(name+'-replay.csv'),delimiter=',',skiprows=1)
        x=p[:,[1,3]];y=p[:,2];d=np.roll(x,-1,axis=0)-np.roll(x,1,axis=0);T=d/np.linalg.norm(d,axis=1)[:,None]
        for shift,q in rays(x,y,T,[0,-.75,.75,-1.25,1.25]): append(f'{name}:{shift:+.2f}',q)
        keys=np.floor(np.c_[x[:,0]+g.east_origin-.25,x[:,1]-g.north_origin-.25]/10).astype(int)*10
        covered=np.array([tuple(k) in dry for k in keys])
        bounded=(x[:,0]+g.east_origin>=486870.25)&(x[:,0]+g.east_origin<=487400.25)&(g.north_origin-x[:,1]>=3609009.75)&(g.north_origin-x[:,1]<=3610399.75)
        loop_scope.append({'name':name,'poses':len(p),'center_in_ledger_dry_windows':int(covered.sum()),'center_in_old_native_adapter_bounds':int(bounded.sum())})
    D=json.load(open(g.design));E={e['id']:e for e in D['edges']};P={p['id']:p for p in D['candidate_profiles']}
    for name,m in D['movements'].items():
        if name.endswith('_candidate'):continue
        sections=[]
        for part in m['edges']:
            e=E[part['id']];p=P.get(part['id']);x=np.asarray(p['xz'] if p else e['planning_xz']);y=np.asarray(p['y'] if p else e['planning_y']);geo=np.c_[x[:,0],y,x[:,1]]
            if part['order']!='F':geo=geo[::-1]
            if sections:geo[0]=(sections[-1][-1]+geo[0])/2;sections[-1][-1]=geo[0]
            sections.append(geo)
        raw=np.vstack([v if i==len(sections)-1 else v[:-1] for i,v in enumerate(sections)])
        s0=np.r_[0,np.cumsum(np.linalg.norm(np.diff(raw[:,[0,2]],axis=0),axis=1))];s=np.arange(2.,s0[-1]-2.,.8)
        if len(s)<3:continue
        p=np.column_stack([np.interp(s,s0,raw[:,k]) for k in range(3)])
        x=p[:,[0,2]];y=p[:,1];sm=gaussian_filter1d(x,3.,axis=0,mode='nearest');delta=sm-x;mag=np.linalg.norm(delta,axis=1);x=x+delta*np.minimum(1,1.15/np.maximum(mag,1e-9))[:,None]
        d=np.gradient(x,axis=0);T=d/np.linalg.norm(d,axis=1)[:,None]
        for shift,q in rays(x,y,T,[0]): append(name,q)
    path=g.out/'circuit-native.bin'
    with path.open('wb') as f:
        f.write(struct.pack('<8sII',b'AVCRAY01',len(groups),offset))
        for _,v,i in groups:
            f.write(struct.pack('<II',len(v),len(i)));f.write(v.tobytes());f.write(i.tobytes())
        for p in probes:f.write(p.tobytes())
    # Accounting is a diagnostic, never a residency receipt. No terrain provided.
    touch_load=[sum(window_faces[k] for k in ks) for ks in refs.values()]
    receipt={'format':'AVCRAY01','active':False,'admission':'HOLD','mesh_sha256':sha(g.mesh),'labels_sha256':sha(g.labels),'design_sha256':sha(g.design),'ledger_zip_sha256':sha(g.ledger),'packet_sha256':sha(path),'packet_bytes':path.stat().st_size,'frame':{'east_origin':g.east_origin,'north_origin':g.north_origin,'crs':'EPSG:6340','Y':'trial NAVD88 minus 2m'},'groups':len(groups),'triangles':len(t),'rays':offset,'blocks':blocks,'window_count_centroid_owned':len(tiles),'peak_road_faces_owned_by_window':int(counts.max()),'windows_over_800_road_faces':int((counts>800).sum()),'maximum_neighbor_owner_halo_m':halo.tolist(),'max_road_faces_for_single_touched_window_including_whole_owner_windows':max(touch_load),'ledger_dry_windows':len(dry),'road_owner_windows_in_ledger':len(set(window_faces)&dry),'loop_scope':loop_scope,'native_result':'NOT RUN','caveats':['road-top-only native ray fixture; no powered BRZ, no ground or terrain in fixture','each source surface group is one Rapier shape; deeper hits within a single collider are not independently enumerated','road ownership accounting is not the native Ring or full multi-client stopping union','legacy adapter world rectangle is not full road admission']}
    (g.out/'receipt.json').write_text(json.dumps(receipt,indent=2))
    with (g.out/'road-owner-window-accounting.csv').open('w') as f:
        w=csv.writer(f);w.writerow(['west','north','road_faces','in_ledger_dry']);w.writerows([k[0],-k[1],v,int(k in dry)] for k,v in sorted(window_faces.items()))
    print(json.dumps({k:v for k,v in receipt.items() if k!='blocks'},indent=2))
if __name__=='__main__':main()
