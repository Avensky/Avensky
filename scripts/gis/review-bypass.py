"""Narrow the plan-view review list to vertical envelope candidates."""
import sys,json,copy,hashlib
import numpy as np
import shapely as sh
from shapely.affinity import rotate
from pathlib import Path

def curb_cut(obj,cx):
 if obj['locked'] or obj['yaw']!=0:raise ValueError('Curb needs manual review')
 rebuilt=copy.deepcopy(obj)
 output=[]
 for part in rebuilt['parts']:
  if part['shape']!='box' or part.get('yaw',0):raise ValueError('Unsupported curb')
  center=part['position'][0]
  width=part['size'][0]
  a,b=center-width/2,center+width/2
  l,r=[(cx+offset-obj['position'][0])/obj['size'][0] for offset in (-5.5,5.5)]
  if b<=l or a>=r:
   output.append(part)
   continue
  for start,end in [(a,l),(r,b)]:
   if start>=end:continue
   clip=copy.deepcopy(part)
   slope=part.get('rise',0)/width
   clip['position'][0]=(start+end)/2
   clip['position'][1]+=slope*((start+end)/2-center)
   clip['size'][0]=end-start
   clip['rise']=slope*(end-start)
   output.append(clip)
 rebuilt['parts']=output
 if rebuilt==obj:raise ValueError('Curb opening missed')
 return rebuilt

def vertical(obj,y,b):
 solids=[p for p in obj.get('parts',[]) if p.get('solid',True)]
 if not solids or any(p.get('shape')!='box' or p.get('pitch') or p.get('roll') for p in solids):
  return y-b,y+b
 spans=[(p['position'][1],(p['size'][1]+abs(p.get('rise',0)))/2) for p in solids]
 return y+b*min(v-h for v,h in spans),y+b*max(v+h for v,h in spans)

def review(d,world):
 link=d['link']
 e=np.asarray(link['edges'])
 h=np.asarray(link['height'])
 lo,hi=link['covered']
 lower=np.minimum(h[1:],h[:-1])-.35
 upper=np.maximum(h[1:],h[:-1])+5.5
 strips=sh.polygons(np.concatenate((e[:-1],e[1:,::-1]),axis=1))
 tree=sh.STRtree(strips)
 hits=[]
 for obj in world['authored_layout']['objects']:
  if obj['id'] not in link['review']:continue
  x,y,z=obj['position'];w,b,dz=obj['size']
  footprint=rotate(sh.box(x-w/2,z-dz/2,x+w/2,z+dz/2),obj.get('yaw',0)*-1)
  ids=tree.query(footprint,predicate='intersects')
  # Refine the vertical envelope for authored box parts.
  base,top=vertical(obj,y,b)
  ids=ids[(lower[ids]<=top)&(upper[ids]>=base)]
  if not len(ids):continue
  category=('landing' if obj['id']==link['feeder'] else
    'old terrain' if obj['id'].startswith('binational-land-') else 'inspect')
  hits.append(dict(id=obj['id'],category=category,locked=obj['locked'],first=int(ids.min()),last=int(ids.max())))
 return hits

if __name__=='__main__':
 district,world,out=map(Path,sys.argv[1:])
 data=json.loads(district.read_bytes())
 source=json.loads(world.read_bytes())
 hits=review(data,source)
 curb=next(o for o in source['authored_layout']['objects'] if o['id']==data['link']['feeder']+'-walk-0')
 cx=data['link']['landing'][0]
 candidate=curb_cut(curb,cx)
 for p in candidate['parts']:
  assert abs(candidate['position'][0]+p['position'][0]*candidate['size'][0]-cx)>=5.499+p['size'][0]*candidate['size'][0]/2
 for name in ('mts-track-','south-bay-tube-','south-bay-glass-run-'):
  if any(h['id'].startswith(name) for h in hits):raise ValueError('Review crossing '+name)
 report=dict(sourceSHA256=hashlib.sha256(world.read_bytes()).hexdigest(),activation='inactive',review=hits,proposedCurb=candidate)
 with out.open('x') as f:json.dump(report,f,indent=2)
 print(len(hits),[(h['id'],h['first'],h['last']) for h in hits if h['category']!='old terrain'][:30])
