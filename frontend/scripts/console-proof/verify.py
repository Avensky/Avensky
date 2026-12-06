from pathlib import Path
import sys,json
root=Path(sys.argv[1]);mode,arm=sys.argv[2:4]
d=json.loads((root/'experiment.json').read_text());report=json.loads((root/'report.json').read_text())
assert report['auditComplete'] and not report['crashed'] and not report['errors'] and not d['errors'] and d['rendererCount']==1
h=report['deathAudit']['originalHudRespawn']; assert h['drivingNeedlesVerified'] and h['restoredNeedlesVerified'] and len(h['frames'])==8 and all(x['seat'] and x['originalNeedles'] for x in h['frames'])
if mode=='native':
 assert not d['pending'];obs=[]
 for f in d['frames']:
  faces=[s for s in f['subjects'] if s['role']=='Mesh116__Color_B05_1_0' and s['target']=='primary'];assert len(faces)==1
  face=faces[0];ops=[x for x in face['stages'] if x['label'] in ('generateMipmap','texSubImage2D')]
  assert all(x['handle']==face['handle'] for x in ops)
  obs.append({'frame':f['ordinal'],'handle':face['handle'],'version':face['mapVersion'],'transfers':[x['label'] for x in ops],'gpuMs':round(sum(x['gpuMs'] for x in ops),3)})
 print(json.dumps(obs,indent=2),flush=True);assert len(obs)==6
 assert (not obs[0]['transfers'] if arm=='product' else len(obs[0]['transfers'])==2)
else:
 assert [f['ordinal'] for f in d['frames']]==[1,4,6,8]
 for f in d['frames']:
  assert not f['glError'] and len(f['panels'])==1
  p=f['panels'][0];assert p['role']=='console' and p['source']['pixels']==491520 and p['source']['changed']==0 and p['faceAccessorTracksMap'] and p['sameSampling'] and p['sameBrightness']
  assert len(f['diffs'])==6
  print(json.dumps({'frame':f['ordinal'],'source':p['source'],'mapCount':p['actualMapCount'],'framebuffer':[[x['mode'],x['changed']] for x in f['diffs']]}),flush=True)
  assert all(x['changed']>0 if x['mode']=='omit' else x['changed']==0 for x in f['diffs'])
 synthetic=d['frames'][-1]['synthetic'];print(json.dumps(synthetic),flush=True)
 assert [x['example'] for x in synthetic]==['moved','destination','radio','car','natural']
 for x in synthetic:
  assert x['source']['changed']==x['dom']['changed']==x['render']['changed']==0 and x['sampler']
  if x['example']!='natural': assert x['changedFromOriginal']['changed']>0
