import numpy as np,json,hashlib,math
from PIL import Image
from pathlib import Path
D=Path(__file__).resolve().parent
site=json.loads((D/'Logan-Site.json').read_text())
f=next(D.glob('*487618.tif'))
assert hashlib.sha256(f.read_bytes()).hexdigest()==site['sourceSHA256']
im=Image.open(f);a=np.asarray(im)
assert im.tag_v2[33922][3:5]==(487000,3619000) and im.tag_v2[33550][:2]==(.5,.5) and 6340 in im.tag_v2[34735] and 5703 in im.tag_v2[34735]
assert site['horizontalScale']==site['verticalScale']==site['metresPerUnit']==1 and site['gameY']==None
X,Z=site['x'],site['z']
W,L=site['width']/2,site['depth']/2
B=site['driveway']['offsetX']
def raw(x,z):
 u=(site['east']+x-487000)*2-.5;v=(3619000-site['north']+z)*2-.5
 i,j=int(u),int(v);q=a[j:j+2,i:i+2].astype(float)
 assert q.shape==(2,2) and np.isfinite(q).all() and q.min()>0
 return float(np.array([1-v+j,v-j])@q@np.array([1-u+i,u-i]))
lot=np.array([raw(x,z) for x in np.arange(-W,W,.5) for z in np.arange(-L,L,.5)])
grade=round(float(np.median(lot)),2)
end=round(float(np.median([raw(B+x,L+z) for x in range(-10,11) for z in range(17,34)])),2)
def ease(t):
 t=min(1,max(0,t));return t*t*(3-2*t)
def ground(x,z):
 d=z-L;r=abs(x-B)
 natural=raw(x,z)-grade
 pad=1-ease(max(abs(x)-W,abs(z)-L)/5)
 ramp=(end-grade)*ease(d/17)
 lane=1-ease(max(r-4,-d,d-17)/4)
 apron=1-ease(max(r-10,17-d,d-33)/4)
 return natural*(1-pad)*(1-max(lane,apron))+ramp*max(lane,apron)
def axis(points):
 return [float(v) for p,q in zip(points,points[1:]) for v in np.linspace(p,q,math.ceil((q-p)/1.45),endpoint=False)]+[points[-1]]
xs=axis([-42,B-10,-W,B-4,B+4,B+10,W,42])
zs=axis([-39,-L,L,L+17,L+33,68])
# Split into adjoining indexed grids. The home itself supplies the pad's only floor.
grids=[]
def part(x0,x1,z0,z1,surface):
 xx=[x for x in xs if x0<=x<=x1];zz=[z for z in zs if z0<=z<=z1]
 assert xx[0]==x0 and xx[-1]==x1 and zz[0]==z0 and zz[-1]==z1
 grids.append(dict(surface=surface,rows=[[[X+x,ground(x,z),Z+z] for x in xx] for z in zz]))
part(-42,42,-39,-L,'grass')
for i,j in [(-42,-W),(W,42)]:part(i,j,-L,L,'grass')
for u,v,w in [(0,17,4),(17,33,10)]:
 for i,j,s in [(-42,B-w,'grass'),(B-w,B+w,'firm'),(B+w,42,'grass')]:part(i,j,L+u,L+v,s)
part(-42,42,L+33,68,'grass')
assert all(ground(x,L)==0 for x in xs if abs(x)<=W)
info=dict(localZeroNavd88=grade,gradeEnd=end,modelXZ=[X,Z],cut=float(lot.max()-grade),fill=float(grade-lot.min()),maxSlope=1.5*(grade-end)/17,driveLength=17,apron=[20,16],triangles=sum(2*(len(g['rows'])-1)*(len(g['rows'][0])-1) for g in grids))
print(info)
(D/'fit.json').write_text(json.dumps(info,indent=2))
(D/'grids.json').write_text(json.dumps(grids))
