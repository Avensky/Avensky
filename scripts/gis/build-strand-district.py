"""Compile a private, independently streamed Silver Strand district from #695 and NOAA CRM."""
from corridor_grade import profile,strip,fall
import re,hashlib,json,math,runpy,sys
from pathlib import Path
import numpy as np
import shapely as sh
from scipy.io import netcdf_file
from scipy.ndimage import gaussian_filter1d,map_coordinates,minimum_filter1d
from scipy.spatial import cKDTree

ROOT=Path(__file__).resolve().parents[2]
GRID='d63af3b2f0d6f57beddd36509040fcdf889159f184e793ff6ffcbba4349d5b5a'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()

def terrain(coast):
 areas=[]
 for tile in coast['tiles']:
  if tile['uniformSurface']=='land':areas.append(sh.box(*tile['bounds']))
  for b in tile['bands']:
   i,j=b['z0'],b['z1']
   for l,r,m,n,c in b['spans']:
    if c=='land':areas.append(sh.Polygon([(l,i),(r,i),(n,j),(m,j)]))
 return sh.union_all(sh.set_precision(sh.buffer(areas,0),1e-6))

def relief(path):
 if sha(path)!=GRID:raise ValueError('Unexpected NOAA grid or datum')
 with netcdf_file(str(path),'r',mmap=True) as f:
  grid=f.variables['z'][2000:2700,2750:3350].astype(float)
  lon,lat=[f.variables[k][:].copy() for k in ('lon','lat')]
  lon,lat=lon[2750:3350],lat[2000:2700]
 def sample(x,z):
  u=-117.163+x/(111320*math.cos(math.radians(32.716))*.125)
  v=32.716-z/(110574*.125)
  a=map_coordinates(grid,[(v-lat[0])/(lat[1]-lat[0]),(u-lon[0])/(lon[1]-lon[0])],order=1,cval=np.nan)
  if not np.isfinite(a).all() or np.abs(a).max()>2000:raise ValueError('Invalid CRM depth')
  return a*.125
 return sample

def trace(source,frame,land,sample):
 g=runpy.run_path(str(Path(__file__).with_name('review-silver-strand.py')))
 r=g['connected_route'](g['line_features'](source,frame,{'SILVER STRAND','SR-75'}))
 p=np.array(r['points'])
 if np.any(np.diff(p[:,1])<=0):raise ValueError('Non-monotone route')
 s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
 u=np.linspace(0,s[-1],math.ceil(s[-1]/.5)+1)
 ref=np.stack([np.interp(u,s,q) for q in p.T],axis=1)
 # A short smoothing kernel attenuates digitization noise while retaining the bends.
 path=gaussian_filter1d(ref,7,axis=0,mode='nearest')
 path+=np.outer(np.exp(-u/5),ref[0]-path[0])+np.outer(np.exp((u-u[-1])/5),ref[-1]-path[-1])
 h=gaussian_filter1d(np.maximum(sample(*path.T),.16),28,mode='nearest')+.045
 for arr in (h,h[::-1]):
  for i in range(1,len(arr)):arr[i]=max(arr[i],arr[i-1]-.018)
 select=np.unique(np.r_[np.arange(0,len(path),6),len(path)-1])
 line=path[select]
 tangent=np.gradient(line,axis=0)
 normals=tangent[:,::-1]*[1,-1]/np.linalg.norm(tangent,axis=1)[:,None]
 sh.prepare(land)
 def widths(side):
  q=line[:,None,:]+side*normals[:,None,:]*np.arange(0,100,.25)[None,:,None]
  a=sh.contains_xy(land,*q.transpose(2,0,1))
  return np.sum(np.cumprod(a,axis=1),axis=1)*.25-.25
 low=10.25-widths(-1)
 high=widths(1)-15
 if np.any(low>high):raise ValueError('Corridor too narrow')
 off=gaussian_filter1d(minimum_filter1d(np.clip(np.zeros(len(line)),low,high),25),12)
 for _ in range(200):
  off=np.clip(gaussian_filter1d(off,1.3,mode='nearest'),low,high)
 line=line+off[:,None]*normals
 tangent=np.gradient(line,axis=0)
 normals=tangent[:,::-1]*[1,-1]/np.linalg.norm(tangent,axis=1)[:,None]
 def strip(a,b):
  poly=sh.Polygon(np.vstack((line+a*normals,(line+b*normals)[::-1])))
  if not poly.is_valid or not land.contains(poly):raise ValueError('Pavement outside shore')
  return poly
 road,bike=strip(-9.5,9.5),strip(11.1,14.1)
 if road.distance(bike)<1.5:raise ValueError('Insufficient separation')
 dev=sh.hausdorff_distance(sh.LineString(p),sh.LineString(line))
 if dev>12:raise ValueError('Excessive realignment')
 lamps=[[*list(line[i]+10.3*normals[i]),1,i] for i in range(29,len(line)-15,55)]
 return line,normals,h[select],road,bike,lamps,dict(widthM=19,lengthM=sh.length(sh.LineString(line)),maxDeviationM=dev,
   bikeMarginM=bike.distance(land.boundary),bikeLengthM=sh.length(sh.LineString(line+12.6*normals)),
   shoreMarginM=road.distance(land.boundary),maxGrade=float(np.max(np.abs(np.diff(h[select])/np.linalg.norm(np.diff(line,axis=0),axis=1)))))

def landscape(line,normals,land,paved,plan):
 wetlands=[]
 raw=plan.read_bytes()
 decoder=json.JSONDecoder()
 cursor=raw.index(b'[',raw.rindex(b'"wetlands":'))+1
 # Skip the unbounded marine deepwater ring before decoding coordinates.
 records=list(re.finditer(rb'\{"sourceId":',raw[cursor:]))
 if not records:raise ValueError('Missing wetland records')
 for i,m in enumerate(records):
  start=cursor+m.start()
  if b'Deepwater' in raw[start:start+180]:continue
  end=cursor+records[i+1].start() if i+1<len(records) else len(raw)
  item,_=decoder.raw_decode(raw[start:end].decode())
  if not sh.box(*item["bounds"]).intersects(sh.box(-500,0,750,1875)):continue
  if "Wetland" not in item["class"] and "Marsh" not in item["class"]:continue
  rings=item['rings']
  wetlands.append(sh.make_valid(sh.Polygon(rings[0],rings[1:])))
 marsh=sh.union_all(wetlands)
 del raw,records,wetlands
 sh.prepare(marsh);sh.prepare(land);sh.prepare(paved)
 sites=[];reserved=[]
 for kind,target,side in [('park',62,-1),('park',200,1),('park',387,-1),('villa',316,1),('villa',326,1),('villa',336,1),('towns',447,1),('towns',462,1)]:
  for i,side in sorted(((j,s) for j in range(max(6,target-75),min(len(line)-6,target+76)) for s in (side,-side)),key=lambda pair:abs(pair[0]-target)+15*(pair[1]!=side)):
   n=normals[i];t=n[::-1]*[-1,1]
   q=line[i]+side*n*(28 if side>0 else 23)
   box=sh.Polygon([q+a*n+b*t for a,b in [(-12,-12),(12,-12),(12,12),(-12,12)]])
   if not land.contains(box) or box.intersects(marsh) or box.distance(paved)<.4 or any(box.intersects(o) for o in reserved):continue
   sites.append([kind,*q,math.atan2(-n[1],n[0]),side,i]);reserved.append(box);break
 rng=np.random.default_rng(75)
 i=rng.integers(3,len(line)-3,6000)
 pts=line[i]+normals[i]*rng.uniform(-85,85,(len(i),1))+normals[i,::-1]*[-1,1]*rng.uniform(-1.5,1.5,(len(i),1))
 points=sh.points(pts)
 valid=sh.contains_xy(land,*pts.T)&~sh.dwithin(paved,points,2.6)&~sh.intersects(sh.union_all(reserved),points)
 near=sh.dwithin(land.boundary,points,3)
 reeds=sh.intersects(marsh,points)
 nature=[]
 for j in np.flatnonzero(valid):
  kind='reed' if reeds[j] else 'rock' if near[j] else rng.choice(['palm','tree','bush'],p=[.06,.1,.84])
  if kind=='bush' and rng.random()<.56:continue
  nature.append([str(kind),*pts[j],rng.uniform(.65,1.25),rng.uniform(0,6.28)])
 print([(s[0],s[-1]) for s in sites],len(nature),flush=True)
 return sites,nature,marsh

def strand_shelf(land,line):
 # Expand only the Pacific side. Keep the mapped bay, marshes and SR-75 fixed.
 z=np.arange(548,1541,2.)
 x=np.interp(z,line[:,1],line[:,0])
 shore=np.array([land.intersection(sh.LineString([(-490,b),(a,b)])).bounds[0] for a,b in zip(x,z)])
 taper=np.sin(np.pi*.5*np.clip(np.minimum(z-548,1540-z)/115,0,1))**2
 delta=taper*(21+4*np.cos(z/74))
 shelf=sh.Polygon(np.vstack((np.c_[shore-delta,z],np.c_[x,z][::-1])))
 if not shelf.is_valid:raise ValueError('Invalid Pacific beach')
 return sh.union(land,shelf,grid_size=1e-6)

def bypass(line,normals,h,source):
 # Connect to the existing downtown cross street at its south edge.
 feeder=next(o for o in source if o['id']=='bin-horton-cross-2-1-0')
 part=feeder['parts'][0];a,b,c=feeder['position'];w,dy,d=feeder['size']
 if feeder['yaw']!=0:raise ValueError('Recheck feeder rotation')
 end=[a+part['position'][0]*w,c+d/2]
 span=part['size'][0]*w
 slope=part['rise']*dy/span
 midpoint=end[0]
 end[0]=midpoint
 top=b+(part['position'][1]+part['size'][1]/2)*dy
 i=508
 start=line[i]+17*normals[i]
 controls=[start,start+6*normals[i],[542,1785],[558,1780],[594,1780],[620,1776],[640,1751],[643,1700],
           [580,1480],[474,1200],[315,835],[175,510],[110,353],[85,252],[68,203],[end[0],151],[end[0],129],end]
 s,q,y,e=profile(controls,h[i],top,-12.5,(185,215),20,.085,9)
 # Drop beneath the existing glass circuit and cross-bay tube.
 y-=fall(s-480,10,255,35,.085)-fall(s-(s[-1]-440),10,180,30,.085)
 e[-1,:,1]=end[1]
 lo=int(np.searchsorted(s,100));hi=int(np.searchsorted(s,s[-1]-128))
 cuts=sh.union(strip(e[:lo+1]),strip(e[hi:]))
 ramp=sh.Polygon([line[i-2]+8*normals[i-2],line[i+2]+8*normals[i+2],*sorted(e[0],key=lambda p:-p[0])])
 access=sh.union(ramp,cuts)
 if not access.is_valid:raise ValueError('Bad junction')
 data=dict(station=s.tolist(),edges=e.tolist(),height=y.tolist(),covered=[lo,hi],index=i,feeder=feeder['id'])
 span=part['size'][0]*w
 data['landing']=[*end,span,d,slope,midpoint]
 return data,cuts,access

def compile_region(coast,roads,dem,world,out):
 if out.resolve().is_relative_to(ROOT):raise ValueError('Keep private district outside source tree')
 bands=json.loads(coast.read_bytes())
 if bands['kind']!='coastal-sector-bands' or bands['frame']['origin']!=[-117.163,32.716] or bands['frame']['horizontalScale']!=.125:raise ValueError('Incorrect geography')
 land=terrain(bands)
 sample=relief(dem)
 line,normals,h,road,bike,lamps,stats=trace(json.loads(roads.read_bytes()),bands['frame'],land,sample)
 roadLine=sh.LineString(line)
 dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]
 tree=cKDTree(line)
 # Clip cells to the actual shoreline and pavement, including holes, before triangulation.
 original=land
 land=strand_shelf(land,line)
 source=json.loads(world.read_bytes())['authored_layout']['objects']
 link,cuts,access=bypass(line,normals,h,source)
 if not land.contains(access):raise ValueError('Open ramp enters water')
 stats.update(addedAreaM2=land.area-original.area,shoreMarginM=road.distance(land.boundary))
 stats['maxPacificExtensionM']=25
 extent=(-500,0,750,1875)
 region=sh.box(*extent)
 dry=sh.intersection(land,region,grid_size=1e-6)
 wet=sh.difference(region,dry,grid_size=1e-6)
 paved=sh.union(road,bike)
 plan=coast.with_name('coastal-plan.json')
 sites,nature,marsh=landscape(line,normals,dry,sh.union(paved,access),plan)
 print("wetland overlap",access.intersection(marsh).area,flush=True)
 if access.intersection(marsh).area>.001:raise ValueError("Wetland conflict")
 fx,fz,span,depth,slope,midpoint=link['landing']
 landing=sh.box(midpoint-span/2,fz-depth,midpoint+span/2,fz)
 access=sh.union(access,landing)
 approach=access.difference(cuts).difference(paved)
 paved=sh.union(paved,access)
 sh.prepare(paved)
 bank=sh.difference(dry,paved,grid_size=1e-6)
 shore=sh.intersection(dry.boundary,wet.boundary)
 counts={'land':0,'water':0,'road':0,'bike':0,'approach':0}
 low=0;high=0;total=0;corrected=0
 tiles=[]
 for z0 in range(extent[1],extent[3],125):
  for x0 in range(extent[0],extent[2],125):
   xx,zz=np.meshgrid(x0+np.arange(10)*12.5,z0+np.arange(10)*12.5)
   cells=sh.box(xx.ravel(),zz.ravel(),xx.ravel()+12.5,zz.ravel()+12.5)
   faces=[];classes=[]
   for k,poly in enumerate((bank,wet,road,bike,approach)):
    if not sh.intersects(poly,sh.box(x0,z0,x0+125,z0+125)):continue
    pieces=sh.get_parts(sh.intersection(cells,poly,grid_size=1e-6))
    pieces=pieces[sh.area(pieces)>1e-10]
    triangles=sh.get_parts(sh.constrained_delaunay_triangles(pieces))
    if not len(triangles):continue
    coords=sh.get_coordinates(triangles).reshape(-1,4,2)[:,:3]
    faces.append(coords);classes.extend([k]*len(coords))
   faces=np.concatenate(faces)
   tri=np.array(classes)
   a,b,c=faces.transpose(1,0,2)
   cross=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0])
   if abs(np.abs(cross).sum()/2+cuts.intersection(sh.box(x0,z0,x0+125,z0+125)).area-125**2)>.001:raise ValueError('Incomplete terrain coverage')
   faces[cross>0]=faces[cross>0][:,[0,2,1]]
   pts,idx=np.unique(faces.reshape(-1,2),axis=0,return_inverse=True)
   idx=idx.reshape(-1,3)
   # Shared vertices at the waterline are pinned to MSL. Respect land-water
   # polarity where the coarser historical raster disagrees with the vector.
   # Narrow coastal slivers may have all three corners on the boundary.
   # An interior sample keeps them from becoming flat sea-level polygons.
   boundary=sh.dwithin(sh.points(pts),shore,2e-6)
   flat=boundary[idx].all(axis=1)
   if flat.any():
    old=idx[flat];mid=np.arange(len(old))+len(pts)
    pts=np.vstack((pts,pts[old].mean(axis=1)))
    idx=np.vstack([idx[~flat]]+[np.c_[old[:,i],old[:,(i+1)%3],mid] for i in range(3)])
    tri=np.r_[tri[~flat],np.tile(tri[flat],3)]
    classes=tri.tolist()
   y=sample(*pts.T)
   isWet=np.zeros(len(pts),bool);isWet[idx[tri==1]]=True
   isRoad=sh.dwithin(paved,sh.points(pts),2e-6)
   d,nearest=tree.query(pts)
   near=d<19
   coastpt=sh.dwithin(sh.points(pts),shore,2e-6)
   coastpt[len(boundary):]=False
   corrected+=int(np.count_nonzero(((y<0)!=isWet)&~coastpt))
   y=np.where(isWet,np.minimum(y,-.0125),np.maximum(y,.0125))
   q=sh.points(pts[near])
   offset=sh.distance(q,roadLine)
   grade=np.interp(sh.line_locate_point(roadLine,q),dist,h)
   blend=np.clip((offset-stats['widthM']/2)/3,0,1)
   blend[isRoad[near]]=0
   y[near]=np.where(isWet[near],y[near],grade+(y[near]-grade)*blend)
   nearShore=sh.dwithin(sh.points(pts),shore,5)
   distances=sh.distance(sh.points(pts[nearShore]),shore)
   limit=np.maximum(.00001,distances*.36)
   clip=(~isRoad[nearShore])&(d[nearShore]>4.15)
   y[nearShore]=np.where(clip,np.clip(y[nearShore],-limit,limit),y[nearShore])
   # Blend the downtown landing into the authored feeder elevation.
   endDist=np.hypot(np.maximum(np.abs(pts[:,0]-midpoint)-span/2,0),np.maximum(np.abs(pts[:,1]-fz+depth/2)-depth/2,0))
   blendEnd=np.clip(endDist/42,0,1)
   y=y*blendEnd+(link['height'][-1]+slope*(pts[:,0]-fx))*(1-blendEnd)
   # Keep the south approach level at the start of the descent.
   atStart=sh.dwithin(sh.LineString(link['edges'][0]),sh.points(pts),2e-6)
   y[atStart]=link['height'][0]
   y[coastpt]=0
   low=min(low,y.min());high=max(high,y.max());total+=len(pts)
   for k,key in enumerate(counts):counts[key]+=int((tri==k).sum())
   vertices=np.c_[pts[:,0]-x0,y,pts[:,1]-z0]
   # Remove only triangles that collapse at the actual renderer precision.
   xy=np.round(vertices[:,::2],7).astype(np.float32).astype(float)[idx]
   aa,bb,cc=xy.transpose(1,0,2)
   valid=((bb[:,0]-aa[:,0])*(cc[:,1]-aa[:,1])-(bb[:,1]-aa[:,1])*(cc[:,0]-aa[:,0]))<0
   for k,key in enumerate(counts):counts[key]-=int(((tri==k)&~valid).sum())
   idx=idx[valid];classes=tri[valid].tolist()
   tiles.append(dict(cutArea=cuts.intersection(sh.box(x0,z0,x0+125,z0+125)).area,origin=[x0,z0],positions=np.round(vertices,7).tolist(),faces=idx.tolist(),classes=classes))
 stats.update(counts=counts,tiles=len(tiles),minY=low,maxY=high,vertexSamples=total,polarityCorrections=corrected,lamps=len(lamps))
 review=[]
 bore=strip(np.asarray(link['edges']))
 sh.prepare(bore)
 link['review']=[]
 for obj in source:
  x,y,z=obj['position'];w,_,d=obj['size']
  if obj['solid'] and sh.dwithin(bore,sh.Point(x,z),math.hypot(w,d)/2):
   link['review'].append(obj['id'])
 stats['linkReview']=len(link['review'])
 for o in source:
  x,y,z=o['position'];w,_,d=o['size']
  if not region.contains(sh.Point(x,z)):continue
  if o.get('terrain') and not o['terrain'].get('traffic') and not any(tag in o['id'] for tag in ('strand','cay-','bayshore','cycle-')):continue
  if any(tag in o['id'] for tag in ('strand','cay-','bayshore','cycle-')) or sh.distance(sh.Point(x,z),roadLine)<15+math.hypot(w,d)/2 or (o['solid'] and wet.contains(sh.Point(x,z)) and not o.get('terrain')):
   group='coastal access'
   for tag,name in [('cay-','Coronado Cays'),('club-','Marina'),('bay-strand-','SR-75'),('glass-','Glass circuit'),('tube-','Public tunnel'),('river-','Sweetwater'),('i5-','Freeway'),('cycle-','Bikeway'),('bayshore','Bikeway'),('bay-pier-','Bridge supports')]:
    if tag in o['id']:group=name;break
   review.append(dict(group=group,id=o['id'],locked=o['locked'],centerOverWater=bool(wet.contains(sh.Point(x,z))),distanceM=round(sh.distance(sh.Point(x,z),roadLine),2)))
 stats['reviewObjects']=len(review)
 stats['reviewByGroup']={k:sum(v['group']==k for v in review) for k in sorted({v['group'] for v in review})}
 result=dict(version=3,link=link,sites=sites,nature=nature,activation='inactive',frame=bands['frame'],sha256=[sha(p) for p in (coast,roads,dem,world,plan)],bounds=extent,tiles=tiles,road=np.c_[line[:,0],h,line[:,1]].tolist(),lamps=lamps,review=review,metrics=stats)
 with out.open('x') as f:json.dump(result,f,separators=(',',':'),allow_nan=False)
 print(json.dumps(stats,indent=2))
if __name__=='__main__':compile_region(*map(Path,sys.argv[1:]))
