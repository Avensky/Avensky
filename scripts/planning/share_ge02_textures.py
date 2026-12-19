#!/usr/bin/env python3
"""Private inactive GLB experiment: share exact JPEG bytes, preserve non-image data."""
import argparse
import copy
import hashlib
import json
import struct
import zipfile
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


def need(ok, msg):
    if not ok:
        raise ValueError(msg)


def unpack(data):
    magic, version, size, n, tag = struct.unpack_from('<4sIIII', data)
    need((magic, version, size, tag) == (b'glTF', 2, len(data), 0x4e4f534a), 'GLB header')
    need(n % 4 == 0 and 20+n+8 <= len(data), 'JSON bounds')
    doc = json.loads(data[20:20+n])
    length, tag = struct.unpack_from('<II', data, 20+n)
    need(tag == 0x004e4942 and 28+n+length == len(data), 'BIN bounds')
    b = doc['buffers']
    need(len(b) == 1 and 'uri' not in b[0] and 0 <= length-b[0]['byteLength'] <= 3, 'buffer layout')
    return doc, data[28+n:28+n+b[0]['byteLength']]


def pack(doc, binary):
    raw = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()
    raw += b' ' * (-len(raw) % 4)
    binary += b'\0' * (-len(binary) % 4)
    return (struct.pack('<4sIIII', b'glTF', 2, 28+len(raw)+len(binary), len(raw), 0x4e4f534a)
            + raw + struct.pack('<II', len(binary), 0x004e4942) + binary)


def externalize(data):
    original, binary = unpack(data)
    doc = copy.deepcopy(original)
    views = doc['bufferViews']
    allowed = {'KHR_mesh_quantization', 'KHR_materials_emissive_strength',
               'KHR_materials_specular', 'KHR_materials_transmission'}
    need(set(doc.get('extensionsUsed', [])) <= allowed and
         set(doc.get('extensionsRequired', [])) <= allowed, 'unreviewed extension')
    spans = []
    for view in views:
        start, length = view.get('byteOffset', 0), view['byteLength']
        need(view['buffer'] == 0 and isinstance(start, int) and isinstance(length, int)
             and 0 <= start < start+length <= len(binary) and 'extensions' not in view, 'view bounds')
        spans.append((start, start+length))
    ordered = sorted(spans)
    need(all(a[1] <= b[0] for a, b in zip(ordered, ordered[1:])), 'overlapping views')
    images, removed, resources = doc['images'], set(), {}
    for im in images:
        i = im['bufferView']
        need(isinstance(i, int) and 0 <= i < len(views) and im['mimeType'] == 'image/jpeg'
             and 'uri' not in im, 'unsupported image')
        a,b = spans[i]
        raw = binary[a:b]
        need(raw.startswith(b'\xff\xd8') and raw.endswith(b'\xff\xd9'), 'JPEG framing')
        name = 'texture-'+sha(raw)+'.jpg'
        resources[name] = raw
        removed.add(i)
        del im['bufferView']
        del im['mimeType']
        im['uri'] = 'textures/'+name
    mapping, newviews, payload = {}, [], bytearray()
    for i, view in enumerate(views):
        if i in removed:
            continue
        mapping[i] = len(newviews)
        payload.extend(b'\0' * (-len(payload) % 4))
        view['byteOffset'] = len(payload)
        a,b = spans[i]
        payload.extend(binary[a:b])
        newviews.append(view)
    doc['bufferViews'] = newviews
    def remap(obj):
        if isinstance(obj, dict):
            for k,v in obj.items():
                if k == 'bufferView':
                    need(isinstance(v, int) and v in mapping, 'non-image reference to removed view')
                    obj[k] = mapping[v]
                else:
                    remap(v)
        elif isinstance(obj, list):
            for v in obj: remap(v)
    remap(doc)
    doc['buffers'][0]['byteLength'] = len(payload)
    out = pack(doc, bytes(payload))
    reread, outbin = unpack(out)
    # Verify every retained view byte-for-byte and reverse the metadata changes.
    for i,j in mapping.items():
        v = reread['bufferViews'][j]
        start = v['byteOffset']
        a,b = spans[i]
        need(outbin[start:start+v['byteLength']] == binary[a:b], 'geometry parity')
    inverse = {v:k for k,v in mapping.items()}
    def restore(obj):
        if isinstance(obj, dict):
            for k,v in obj.items():
                if k == 'bufferView': obj[k] = inverse[v]
                else: restore(v)
        elif isinstance(obj, list):
            for v in obj: restore(v)
    restore(reread)
    for a,b in zip(original['images'], reread['images']):
        x,y = spans[a['bufferView']]
        need(resources[b['uri'].removeprefix('textures/')] == binary[x:y], 'image parity')
    for k in ('images', 'buffers', 'bufferViews'):
        reread[k] = original[k]
    need(reread == original, 'metadata parity')
    return out, resources, {'retainedViews':len(mapping), 'imageViews':len(removed),
                            'inputBytes':len(data), 'outputBytes':len(out),
                            'inputSha256':sha(data), 'outputSha256':sha(out)}


def run(archive, output, expected):
    need(not output.exists(), 'output exists')
    need(sha(archive.read_bytes()) == expected, 'archive digest')
    need(not any((p/'.git').exists() for p in [output.resolve(), *output.resolve().parents]), 'repository output forbidden')
    with zipfile.ZipFile(archive) as z:
        need(len(z.namelist()) == len(set(z.namelist())), 'duplicate archive names')
        need(z.testzip() is None, 'archive CRC')
        assets, textures, records = {}, {}, {}
        for name in ('GE02-Static.v1.glb', 'GE02-Hinged-Leaf.v1.glb'):
            assets[name], resources, records[name] = externalize(z.read('output/'+name))
            textures.update(resources)
        prepared = {Path(n).name: n for n in z.namelist() if n.startswith('source/prepared/models/') and n.endswith('.jpg')}
        reused = sum(name in prepared and z.read(prepared[name]) == raw for name,raw in textures.items())
    receipt = {'evidenceClass':'offline private inactive original candidate resource experiment',
               'archiveSha256':expected,'models':records,'sharedImages':len(textures),
               'exactRegisteredJpegMatches':reused,'sharedTextureBytes':sum(map(len,textures.values())),
               'beforeBytes':sum(r['inputBytes'] for r in records.values()),
               'afterBytes':sum(map(len,assets.values()))+sum(map(len,textures.values())),
               'textureDigests':{n:sha(b) for n,b in sorted(textures.items())},
               'nativeAccepted':False,'active':False}
    output.mkdir(mode=0o700)
    (output/'textures').mkdir(mode=0o700)
    for name,raw in assets.items(): (output/name).write_bytes(raw)
    for name,raw in textures.items(): (output/'textures'/name).write_bytes(raw)
    (output/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    return receipt


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('archive',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--archive-sha',required=True)
    a=p.parse_args()
    print(json.dumps(run(a.archive,a.output,a.archive_sha),indent=2))
