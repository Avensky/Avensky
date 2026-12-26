from pathlib import Path
import numpy as np, hashlib
from PIL import Image
tile=next(Path(__file__).parent.glob('*487618.tif'))
im=Image.open(tile);t=im.tag_v2
assert t[33922][3:5]==(487000,3619000) and t[33550][:2]==(.5,.5) and im.size==(2000,2000) and 6340 in t[34735] and 5703 in t[34735]
a=np.asarray(im)
def sample(e,n):
 i,j=2*(e-487000),2*(3619000-n)
 lot=a[j-43:j+43,i-42:i+42]
 drive=a[j+42:j+77,i-30:i-14]
 return lot,drive
def span(x):return float(np.ptp(x))
scores=[]
for e in range(487448,487809,4):
 for n in range(3618080,3618441,4):
  d=np.hypot(e-487628,n-3618260)
  if d>180:continue
  lot,drive=sample(e,n)
  if not all(np.isfinite(q).all() and q.min()>0 for q in (lot,drive)):continue
  scores.append((span(lot)+.6*span(drive)+.001*d,e,n,span(lot),span(drive),float(lot.min()),float(lot.max()),float(np.median(lot))))
scores.sort()
_,E,N,*rest=scores[0]
if __name__=='__main__':
 print(hashlib.sha256(tile.read_bytes()).hexdigest(),len(scores),scores[0],next(x for x in scores if x[1:3]==(487628,3618260)))
 print('xz',E-484724.6151178514,3619815.1366035114-N)
 print('drive',sample(E,N)[1].min(),sample(E,N)[1].max())
