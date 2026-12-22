"""Author a dry-land Baja course and two local access streets for the private Silver Strand candidate.
Concept geometry only; not admitted by the current server. 1 m positions use the exact candidate frame.
"""
import argparse,copy,hashlib,json,math
from pathlib import Path
import numpy as np
from scipy.interpolate import splprep,splev
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString,Point,box
from shapely.ops import unary_union
BASE="36b438535a4019c8f0237929032b09aa98112376dda1ae6f32fabd470d1a1ca8"
E,N=487191.,3609300.
T=np.array([-.24,1.])/math.hypot(.24,1.);R=np.array([1.,.24])/math.hypot(.24,1.)
def smooth(x):
 x=np.clip(x,0.,1.);return x*x*(3-2*x)
def taper(s,start,rise,flat,end,h):
 return h*smooth((s-start)/rise)*(1-smooth((s-start-rise-flat)/(end-start-rise-flat)))
def line(points,periodic=False,spacing=.5,smoothing=0):
 points=np.array(points,float)
 tk,_=splprep(points.T,s=smoothing,per=periodic,k=min(3,len(points)-1))
 raw=np.array(splev(np.linspace(0,1,4001),tk)).T
 dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(raw,axis=0),axis=1))]
 ss=np.linspace(0,dist[-1],int(math.ceil(dist[-1]/spacing))+1)
 xy=np.column_stack([np.interp(ss,dist,raw[:,i]) for i in (0,1)])
 deriv=np.gradient(xy,axis=0);deriv/=np.linalg.norm(deriv,axis=1)[:,None]
 left=np.column_stack([-deriv[:,1],deriv[:,0]])
 return ss,xy,left
def main(src,out):
 raw=Path(src).read_bytes();assert hashlib.sha256(raw).hexdigest()==BASE
 p=json.loads(raw);els={(e+i,n-j):h[j*11+i] for e,n,h in p['cells'] for j in range(11) for i in range(11)}
 keys=sorted(els);v=np.array(keys,float)+[.25-E,-.25-N];old=np.array([els[k] for k in keys])
 footprint=unary_union([box(e+.25-E,n-10.25-N,e+10.25-E,n-.25-N) for e,n,h in p['cells']])
 def native(x,y,vals=els):
  e=x+E-.25;n=y+N+.25;i=math.floor(e);j=math.ceil(n);a=e-i;b=j-n
  q=[(i,j),(i+1,j),(i,j-1),(i+1,j-1)]
  if not all(k in vals for k in q):
   raise ValueError(f'Unadmitted sample {x:.2f},{y:.2f}')
  va,vb,vc,vd=[vals[k] for k in q]
  x=va+(vb-va)*a+(vc-va)*b if a+b<=1 else vd+(vc-vd)*(1-a)+(vb-vd)*(1-b)
  return x
 def samples(xy,vals=els):return np.array([native(x,y,vals) for x,y in xy])
 # A continuous racing path on native dry land. Main jump, second jump, whoops.
 ss,xy,left=line([[86,-28],[108,-30],[132,-27],[151,-18],[158,2],[153,28],[141,47],[116,58],[91,54],[75,43],[68,29],[73,14],[83,1],[77,-12],[86,-28]],True,smoothing=25)
 race=LineString(xy)
 assert footprint.covers(race.buffer(10.5))
 base=gaussian_filter1d(samples(xy),8,mode='wrap')
 jump=taper(ss,16,8,4,40,1.85)+taper(ss,108,7,3,130,1.20)
 for start in [171,176.5,182,187.5]:jump+=taper(ss,start,2.1,.4,start+5.0,.43)
 base[-1]=base[0];center=base+jump;center[-1]=center[0]
 tangent=np.column_stack([left[:,1],-left[:,0]])
 curv=np.gradient(np.unwrap(np.arctan2(tangent[:,1],tangent[:,0])),ss)
 bank=np.clip(curv*3.3,-.18,.18)*(1-np.minimum(1,jump/.35))
 distances,ix=cKDTree(xy).query(v)
 lateral=np.sum((v-xy[ix])*left[ix],axis=1)
 desired=center[ix]-bank[ix]*lateral
 weight=smooth((10.5-distances)/5)
 h=old*(1-weight)+desired*weight
 # Only closest side streets: a short local frontage into a park turnout and gated race paddock.
 # Follow the existing access bearing at the beginning, then curve along the dry inland edge.
 # Use actual existing access endpoint to join the road, not an extrapolated GPS coordinate.
 endpoint=(-20.*T+63.*R)
 start=(-20.*T+60.*R)
 street_specs=[
  ('park-frontage', [start,endpoint,[69.,-3.9],[68.5,3.5],[63.,9.],[57.,16.5]],5.8),
  ('paddock-access', [[69.,-3.9],[67.5,-9.],[66.5,-16.],[70.,-22.]],5.8),
 ]
 street_profiles=[]; street_paths=[]
 for name,points,width in street_specs:
  s,q,l=line(points,False,spacing=.35,smoothing=.25)
  assert footprint.covers(LineString(q).buffer(4.2)),name
  # Street footprint may overlap only the preexisting connector at entry.
  # Smooth profiles from existing terrain, maintain end heights and a low speed grade.
  original=samples(q);smooth_base=gaussian_filter1d(original,5,mode='nearest')
  # Flatten uneven existing ground using a smooth elevation blend between endpoint heights.
  # At the branch, use the first street's grade at nearest shared point.
  z0,z1=float(original[0]),float(np.median(original[-5:]))
  if street_profiles:
   prev=street_profiles[0];g=np.argmin(np.linalg.norm(np.array(prev['xy'])-q[0],axis=1));z0=prev['design_y'][g]
  z=z0+(z1-z0)*smooth(s/s[-1])
  d,idx=cKDTree(q).query(v)
  wt=smooth((5.5-d)/2.4)
  # Protect the existing access until the explicit road socket. (Begin overlap flat.)
  if name=='park-frontage':
   along=(v@R);wt*=smooth((along-59.5)/3.5)
  h=h*(1-wt)+z[idx]*wt
  street_profiles.append({'id':name,'s':s.tolist(),'xy':q.tolist(),'design_y':z.tolist(),'width_m':width})
  street_paths.append((s,q,l,z,width))
 # Keep the road/bike core and water footprint unchanged. Creative grading is native terrain, not a floating strip.
 unchanged_before=old.copy()
 # preserve prior access travelled ribbon from its beginning through 59.5 m across.
 original_core=((v@T>=-112)&(v@T<=67)&(abs(v@R)<=17.0))
 h[original_core]=old[original_core]
 h=np.array(h,dtype=np.float32); outv={k:float(x) for k,x in zip(keys,h)}
 # Verify sampled race track plus both local streets are supported by shared 1m native mesh.
 samples_by_route=[]
 for lane,offset in [('outer',-3.),('middle',0.),('inner',3.)]:
  q=xy+left*offset;real=samples(q,outv)
  samples_by_route.append({'route':'baja-'+lane,'length_m':float(ss[-1]),'sample_count':len(q),'max_abs_grade_pct':float(np.max(np.abs(np.diff(real)/np.diff(ss)))*100)})
 for st,(s,q,l,z,width) in zip(street_profiles,street_paths):
  st['native_y']=samples(q,outv).tolist()
  off=[]
  for u in [-width*.40,0,width*.40]:
   real=samples(q+l*u,outv);off.append(float(np.max(np.abs(np.diff(real)/np.diff(s)))*100))
  st['max_abs_grade_pct']=max(off)
  samples_by_route.append({'route':st['id'],'length_m':float(s[-1]),'sample_count':len(q),'max_abs_grade_pct':max(off)})
 # Native patches are exact changed shared vertices. Existing candidate cells will not be replaced in staging.
 patch=[[int(e),int(n),z] for (e,n),z in outv.items() if z!=els[(e,n)]]
 # Whole race ribbon and broad runout in existing dry land, no water footprint / map ID change.
 output={'schema':'avensky-private-alpha-local-draft-v1','map_id':'binational_practice','baseline_sha256':BASE,'frame':p['terrain_frame'],'local_preview_origin_e_n':[E,N],
  'state':'AUTHORED_DESIGN_NATIVE_VERTEX_DRAFT_NOT_INSTALLED',
  'alpha_loop':['I-5/Palm Avenue','Palm Avenue west','Silver Strand/SR-75','Coronado local connections','Coronado Bridge','Barrio Logan/I-5','I-5 south to Palm Avenue'],
  'race':{'id':'strand-baja-01','width_m':7.,'length_m':float(ss[-1]),'centerline_east_north_relative_m':xy.tolist(),'station_m':ss.tolist(),'design_elevation_m':center.tolist(),'bank_tangent':bank.tolist(),'jumps_m':[1.85,1.20,.43],
          'minimum_centerline_dry_land_edge_m':min(footprint.boundary.distance(Point(*pt)) for pt in xy)},
  'streets':street_profiles,'changed_shared_native_vertices_e_n_y':patch,'validation':samples_by_route,'constraints':{'public_strand_at_grade':True,'elevated_connections_only':['Palm Avenue/I-5','Coronado Bridge/I-5'],'no_registered_water_edit':True,'existing_map_id_preserved':True,'bike_trail_first':True,'no_expanded_city_grid':True}}
 Path(out).write_text(json.dumps(output,separators=(',',':')))
 print('changed vertices',len(patch),'course length',ss[-1],'min edge',output['race']['minimum_centerline_dry_land_edge_m'])
 for r in samples_by_route:print(r)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('source');a.add_argument('output');args=a.parse_args();main(args.source,args.output)
