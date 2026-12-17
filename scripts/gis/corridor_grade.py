"""Horizontal spline, bounded vertical curves and common section edges in game meters."""
import numpy as np
import shapely as sh
from scipy.interpolate import CubicSpline

def fall(distance,drop,run,ease,limit):
 if not (0<ease<=run/2 and 0<=drop<=limit*(run-ease)):
  raise ValueError('Grade cannot fit the available run')
 t=np.clip(distance,0,run)
 return drop/(run-ease)*np.where(t<ease,t*t/(2*ease),np.where(t>run-ease,run-ease-(run-t)**2/(2*ease),t-ease/2))

def profile(controls,start,end,low,runs,ease,limit,width,step=2,*,linear=False):
 p=np.asarray(controls,float)
 length=lambda p:np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
 u=length(p)
 if linear:dense=p
 else:
  spline=CubicSpline(u,p,axis=0,bc_type='natural')
  dense=spline(np.linspace(0,u[-1],int(u[-1]*4)+1))
 station=length(dense)
 if station[-1]<sum(runs):raise ValueError('Ramps overlap')
 s=np.linspace(0,station[-1],int(np.ceil(station[-1]/step))+1)
 q=np.array([np.interp(s,station,a) for a in dense.T]).T
 s=length(q)
 y=start-fall(s,start-low,runs[0],ease,limit)+end-low-fall(s[-1]-s,end-low,runs[1],ease,limit)
 tangent=np.gradient(q,axis=0)
 normal=tangent[:,::-1]*[1,-1]/np.linalg.norm(tangent,axis=1)[:,None]
 edge=q[:,None,:]+width/2*normal[:,None,:]*np.array([[[-1],[1]]])
 if not strip(edge).is_valid:raise ValueError('Folded road')
 return s,q,y,edge

def strip(edge):
 return sh.Polygon(np.vstack([edge[:,0],edge[::-1,1]]))

def race_line(start,end,bearing=60,north=145):
 # Round only the two tangent intersections. Cubic splines introduce
 # unwanted steering corrections even on long nominally straight runs.
 angle=np.deg2rad(bearing)
 a=np.asarray(start);b=np.asarray(end)
 p=a+255*np.array([np.sin(angle),-np.cos(angle)])
 q=b+[0,north]
 def rounded(x,y,z,trim):
  before=(y-x)/np.linalg.norm(y-x)
  after=(z-y)/np.linalg.norm(z-y)
  # Ramp curvature over the first and last fifth of each transition.
  t=np.linspace(0,1,int(trim*10)+1)[:,None]
  k=.2
  f=(np.maximum(t,0)**3-np.maximum(t-k,0)**3-np.maximum(t-1+k,0)**3)/(6*k*(1-k))
  return y+trim*((2*t-1)*before+2*f*(after-before))
 return np.vstack([a,rounded(a,p,q,137),rounded(p,q,b,north-4),b])
