"""Build land and sea masks in the same X/Z frame as the regional collision draft."""
from shapely.geometry import mapping,shape
import sys,json
import numpy as np
import shapely as sh
from pathlib import Path

source,regional,out,final=map(Path,sys.argv[1:])
data=json.loads(source.read_bytes())
layout=json.loads(regional.read_bytes())
extent=sh.box(*data['bounds'])
water=[]
for tile in data['tiles']:
 points=np.array(tile['positions'])[:,::2]+tile['origin']
 faces=np.array(tile['faces'])[np.array(tile['classes'])==1]
 if len(faces):water.append(sh.union_all(sh.polygons(points[faces]),grid_size=1e-5))
wet=sh.union_all(water,grid_size=1e-5)
dry=sh.difference(extent,wet,grid_size=1e-5)
road=sh.LineString(np.array(data['road'])[:,::2])
sh.prepare(dry)
group=next(g for g in layout['groups'] if g['id']=='silver-strand')
objects=layout['objects']
stale=[];parks=[]
for o in list(objects):
 if o['id'].startswith('south-bay-coast-strand-'):
  p=(np.asarray(o['terrain']['points'])*o['size']+o['position']).reshape(-1,o['terrain']['columns'],3)
  f=sh.Polygon(np.vstack([p[:,0,::2],p[::-1,-1,::2]])).buffer(0)
  if wet.covers(f):
   if o['locked']:raise ValueError('Locked former shoreline')
   if o['name']=='Silver Strand park':parks.append(o)
   else:stale.append(o['id'])
   objects.remove(o)
  elif o['id']=='south-bay-coast-strand-0':
   if o['locked']:raise ValueError('Locked former shoreline')
   # Retain only the connected north remnant, never trim across mapped land.
   last=len(p)-1
   while last>1 and wet.covers(sh.Polygon(np.vstack([p[last-1,:,::2],p[last,::-1,::2]])).buffer(0)):last-=1
   o['terrain']['points']=o['terrain']['points'][:(last+1)*p.shape[1]]
   print('retained north rows',last+1)
print('retired',stale)
def edge(name,side):
 rows=[]
 for o in objects:
  if o['name']==name and o['id'].startswith('strand-budget'):
   a=np.array(o['terrain']['points'])[side::2]*o['size']+o['position']
   rows.extend(a[1:] if rows else a)
 return np.array(rows)
def add(id,name,rows,color):
 p=rows.reshape(-1,3)
 size=np.maximum(.02,p.max(axis=0)-p.min(axis=0))
 center=p.min(axis=0)+size*[.5,0,.5]
 assert size.max()<512
 obj=dict(id=id,name=name,piece='terrain-grid',color=color,yaw=0,locked=False,solid=True,
  parts=[],size=size.tolist(),position=center.tolist(),terrain=dict(surface='sand',columns=2,points=((p-center)/size).round(8).tolist()))
 objects.append(obj);group['objectIds'].append(id)
left=edge('Silver Strand · highway',0);right=edge('Silver Strand · bike path',1)
direction=right[:,::2]-left[:,::2];direction/=np.linalg.norm(direction,axis=1)[:,None]
selected=(left[:,2]>675)&(left[:,2]<1550)
banks=[]
for label,border,sign in [('pacific',left,-1),('bay',right,1)]:
 inner=border[selected].copy();inner[:,1]-=.045
 n=sign*direction[selected]
 reach=np.full(len(n),46. if sign<0 else 26.)
 def footprint(i):
  a,b=inner[i:i+2,::2]
  return sh.Polygon([a,b,b+n[i+1]*reach[i+1],a+n[i]*reach[i]])
 for i in range(len(n)-1):
  for _ in range(65):
   poly=footprint(i)
   if poly.is_valid and dry.covers(poly):break
   reach[i:i+2]*=.91
  else:raise ValueError('No dry shoulder')
 polygons=[footprint(i) for i in range(len(n)-1)]
 assert all(dry.covers(p) and p.is_valid for p in polygons)
 banks.extend(polygons)
 outer=inner.copy();outer[:,::2]+=n*reach[:,None]
 outer[:,1]=np.maximum(.015,inner[:,1]-.065*reach)
 rows=np.stack([outer,inner] if sign<0 else [inner,outer],axis=1)
 for i in range(0,len(rows)-1,12):
  add('strand-'+label+'-'+str(i),'Strand · '+label+' bank',rows[i:i+13],'#d7be8e' if sign<0 else '#8eaa72')
# Refit the two park footprints on surveyed dry sites. Keep their IDs.
if len(parks)!=2:raise ValueError("Expected two submerged park footprints")
for park,site in zip(parks,[v for v in data['sites'] if v[0]=='park'],strict=False):
 _,x,z,yaw,side,index=site
 n=np.array([np.cos(yaw),-np.sin(yaw)])
 center=np.array([x,z])
 quad=np.array([center+n*a+n[::-1]*[-1,1]*b for b in [-10,10] for a in [-10,10]])
 polygon=sh.Polygon(quad[[0,1,3,2]])
 assert dry.covers(polygon) and polygon.distance(road)>14.1
 park['position']=[x,.22,z]
 park['size']=[20,.02,20];park['yaw']=float(np.degrees(yaw))
 park['terrain']['points']=[[-.5,0,-.5],[.5,0,-.5],[-.5,0,.5],[.5,0,.5]]
 objects.append(park)
 group['objectIds'].append(park['id'])
print('bank area' ,sh.union_all(banks).area,'objects',len(objects))
# Sector masks follow the mapped coast, including inlets and dry islands.
# Keep unclassified land outside the narrow district as its existing region.
district=sh.intersection(dry,road.buffer(95,cap_style=2))
zones=[]
for name,low,high in [('coronado',0,675),('silver-strand',675,1550),('imperial-beach',1550,1875)]:
 area=sh.intersection(district,sh.box(-500,low,750,high))
 if area.intersection(wet).area>.001:raise ValueError('Wet district')
 zones.append({'id':name,'geometry':mapping(area),'area':area.area})
for site in data['sites']:
 assert district.covers(sh.Point(site[1:3]))
habitat=[]
for i,tile in enumerate(data['tiles']):
 x,z=tile['origin']
 area=sh.intersection(wet,sh.box(x,z,x+125,z+125))
 if area.area<.01:continue
 if area.geom_type=='GeometryCollection':
  area=sh.union_all([g for g in area.geoms if g.area>0])
 habitat.append(dict(origin=[x,z],geometry=mapping(area)))
assert abs(sum(shape(t['geometry']).area for t in habitat)-wet.area)<.05
# Editor groups use rectangular extents. Store the precise masks separately.
for g in layout['groups']:
 if g['id']=='silver-strand':
  a,b,c,d=district.bounds
  g['bounds']=dict(min=[a,-1,b],max=[c,8,d])
assert len(objects)<=3584
with out.open('x') as f:json.dump(dict(frame=data['frame'],districts=zones,water=habitat,activation='inactive'),f,separators=(',',':'))
with final.open('x') as f:json.dump(layout,f,separators=(',',':'))
print('water sectors',len(habitat),'land areas',[round(z['area']) for z in zones])
