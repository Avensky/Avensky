"""Losslessly compact the bounded mall collision GLB; never use on general glTF."""
import argparse
import copy
import hashlib
import json
import struct
from pathlib import Path


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_glb(raw):
    require(len(raw) >= 28 and struct.unpack_from('<4sII', raw) == (b'glTF', 2, len(raw)), 'GLB header')
    n, kind = struct.unpack_from('<I4s', raw, 12)
    require(kind == b'JSON' and n % 4 == 0 and 20+n+8 <= len(raw), 'JSON chunk')
    d = json.loads(raw[20:20+n])
    size, kind = struct.unpack_from('<I4s', raw, 20+n)
    require(kind == b'BIN\0' and size % 4 == 0 and 28+n+size == len(raw), 'BIN chunk')
    b = raw[28+n:]
    require(d.get('asset', {}).get('version') == '2.0' and d.get('buffers') == [{'byteLength':len(b)}], 'single embedded buffer required')
    return d, b


def pack(d, b):
    j = json.dumps(d, separators=(',', ':'), ensure_ascii=True, allow_nan=False).encode()
    j += b' ' * (-len(j) % 4)
    return struct.pack('<4sII', b'glTF', 2, 28+len(j)+len(b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(b),b'BIN\0')+b


def refs(d, b):
    # Explicitly reject unsupported features rather than guess at hidden references.
    require(set(d) == {'asset','scene','scenes','nodes','meshes','bufferViews','accessors','buffers','materials'}, 'unsupported document keys')
    def no_extensions(x):
        if isinstance(x, dict):
            require('extensions' not in x and 'extensionsUsed' not in x and 'extensionsRequired' not in x, 'extension unsupported')
            for v in x.values(): no_extensions(v)
        elif isinstance(x, list):
            for v in x: no_extensions(v)
    no_extensions(d)
    require(d['scene']==0 and d['scenes']==[{'nodes':list(range(len(d['nodes'])))}], 'unexpected scene hierarchy')
    require(len(d['nodes'])==len(d['meshes']), 'owner count mismatch')
    for i, n in enumerate(d['nodes']):
        require(set(n)=={'name','mesh','extras'} and n['mesh']==i and set(n['extras'])=={'collisionRole','sourceNode'}, 'unexpected owner metadata')
    for m in d['materials']:
        require(set(m)=={'name','doubleSided','pbrMetallicRoughness'} and set(m['pbrMetallicRoughness'])=={'baseColorFactor','metallicFactor','roughnessFactor'}, 'unexpected material')
    views=d['bufferViews']; acc=d['accessors']; live=set()
    def checked(i, seq):
        require(type(i) is int and 0<=i<len(seq), 'reference out of range')
        return seq[i]
    for v in views:
        require(set(v)=={'buffer','byteOffset','byteLength','target'} and v['buffer']==0 and v['target'] in (34962,34963), 'unsupported buffer view')
        o,l=v['byteOffset'],v['byteLength']
        require(type(o) is int and type(l) is int and o>=0 and o%4==0 and l>0 and l%4==0 and o+l<=len(b), 'view bounds/alignment')
    for a in acc:
        require(set(a) in ({'bufferView','componentType','count','type'}, {'bufferView','componentType','count','type','min','max'}), 'unsupported accessor')
        v=checked(a['bufferView'],views)
        layout=(a['componentType'],a['type'],v['target'])
        require(layout in ((5126,'VEC3',34962),(5125,'SCALAR',34963)), 'unsupported accessor layout')
        require(type(a['count']) is int and a['count']>0 and a['count']*(12 if a['type']=='VEC3' else 4)==v['byteLength'], 'accessor size mismatch')
    for m in d['meshes']:
        require(set(m)=={'name','primitives'} and len(m['primitives'])==1, 'unsupported mesh')
        p=m['primitives'][0]
        require(set(p)=={'attributes','indices','material'} and set(p['attributes'])=={'POSITION'}, 'unsupported primitive')
        checked(p['material'],d['materials'])
        pos,idx=p['attributes']['POSITION'],p['indices']
        pa,ia=checked(pos,acc),checked(idx,acc)
        require(pa['type']=='VEC3' and ia['type']=='SCALAR' and ia['count']%3==0, 'invalid triangle accessors')
        v=views[ia['bufferView']]; start=v['byteOffset']
        require(max(x[0] for x in struct.iter_unpack('<I',b[start:start+v['byteLength']]))<pa['count'], 'index exceeds vertex count')
        live.update((pos,idx))
    return live


def compact(raw):
    d,b=read_glb(raw); live=refs(d,b); out=copy.deepcopy(d)
    amap={i:j for j,i in enumerate(sorted(live))}
    vset={d['accessors'][i]['bufferView'] for i in live}
    vmap={i:j for j,i in enumerate(sorted(vset))}; binary=bytearray(); views=[]
    for i in sorted(vset):
        v=copy.deepcopy(d['bufferViews'][i]); o=v['byteOffset']; l=v['byteLength']
        v['byteOffset']=len(binary); binary.extend(b[o:o+l]); views.append(v)
    out['bufferViews']=views
    out['accessors']=[copy.deepcopy(d['accessors'][i]) for i in sorted(live)]
    for a in out['accessors']: a['bufferView']=vmap[a['bufferView']]
    for m in out['meshes']:
        p=m['primitives'][0]; p['attributes']['POSITION']=amap[p['attributes']['POSITION']]; p['indices']=amap[p['indices']]
    out['buffers'][0]['byteLength']=len(binary)
    result=pack(out,binary); nd,nb=read_glb(result); refs(nd,nb)
    for key in set(d)-{'accessors','bufferViews','buffers','meshes'}:
        require(d[key]==nd[key], 'identity metadata changed')
    triangles=0
    for old,new in zip(d['meshes'],nd['meshes']):
        op,np=old['primitives'][0],new['primitives'][0]
        require(old['name']==new['name'] and op['material']==np['material'], 'mesh identity changed')
        for i,j in ((op['attributes']['POSITION'],np['attributes']['POSITION']),(op['indices'],np['indices'])):
            a,c=copy.deepcopy(d['accessors'][i]),copy.deepcopy(nd['accessors'][j]); v=d['bufferViews'][a.pop('bufferView')]; w=nd['bufferViews'][c.pop('bufferView')]
            require(a==c, 'accessor metadata changed')
            vo,wo=v['byteOffset'],w['byteOffset']; require(v['byteLength']==w['byteLength'] and v['target']==w['target'] and b[vo:vo+v['byteLength']]==nb[wo:wo+w['byteLength']], 'live bytes changed')
        triangles+=d['accessors'][op['indices']]['count']//3
    receipt={'inputSha256':sha(raw),'outputSha256':sha(result),'inputBytes':len(raw),'outputBytes':len(result),'inputBinaryBytes':len(b),'outputBinaryBytes':len(nb),'removedAccessors':len(d['accessors'])-len(nd['accessors']),'removedViews':len(d['bufferViews'])-len(nd['bufferViews']),'preservedNodes':len(d['nodes']),'preservedTriangles':triangles,'liveAccessorReferencesVerified':2*len(d['meshes']),'evidenceClass':'offline lossless collision buffer compaction','nativeAccepted':False,'deployedRevision':None,'active':False}
    return result,receipt


def main():
    p=argparse.ArgumentParser(); p.add_argument('input',type=Path); p.add_argument('output',type=Path); p.add_argument('--expected-sha256',required=True); a=p.parse_args()
    raw=a.input.read_bytes(); require(sha(raw)==a.expected_sha256,'input SHA256 mismatch')
    require(a.input.resolve()!=a.output.resolve(),'cannot overwrite input'); result,receipt=compact(raw)
    a.output.write_bytes(result); a.output.with_suffix('.receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')


if __name__=='__main__': main()
