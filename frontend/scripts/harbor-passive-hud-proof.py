import json,pathlib,sys
import numpy as np
from PIL import Image
p=pathlib.Path(sys.argv[1]);out=[]
for name in ('hud-wreck','hud-restored'):
 r=json.loads((p/(name+'.json')).read_text());base=None;shots=[]
 for i,x in enumerate(r):
  mode=x['mode'];im=np.asarray(Image.open(p/f'{name}-{i}-{mode}.png').convert('RGBA')).astype(np.int16)
  if base is None:base=im
  d=np.abs(im-base);s=x['state'];hit=[h['hit'] for h in s['hits']];firstHit=[h['hit'] for h in r[0]['state']['hits']]
  shots.append({'mode':mode,'changedPixels':int(np.count_nonzero(d.max(2))),'maxChannelDifference':int(d.max()),'totalPixels':im.shape[0]*im.shape[1],'hitCount':len(hit),'hitDifference':sum(a!=b for a,b in zip(hit,firstHit)),'ownedByInstruments':sum(h['owns'] for h in s['hits']),'accessible':any(not n['ignored'] for n in x['ax']),'ax':x['ax'],'layoutChildren':s['layoutChildren'],'descendants':s['children'],'focusable':s['focusable'],'inert':s['inert'],'aria':s['aria'],'display':s['display'],'opacity':s['opacity'],'canDrive':s['control']})
 assert all(x['changedPixels']==x['hitDifference']==0 for x in shots), shots
 assert all(x['accessible']==('restored' in name) and x['canDrive']==('restored' in name) and x['focusable']==0 for x in shots),shots
 if name=='hud-wreck':assert all(x['ownedByInstruments']==0 for x in shots) and shots[0]['layoutChildren']>300 and shots[1]['layoutChildren']==0,shots
 print(name,[(s['mode'],s['changedPixels'],s['hitDifference'],s['layoutChildren'],s['accessible']) for s in shots])
 out.append({'view':name,'shots':shots})
d=json.loads((p/'report.json').read_text())['deathAudit'];out.append({'deviations':d.get('deviations'),'gestures':d.get('gestures'),'first':d.get('originalHudRespawn',{}).get('seatMirrorAndNeedleDom')})
(p/'layout-visual-verified.json').write_text(json.dumps(out,indent=2))
