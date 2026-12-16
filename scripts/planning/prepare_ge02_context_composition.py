#!/usr/bin/env python3
"""Offline, private GE02 context composition. No registration or runtime admission."""
import argparse, hashlib, json, os, shutil, struct, zipfile
from pathlib import Path

PREPARED = 'b6448da8477fe2250ab800fcbc0f6b3a9587a783cb4db14a94909d725093dd67'
CANDIDATE = '3ba8da395f9c132b6ff553ace5f3cd42ebb8affbd76db990e91c10b4a3edf5ae'
PREFIX = 'models/world/shopping-mall/'
OLD = 'unit-ge02'
BOUNDS = ((-5, -.6, 34), (20, 10.2, 64))
SELECT = {'shell','circulation','common-center','common-north','roof','unit-ge01',OLD,'unit-ge03','unit-ue00','unit-ue02'}
ALTERNATIVE = {'GE02-Static.v1.glb':'21fb09b8a59501f1868e27cd01a0679290370fb7a348eec90b1b0b3411ef6b22',
 'GE02-Hinged-Leaf.v1.glb':'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f',
 'GE02-Original-Furnishings.glb':'6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48'}

def sha(b): return hashlib.sha256(b).hexdigest()
def need(ok, why):
    if not ok: raise ValueError(why)
def glb(b):
    magic, v, total, n, kind = struct.unpack_from('<4sIIII', b)
    need((magic,v,total,kind)==(b'glTF',2,len(b),0x4e4f534a),'GLB header')
    return json.loads(b[20:20+n])
def ids(d):
    return {n['extras']['sourceNode'] for n in d['nodes'] if 'sourceNode' in n.get('extras',{}) and 'mesh' in n}
def intersects(b):
    return all(b['min'][i]<=BOUNDS[1][i] and b['max'][i]>=BOUNDS[0][i] for i in range(3))

def prepare(prepared, candidate, output, glazed=None, furnishings=None):
    output=output.resolve(); inputs=[prepared.resolve(),candidate.resolve()]
    if glazed is not None: inputs.append(glazed.resolve())
    if furnishings is not None: inputs.append(furnishings.resolve())
    need(not any((p/'.git').exists() for p in (output,*output.parents)), 'private output must be outside a Git worktree')
    need(not output.exists() and output.parent.is_dir() and all(output not in p.parents for p in inputs),'fresh private output required')
    need(sha(prepared.read_bytes())==PREPARED and sha(candidate.read_bytes())==CANDIDATE,'archive digest mismatch')
    need((glazed is None)==(furnishings is None),'glazed and furnishings must be supplied together')
    files={}; scene=[]
    def add(path, raw):
        need(path not in files or files[path]==raw,'resource path conflict')
        files[path]=raw
    with zipfile.ZipFile(prepared) as z, zipfile.ZipFile(candidate) as c:
        catalog=json.loads(z.read('shopping-mall-catalog.json'))
        chunks=next(a['chunks'] for a in catalog['assets'] if a['id']=='shopping-mall-galleria')
        registered={r['url']:r for r in json.loads(z.read('shopping-mall-files.json'))}
        def get(url):
            need(url.startswith('/'+PREFIX) and url in registered and '/' not in url[len(PREFIX)+1:],'unregistered resource')
            raw=z.read(url[1:]); row=registered[url]
            need(len(raw)==row['size'] and sha(raw)==row['sha256'],'registered resource digest mismatch')
            return raw
        owners={}
        for row in chunks:
            raw=get(row['url']); need(sha(raw)==row['sha256'],'chunk catalog mismatch')
            for i in ids(glb(raw)):
                need(i not in owners,'duplicate mesh source node'); owners[i]=row['id']
        need({i for i,v in owners.items() if v==OLD}=={248,249,250},'GE02 source ownership changed')
        selected=[r for r in chunks if intersects(r['bounds'])]
        need({r['id'] for r in selected}==SELECT,'context selection changed')
        old=next(r for r in selected if r['id']==OLD)
        need(get(old['url'])==c.read('source/prepared/'+old['url'][1:]),'candidate parent chunk differs')
        for row in selected:
            if row['id']==OLD: continue
            raw=get(row['url']); add(row['url'][1:],raw)
            for im in glb(raw).get('images',[]):
                if 'uri' in im: add(im['uri'][1:],get(im['uri']))
            scene.append({'id':row['id'],'path':row['url'][1:],'role':'context'})
        context_bytes=sum(map(len,files.values())); texture_count=sum(p.endswith('.jpg') for p in files)
        manifest=json.loads(c.read('output/GE02-Door-Manifest.json'))
        records={r['file']:r['sha256'] for r in manifest['artifacts']}
        replacement_ids=set()
        for name in ('GE02-Static.v1.glb','GE02-Hinged-Leaf.v1.glb'):
            raw=c.read('output/'+name) if glazed is None else (glazed/name).read_bytes()
            need(sha(raw)==(records[name] if glazed is None else ALTERNATIVE[name]),'candidate visual hash mismatch')
            owned=ids(glb(raw)); need(owned<={248,249,250},'candidate crosses source ownership'); replacement_ids.update(owned)
            add('candidate/'+name,raw); scene.append({'id':name,'path':'candidate/'+name,'role':'moving-leaf' if 'Leaf' in name else 'fixed-storefront'})
        need(replacement_ids=={248,249,250},'incomplete replacement ownership')
        if furnishings is not None:
            name='GE02-Original-Furnishings.glb'; raw=furnishings.read_bytes()
            need(sha(raw)==ALTERNATIVE[name],'furnishing hash mismatch'); glb(raw)
            add('candidate/'+name,raw); scene.append({'id':'GE02-furnishings','path':'candidate/'+name,'role':'furnishings'})
        for name in ('Mall-Static-Without-GE02-Leaf.bin','GE02-Hinged-Leaf-Collision.json'):
            raw=c.read('output/'+name); need(sha(raw)==records[name],'candidate collision hash mismatch'); add('collision/'+name,raw)
        need(old['url'][1:] not in files and sum(x['role']=='moving-leaf' for x in scene)==1,'double storefront or leaf')
    receipt={'evidenceClass':'offline private composition, no native or staging acceptance','active':False,'nativeAccepted':False,'preparedArchiveSha256':PREPARED,'candidateArchiveSha256':CANDIDATE,'variant':'archived-hoarding-control' if glazed is None else 'glazed-furnished-review','removedChunk':OLD,'removedChunkSha256':old['sha256'],'sourceMeshNodesAudited':len(owners),'contextChunks':len(selected)-1,'contextTextures':texture_count,'contextVisualBytes':context_bytes,'scene':scene,'files':{k:{'sha256':sha(v),'bytes':len(v)} for k,v in sorted(files.items())},'nativeMetrics':None}
    mask=os.umask(0o077)
    try:
        output.mkdir(mode=0o700)
        try:
            for name,raw in files.items():
                p=output/name; p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes(raw)
            (output/'composition.json').write_text(json.dumps(receipt,indent=2)+'\n')
        except BaseException:
            shutil.rmtree(output); raise
    finally: os.umask(mask)
    return receipt

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('prepared',type=Path);p.add_argument('candidate',type=Path);p.add_argument('output',type=Path);p.add_argument('--glazed',type=Path);p.add_argument('--furnishings',type=Path);a=p.parse_args();r=prepare(a.prepared,a.candidate,a.output,a.glazed,a.furnishings);print(json.dumps({k:v for k,v in r.items() if k not in ('files','scene')},indent=2))
