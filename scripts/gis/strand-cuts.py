"""Fit an inactive, compact regional candidate to the revised approach cuts."""
import sys,copy
from scipy.optimize import linprog
import json,numpy as np,shapely as sh
doc=json.load(open(sys.argv[1]));w=doc['objects']
def points(o):return (np.array(o['terrain']['points'])*o['size']+o['position']).reshape(-1,o['terrain']['columns'],3)
def ring(p):return sh.Polygon(np.vstack((p[:,0,::2],p[::-1,-1,::2])))
def surf(rows):
 a=rows[:-1,:-1];b=rows[1:,:-1];c=rows[:-1,1:];d=rows[1:,1:]
 return np.stack([a,b,c,c,b,d],2).reshape(-1,3,3)
names=['Silver Strand · highway','Silver Strand · bike path','Path buffer','Bicycle crossing','Imperial Beach · apron']
bore=np.concatenate([points(o)[:-1] for o in w if o['name']=='Bay Link · two-way tunnel'])
for o in w:
 if o['name']=='Bay Link · two-way tunnel':last=points(o)[-1]
bore=np.concatenate([bore,last[None]])
roof=np.concatenate([points(o) for o in w if o['name']=='Bay Link · ceiling'])
lo,hi=[np.argmin(np.linalg.norm(bore[:,0,::2]-v[0,::2],axis=1)) for v in (roof[0],roof[-1])]
cut=sh.union_all([ring(bore[:lo+1]),ring(bore[hi:])]).buffer(.025,quad_segs=1).simplify(.02)
print('cut',cut.geom_type,len(sh.get_coordinates(cut)))
def chains(ts):
 edges={}
 for i,t in enumerate(ts):
  for j in range(3):edges.setdefault(frozenset([t[j],t[(j+1)%3]]),[]).append(i)
 available=set(range(len(ts)))
 while available:
  best=[]
  for i in sorted(available):
   for j in range(3):
    f=ts[i];chain=[f[j],f[(j+2)%3],f[(j+1)%3]];ids=[i]
    while True:
     key=frozenset(chain[-2:])
     options=[k for k in edges[key] if k in available and k not in ids]
     if not options:break
     k=options[0]
     chain.append(next(v for v in ts[k] if v not in key))
     ids.append(k)
    if len(chain)>len(best):best=chain;used=ids
  available.difference_update(used)
  if len(best)%2:
   a,b=best[-3],best[-1];best.insert(-1,tuple((x+y)/2 for x,y in zip(a,b)))
  yield best
def patch(o,p):
 assert not o['locked'] and not o['yaw']
 o=copy.deepcopy(o)
 lo=p.min(axis=(0,1));size=np.maximum(p.max(axis=(0,1))-lo,.02)
 base=lo+size*[.5,0,.5]
 o['position']=base.tolist();o['size']=size.tolist()
 o['terrain'].update(columns=p.shape[1],points=((p.reshape(-1,3)-base)/size).round(9).tolist())
 return o

def weights(tri,xy):
 a,b,c=tri[:,::2]
 u,v=np.linalg.solve(np.stack([b-a,c-a],axis=1),(xy-a).T)
 return np.stack([1-u-v,u,v],axis=1)

def carve(o):
 triangles=surf(points(o))
 heights={};ts=[]
 for tri in triangles:
  polygon=sh.Polygon(tri[:,::2]).difference(cut)
  for t in sh.get_parts(sh.constrained_delaunay_triangles(polygon)):
   xy=sh.get_coordinates(sh.orient_polygons(t,exterior_cw=True))[:3]
   vs=[tuple(p) for p in xy]
   heights.update(zip(vs,weights(tri,xy)@tri[:,1]))
   ts.append(vs)
 def xyz(v):
  if v in heights:return [v[0],heights[v],v[1]]
  raise ValueError('Missing height')
 result=[]
 for i,seq in enumerate(chains(ts)):
  if seq[-2] not in heights:heights[seq[-2]]=(heights[seq[-4]]+heights[seq[-1]])/2
  piece=patch(o,np.array([xyz(v) for v in seq]).reshape(-1,2,3))
  if i:piece['id']+='-cut-'+str(i)
  result.append(piece)
 area=sum(sh.area(sh.polygons(surf(points(t))[:,:,::2])).sum() for t in result)
 expected=sh.area(sh.difference(sh.polygons(triangles[:,:,::2]),cut)).sum()
 if abs(area-expected)>.01:raise ValueError((o['id'],area,expected))
 return result

# Solve for minimum downward movement under the highway. Constraints use
# every intersection vertex, including edges passing through a triangle.
road=np.concatenate([surf(points(o)) for o in w if o['name'] in names and o['id'].startswith('strand-budget')])
def conform(o,road,direction=-1):
 p=points(o)
 if o['id']=='south-bay-grade-e-street-branch':
  p=np.insert(p,1,p[:,0]*.13+p[:,1]*.87,axis=1)
 tri=surf(p);m=p.shape[0]*p.shape[1]
 ids=surf(np.arange(m).reshape(*p.shape[:2],1).repeat(3,2))[:,:,0]
 polys=sh.polygons(road[:,:,::2])
 a,b=sh.STRtree(polys).query(sh.polygons(tri[:,:,::2]),predicate='intersects')
 constraints=[];rhs=[]
 for i,j in zip(a,b):
  xy=sh.get_coordinates(sh.Polygon(tri[i,:,::2]).intersection(polys[j]))
  q=weights(tri[i],xy)
  delta=direction*(q@tri[i,:,1]-weights(road[j],xy)@road[j,:,1])
  for row,d in zip(q,delta):
   if d>.035:continue
   coeff=np.zeros(m);coeff[ids[i]]=row
   constraints.append(-coeff);rhs.append(d-.035)
 if not constraints:return o
 A=np.array(constraints)
 # The most influential local vertices can move first.
 res=linprog(1+4*(1+np.min(A,axis=0)),A,rhs,bounds=(0,13),method='highs')
 if not res.success:raise ValueError(o['id'])
 p[:,:,1]+=direction*res.x.reshape(p.shape[:2])
 print(o['id'],round(max(res.x),3))
 return patch(o,p)

adjust=['south-bay-coast-salt-','south-bay-coast-strand-39','south-bay-grade-e-street-branch','south-bay-j-street-0-6','south-bay-j-street-west-0-12']
result=[]
# Move each stop as a unit along Palm Avenue, clear of the new apron.
for o in w:
 if o['id'].startswith(('mts-seat-', 'mts-pad-', 'mts-bus-')) and o['id'].endswith(('-99411','-60024')):
  assert not o['locked']
  o['position'][0]+=32
  o['position'][2]+=32*np.tan(np.deg2rad(1.486318))
 if o.get('terrain') and o['id'].startswith(tuple(adjust)):
  o=conform(o,road)
 if o['id'] in ('binational-land-12-30-band-25','binational-land-12-30-band-20-floor-part-1','binational-land-12-30-band-16-floor-part-3','binational-land-14-36-floor-part-1'):
  o=conform(o,surf(bore[lo:hi+1]+[0,5.2,0]),1)
 if o['id'].startswith(('binational-land-12-30-band-13-floor-part-2','binational-land-12-30-band-16','binational-land-14-36-floor-part-1','south-bay-coast-estuary-11','south-bay-coast-salt-outer-0')):
  result.extend(carve(o))
 else:result.append(o)
doc['objects']=result
print('objects',len(result))
with open(sys.argv[2],'x') as f:json.dump(doc,f,separators=(',',':'))
