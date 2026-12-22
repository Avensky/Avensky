#!/usr/bin/env python3
"""Compose private furnished review GLBs. Runtime leaf and furniture remain separate."""
import copy, json, sys
from pathlib import Path
from prepare_ge02_composite import decode, encode, checked, require, sha, DOOR

INTERIOR='6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48'
ASSEMBLY='4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a'
SIGNED={'GE02-Static.v1.glb':'a3ee28d8f350a37638ca6be6696f7adeb78b021250fcfb78f29e2d2f3ed43efc','GE02-Closed-Review.glb':'f77492284b06b24a15830614c423c38f00d3583ed943a7275fe6d46fe45c6478','GE02-Open-Review.glb':'5d9656d2cafae3cca66e849270ba1be31138e618c250e6565659d4e8a05b2260','GE02-Hinged-Leaf.v1.glb':'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f'}
KEYS=('bufferViews','accessors','materials','meshes','nodes')

def compose(shell,interior):
    base,b=decode(shell); d,i=decode(interior); old=copy.deepcopy(base)
    require(base['extras']['doorId']==DOOR and base['scene']==0 and d['scene']==0,'incorrect scene')
    require(set(d)=={'asset','scene','scenes','nodes','meshes','materials','buffers','bufferViews','accessors'},'unexpected interior schema')
    require(len(d['nodes'])==91 and len(d['scenes'])==1 and d['scenes'][0]['nodes']==list(range(91)),'unexpected interior roots')
    names={n.get('name') for n in base['nodes']}; added=[n['name'] for n in d['nodes']]
    require(len(set(added))==91 and not names.intersection(added),'duplicate placement identity')
    offsets={k:len(base[k]) for k in KEYS}
    for v in d['bufferViews']:
        require(v['buffer']==0 and v.get('byteOffset',0)+v['byteLength']<=len(i),'invalid view')
        v['byteOffset']=v.get('byteOffset',0)+len(b)
    for a in d['accessors']: a['bufferView']+=offsets['bufferViews']
    for mesh in d['meshes']:
        for p in mesh['primitives']:
            require(set(p)=={'attributes','indices','material'} and set(p['attributes'])=={'POSITION','NORMAL'},'unexpected primitive')
            p['attributes']={k:v+offsets['accessors'] for k,v in p['attributes'].items()}; p['indices']+=offsets['accessors']; p['material']+=offsets['materials']
    for n in d['nodes']:
        require(set(n)=={'name','mesh','translation','scale'},'unexpected node transform'); n['mesh']+=offsets['meshes']
    for k in KEYS: base[k].extend(d[k])
    base['scenes'][0]['nodes'].extend(n+offsets['nodes'] for n in d['scenes'][0]['nodes'])
    base['buffers'][0]['byteLength']=len(b)+len(i)
    raw=encode(base,b+i); restored,data=decode(raw)
    require(data==b+i,'source buffer modified')
    for k in KEYS: restored[k]=restored[k][:offsets[k]]
    restored['scenes'][0]['nodes']=restored['scenes'][0]['nodes'][:-91]; restored['buffers']=old['buffers']
    require(restored==old,'source scene, texture or hinge modified'); return raw

def run(signed,furnished,dest):
    require(not dest.exists(),'refuse overwrite'); receipt=json.loads(checked(furnished/'receipt.json',ASSEMBLY)); require(receipt['signedStorefrontVerifiedThisRun'] is True and receipt['activation'] is False and receipt['nativeAccepted'] is False,'unverified assembly')
    interior=checked(furnished/'GE02-Original-Furnishings.glb',INTERIOR); outputs={}
    for name,digest in SIGNED.items():
        raw=checked(signed/name,digest)
        if 'Hinged-Leaf' in name: continue
        out=compose(raw,interior); require(out==compose(raw,interior),'nondeterministic'); outputs[name.replace('GE02-','GE02-Furnished-')]=out
    dest.mkdir()
    for name,raw in outputs.items(): (dest/name).write_bytes(raw)
    result={'candidateId':'shopping-mall-ge02-furnished-review-v1','doorId':DOOR,'assemblyReceiptSha256':ASSEMBLY,'sourceInteriorSha256':INTERIOR,'signedInputs':SIGNED,'outputs':{name:{'sha256':sha(raw),'bytes':len(raw)} for name,raw in outputs.items()},'movingLeafUnchanged':True,'addedRenderNodesPerScene':91,'addedRenderTrianglesPerScene':1092,'activation':False,'nativeAccepted':False,'evidence':'offline composed GLBs; no renderer, gameplay, registration or collision change. Keep original separate interior asset for runtime sharing.'}
    (dest/'receipt.json').write_text(json.dumps(result,indent=2)+'\n'); return result
if __name__=='__main__': print(json.dumps(run(*map(Path,sys.argv[1:])),indent=2))
