#!/usr/bin/env python3
"""Offline only: hash-bound glazed GE02 visual resources, no activation."""
import copy
import hashlib
import io
import json
import struct
import sys
from pathlib import Path
from PIL import Image

EXPECTED = {'GE02-Static.v1.glb': '21fb09b8a59501f1868e27cd01a0679290370fb7a348eec90b1b0b3411ef6b22',
            'GE02-Hinged-Leaf.v1.glb': 'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f'}
ALLOWED = {'KHR_mesh_quantization', 'KHR_materials_emissive_strength', 'KHR_materials_specular', 'KHR_materials_transmission'}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unpack(raw):
    magic, version, total, n, tag = struct.unpack_from('<4sIIII', raw)
    require((magic, version, total, tag) == (b'glTF', 2, len(raw), 0x4e4f534a) and n % 4 == 0 and 28+n <= len(raw), 'GLB header')
    d = json.loads(raw[20:20+n]); size, tag = struct.unpack_from('<II', raw, 20+n)
    require(tag == 0x004e4942 and size == len(raw)-28-n and len(d['buffers']) == 1 and 'uri' not in d['buffers'][0], 'GLB buffer')
    length = d['buffers'][0]['byteLength']; require(0 <= size-length <= 3, 'buffer size')
    return d, raw[28+n:28+n+length]


def pack(d, b):
    s = json.dumps(d, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode(); s += b' '*(-len(s)%4)
    b += b'\0'*(-len(b)%4)
    return struct.pack('<4sIIII', b'glTF', 2, 28+len(s)+len(b), len(s), 0x4e4f534a)+s+struct.pack('<II', len(b), 0x004e4942)+b


def remap(d, mapping):
    if isinstance(d, dict):
        for k,v in d.items():
            if k == 'bufferView':
                require(type(v) is int and v in mapping, 'invalid retained bufferView reference'); d[k] = mapping[v]
            else:
                remap(v, mapping)
    elif isinstance(d, list):
        for v in d:
            remap(v, mapping)


def externalize(raw):
    original, b = unpack(raw); d = copy.deepcopy(original)
    require(set(d.get('extensionsUsed', [])) <= ALLOWED and set(d.get('extensionsRequired', [])) <= ALLOWED, 'unreviewed extension')
    views = d['bufferViews']; spans = []
    for v in views:
        a,n = v.get('byteOffset', 0),v['byteLength']
        require(v['buffer']==0 and type(a) is int and type(n) is int and 0<=a<a+n<=len(b) and 'extensions' not in v, 'invalid view')
        spans.append((a,a+n))
    ordered=sorted(spans);require(all(a[1]<=c[0] for a,c in zip(ordered,ordered[1:])), 'overlapping views')
    removed=set(); resources={}; images=[]
    for im in d['images']:
        i=im['bufferView']; mime=im['mimeType']; require(type(i) is int and 0<=i<len(views) and 'uri' not in im and mime in ('image/jpeg','image/png'), 'unsupported image')
        a,z=spans[i]; data=b[a:z]; fmt,ext=('JPEG','jpg') if mime=='image/jpeg' else ('PNG','png')
        with Image.open(io.BytesIO(data)) as pic:
            require(pic.format==fmt,'image format mismatch');pic.load(); dimensions=list(pic.size);pixelHash=sha(pic.convert('RGBA').tobytes())
        name='texture-'+sha(data)+'.'+ext; resources[name]=data; removed.add(i)
        images.append({'name':name,'dimensions':dimensions,'rgbaSha256':pixelHash})
        del im['bufferView'];del im['mimeType'];im['uri']='textures/'+name
    mapping={}; newviews=[]; payload=bytearray()
    for i,v in enumerate(views):
        if i in removed:continue
        mapping[i]=len(newviews);payload.extend(b'\0'*(-len(payload)%4));v['byteOffset']=len(payload);a,z=spans[i];payload.extend(b[a:z]);newviews.append(v)
    d['bufferViews']=newviews;remap(d,mapping);d['buffers'][0]['byteLength']=len(payload)
    out=pack(d,bytes(payload)); restored,rb=unpack(out)
    for i,j in mapping.items():
        a,z=spans[i];v=restored['bufferViews'][j];start=v['byteOffset'];require(rb[start:start+v['byteLength']]==b[a:z],'retained view changed')
    remap(restored,{j:i for i,j in mapping.items()})
    for orig,new in zip(original['images'],restored['images']):
        a,z=spans[orig['bufferView']];expected=copy.deepcopy(orig);del expected['bufferView'];del expected['mimeType'];expected['uri']=new['uri'];require(new==expected and resources[new['uri'].removeprefix('textures/')]==b[a:z],'image changed')
    for k in ('images','bufferViews','buffers'):restored[k]=original[k]
    require(restored==original,'material/texture/geometry metadata changed')
    return out,resources,{'inputSha256':sha(raw),'outputSha256':sha(out),'inputBytes':len(raw),'outputBytes':len(out),'retainedViews':len(mapping),'images':images,'materials':len(original['materials']),'textureDescriptors':len(original['textures'])}


def run(source,dest):
    source,dest=source.resolve(),dest.resolve()
    require(not dest.exists() and source!=dest and source not in dest.parents and dest not in source.parents and not any((p/'.git').exists() for p in [dest,*dest.parents]),'fresh private output required')
    assets={};resources={};records={};owners={}
    for name,expected in EXPECTED.items():
        raw=(source/name).read_bytes();require(sha(raw)==expected,'input digest mismatch')
        out,images,record=externalize(raw);assets[name]=out;records[name]=record
        for key,data in images.items():
            resources[key]=data;owners.setdefault(key,[]).append(name)
    receipt={'evidenceClass':'offline visual resource parity; not renderer or gameplay acceptance','models':records,'beforeBytes':sum(r['inputBytes'] for r in records.values()),'afterBytes':sum(map(len,assets.values()))+sum(map(len,resources.values())),'uniqueImages':len(resources),'sharedByBoth':sum(len(v)==2 for v in owners.values()),'uniqueImageBytes':sum(map(len,resources.values())),'nativeAccepted':False,'active':False}
    dest.mkdir(mode=0o700);(dest/'textures').mkdir(mode=0o700)
    for name,data in assets.items():(dest/name).write_bytes(data)
    for name,data in resources.items():(dest/'textures'/name).write_bytes(data)
    (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    return receipt


if __name__=='__main__':
    print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))
