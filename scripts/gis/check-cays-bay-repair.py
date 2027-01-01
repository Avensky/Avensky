#!/usr/bin/env python3
"""Check Cays surface, wheel rails and cut seams against D24 and the frozen package.

Run after baking. This checks the resulting triangles independently of the
installer. The native Rapier drive test separately verifies real streaming,
suspension, vehicle dynamics, and physical stops.
"""
import argparse
import json
from pathlib import Path
import sys

import numpy as np

p = argparse.ArgumentParser(description=__doc__)
for name in ('patch','cache','room','output'):
    p.add_argument(name,type=Path)
p.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2])
args=p.parse_args()
sys.path.insert(0,str(Path(__file__).resolve().parent))
import importlib.util

folder = args.repo/'scripts/gis'
sys.path.insert(0,str(folder.resolve()))
spec=importlib.util.spec_from_file_location('cays_dem',folder/'coronado-street-grades.py')
grade=importlib.util.module_from_spec(spec)
spec.loader.exec_module(grade)
d=json.loads(args.patch.read_bytes())
q=np.array(d['rows'])
south,north=q[0,0],q[-1,0]
guides=np.array(d['guides']['outer']+d['guides']['inner'])
native = importlib.import_module("cays-native-grade-check")
surface=native.read_layers(args.room,grade.ORIGIN,guides[:,::2])
def interp(x,keys,w):return np.interp(x,keys[::-1],w[::-1])
def rails(z):
 return np.stack([interp(z,q[:,0],a) for a in q[:,1:].T],axis=1).reshape(len(z),4,2)
def triangles(x,z):
 ref=rails(z); rr=ref[:,:,0]
 inside=(z<=south)&(z>=north)&(x>=rr[:,0])&(x<=rr[:,-1]); out=np.full(len(z),np.nan)
 i=np.clip(np.searchsorted(-q[:,0],-z,side='right')-1,0,len(q)-2);k=np.minimum(np.sum(x[:,None]>rr[:,1:-1],axis=1),2)
 jj=np.arange(len(z)); southrow=q[i,1:].reshape(-1,4,2);northrow=q[i+1,1:].reshape(-1,4,2)
 t=(q[i,0]-z)/(q[i,0]-q[i+1,0]);sw,se=southrow[jj,k],southrow[jj,k+1];nw,ne=northrow[jj,k],northrow[jj,k+1]
 diag=se+t[:,None]*(nw-se);left=sw+t[:,None]*(nw-sw);right=se+t[:,None]*(ne-se)
 f1=(se[:,1]-sw[:,1])/(se[:,0]-sw[:,0]);f2=(ne[:,1]-nw[:,1])/(ne[:,0]-nw[:,0]);ym=np.where(x<=diag[:,0],left[:,1]+(x-left[:,0])*f1,right[:,1]+(x-right[:,0])*f2)
 return np.where(inside,ym,np.nan)
def stock(x,z):
 p=np.c_[x,z];rd=surface[2].query(p);ee=surface[1].query(p);rd[(rd<ee-.015)]=np.nan
 return rd,ee
def repaired(x,z,roadonly=False):
 h=triangles(x,z);r,e=stock(x,z);outside=np.where(np.isfinite(r),r,e)
 return np.where(np.isfinite(h), h, r if roadonly else outside)
def stats(x):
 n=np.isfinite(x);s=x[n]
 return {'n':len(x),'hits':int(n.sum()),'maxAbsM':float(np.abs(s).max()) if len(s) else None,'p95AbsM':float(np.quantile(np.abs(s),.95)) if len(s) else None,'signedMeanM':float(s.mean()) if len(s) else None}
qa={}
for l,limit,sg in [('south',south,1),('north',north,-1)]:
 w,e,sh=rails(np.array([limit]))[0,[0,2,3],0];x=np.linspace(w,sh,130);dz=.002;inside=np.ones(len(x))*(limit-sg*dz);outside=np.ones(len(x))*(limit+sg*dz)
 iy=triangles(x,inside);oy,_=stock(x,outside);qa[l+'EndStep']=stats(iy-oy)
 # At the end itself there is no ambiguity from a skim within 1 mm of side edges.
 z=np.full(len(x),limit);p=rails(z);ym=triangles(x,z);ro,_=stock(x,z);qa[l+'EndContact']=stats(ym-ro)
for side,col,sg in [('west',0,-1),('shoulder',3,1)]:
 z=np.linspace(south,north,545);x=rails(z)[:,col,0];inside=x-sg*.002;outside=x+sg*.002
 iy=triangles(inside,z);ro,earth=stock(outside,z);oy=np.where(np.isfinite(ro),ro,earth)
 qa[side+'SideStep']=stats(iy-oy)

for lane,key in enumerate(['inner','outer']):
 g=np.array(d['guides'][key]);s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(g[:,::2],axis=0),axis=1))];u=np.arange(0,s[-1]+.1,.25);u=np.unique(np.r_[u[u<=s[-1]],s[-1]])
 x,y,z=np.stack([np.interp(u,s,g[:,j]) for j in range(3)]);t=np.c_[np.gradient(x),np.gradient(z)];t/=np.linalg.norm(t,axis=1)[:,None];r=np.c_[-t[:,1],t[:,0]]
 p=np.c_[x,z]
 all_ok=np.ones(len(u),bool);before_ok=np.ones(len(u),bool)
 for front,lateral in ((0,0),(1.30,-.89),(1.30,.89),(-1.27,-.89),(-1.27,.89)):
  at=p+front*t+lateral*r;h=repaired(*at.T,roadonly=True);raw,_=stock(*at.T);all_ok&=np.isfinite(h)&(abs(h-y)<.5);before_ok&=np.isfinite(raw)&(abs(raw-y)<.5)
 qa[key+'Poses']={'before':int(before_ok.sum()),'after':int(all_ok.sum()),'n':len(u),'failingZ':z[~all_ok].tolist()[:10],'staticCenterVsGuide':stats(repaired(x,z,True)-y)}
 z=np.linspace(south,north,341);a=rails(z);p=np.linspace(0.,1.,17);x=a[:,lane,0,None]+(a[:,lane+1,0,None]-a[:,lane,0,None])*p;zz=np.tile(z[:,None],(1,len(p)))
 surf=triangles(x.ravel(),zz.ravel());source,pins=grade.tile_samples(x.ravel(),zz.ravel(),args.cache,False,d['source']['groundTilesSha256']);source-=2
 core=(zz.ravel()<=9424)&(zz.ravel()>=9398)
 margin=core&(np.tile(p,len(z))>=.49)&(np.tile(p,len(z))<=.51)
 qa[key+'CoreFit']=stats((surf-source)[core]);qa[key+'CoreCenter']=stats((surf-source)[margin]);qa[key+'EntirePatchVsD24']=stats(surf-source)
 caf=(a[:,lane+1,1]-a[:,lane,1])/(a[:,lane+1,0]-a[:,lane,0]);qa[key+'CrossfallPct']=[round(float(v)*100,4) for v in (caf.min(),caf.max())]

for key in ('innerPoses','outerPoses'):
    if qa[key]['after'] != qa[key]['n'] or qa[key]['staticCenterVsGuide']['maxAbsM']>.025:
        raise ValueError('Incomplete corrected geometric wheel support or discontinuous guide.')
for key in ('southEndContact','northEndContact','westSideStep'):
    if qa[key]['hits']!=qa[key]['n'] or qa[key]['maxAbsM']>.005:
        raise ValueError('Physical seam did not meet the original pavement.')
if qa['outerCoreCenter']['maxAbsM']>.085 or qa['innerCoreCenter']['maxAbsM']>.085:
    raise ValueError('Through lane exceeds the D24 alignment tolerance.')
args.output.write_text(json.dumps(qa,indent=2,allow_nan=False)+'\n')
