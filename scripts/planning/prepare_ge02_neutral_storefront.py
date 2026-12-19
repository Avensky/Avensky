#!/usr/bin/env python3
"""Inactive GE02 finish recipe. Keep generated GLBs private; never register them.
Usage: python prepare_ge02_neutral_storefront.py EXTRACTED_PACKAGE PRIVATE_OUTPUT
"""
import copy
import hashlib
import json
import struct
import sys
from pathlib import Path

DOOR = 'sd-plaza-bonita/GE02/entry-01'
MANIFEST = '69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
INPUTS = {
    'GE02-Static.v1.glb': 'a1b8fdca1a18aa5afa8d3d74ce3e276dd6fbb10d261ecd8525686bf4bc90c459',
    'GE02-Hinged-Leaf.v1.glb': '8dc4e9b90d424b23a091c0aeb0b49b4c059a5ccd488cda8966e1786adb4f2c26',
    'GE02-Closed-Review.glb': 'b9b96f3f04c8ea20b5485a030998e65a9803a2d867d423ba319b889cb6143535',
    'GE02-Open-Review.glb': 'ea906a237792fd191302db87a2fbee997ecfa52e651b2cdf7514e336eab12dfb',
    'Mall-Static-Without-GE02-Leaf.bin': '0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6',
    'GE02-Hinged-Leaf-Collision.json': '5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2',
}
TARGETS = {'SM_Hoarding_Graphic', 'SM_Print_Hoarding_Let3', 'SM_Print_ToLet'}
# Linear glTF base color corresponding to the original Paper & Ink sRGB palette.
COLOR = [0.0091340587, 0.0437350293, 0.0395462353, 1.0]

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def decode(raw):
    require(len(raw) >= 28 and raw[:4] == b'glTF', 'not GLB')
    version, length = struct.unpack_from('<II', raw, 4)
    n, kind = struct.unpack_from('<II', raw, 12)
    require(version == 2 and length == len(raw) and kind == 0x4E4F534A and n % 4 == 0 and 28+n <= length, 'bad GLB header')
    doc = json.loads(raw[20:20+n])
    tail = raw[20+n:]
    b, k = struct.unpack_from('<II', tail)
    require(k == 0x004E4942 and b % 4 == 0 and b+8 == len(tail), 'bad binary chunk')
    return doc, tail

def encode(doc, tail):
    data = json.dumps(doc, ensure_ascii=True, separators=(',', ':'), allow_nan=False).encode()
    data += b' ' * (-len(data) % 4)
    return struct.pack('<4sIIII', b'glTF', 2, 20+len(data)+len(tail), len(data), 0x4E4F534A)+data+tail

def finish(raw):
    doc, tail = decode(raw)
    require(doc.get('extras', {}).get('doorId') == DOOR, 'wrong door identity')
    before = copy.deepcopy(doc)
    indices = [i for i,m in enumerate(doc['materials']) if m.get('name') in TARGETS]
    require(len(indices) == 3 and {doc['materials'][i]['name'] for i in indices} == TARGETS, 'material selection changed')
    for i in indices:
        old = doc['materials'][i]
        require(old.get('doubleSided') is True, 'unexpected face policy')
        # Replace only these three material definitions, not meshes, indices,
        # pivots, accessors, images, other materials or embedded binary data.
        doc['materials'][i] = {'name':old['name'], 'doubleSided':True,
            'pbrMetallicRoughness':{'baseColorFactor':COLOR,'roughnessFactor':0.72,'metallicFactor':0}}
    new = encode(doc, tail)
    actual, new_tail = decode(new)
    require(actual == doc and new_tail == tail, 'GLB round trip changed')
    restored = copy.deepcopy(actual)
    for i in indices:
        restored['materials'][i] = before['materials'][i]
    require(restored == before, 'non-material change')
    used = [p.get('material') for m in doc['meshes'] for p in m['primitives']]
    require(any(i in used for i in indices), 'no active finish')
    return new, {'binaryChunkSha256':sha(tail), 'changedMaterials':len(indices),
        'affectedPrimitives':sum(i in indices for i in used), 'unchangedOtherDocumentFields':True}

def run(root, dest):
    root, dest = root.resolve(), dest.resolve()
    require(dest != root and root not in dest.parents and dest not in root.parents, 'use separate private output')
    require(not dest.exists(), 'output already exists; refusing overwrite')
    source = root/'output'
    manifest_raw = (source/'GE02-Door-Manifest.json').read_bytes()
    require(sha(manifest_raw) == MANIFEST, 'manifest changed')
    manifest = json.loads(manifest_raw)
    require(manifest['doorId'] == DOOR and not manifest['active'] and not manifest['registered'], 'candidate not inactive')
    records = {a['file']:a for a in manifest['artifacts']}
    files = {name:(source/name).read_bytes() for name in INPUTS}
    for name,raw in files.items():
        require(sha(raw) == INPUTS[name] == records[name]['sha256'] and len(raw) == records[name]['bytes'], 'source changed: '+name)
    results, output = {}, {}
    for name,raw in files.items():
        if not name.endswith('.glb'):
            continue
        new, row = finish(raw)
        require(finish(raw)[0] == new, 'nondeterministic finish')
        output[name] = new
        results[name] = dict(row, originalSha256=sha(raw), outputSha256=sha(new), bytes=len(new))
    controls = ['four exact GLBs deterministic; binary and nonmaterial fields unchanged']
    static = files['GE02-Static.v1.glb']
    doc, tail = decode(static)
    def rejects(name, data):
        try:
            finish(data)
        except ValueError:
            controls.append(name)
            return
        raise AssertionError('accepted '+name)
    for field, replacement in [('doorId','wrong')]:
        bad = copy.deepcopy(doc); bad['extras'][field] = replacement
        rejects('wrong door identity', encode(bad,tail))
    bad = copy.deepcopy(doc); bad['materials'][7]['name']='other'
    rejects('missing target material',encode(bad,tail))
    bad = copy.deepcopy(doc); bad['materials'][7]['doubleSided']=False
    rejects('changed face policy',encode(bad,tail))
    rejects('truncated GLB',static[:-1])
    receipt = {'candidateId':'shopping-mall-ge02-neutral-storefront-v1','doorId':DOOR,
        'parentManifestSha256':MANIFEST,'outputFiles':results,
        'unchangedCollisionSha256':{k:INPUTS[k] for k in INPUTS if not k.endswith('.glb')},
        'controlsPassed':controls,'activation':False,'nativeAccepted':False,
        'evidenceClass':'offline material-only GLB audit; no native or rendered acceptance',
        'remaining':['Install and review Paper & Ink sign overlays on neutral backers; verify texture appearance and material seams in engine.', 'New art hashes require new bound content manifest and native/client admission; do not replace the original candidate.', 'Temporary structural frontage stays; complete occupied interior and real native routes remain open.']}
    dest.mkdir(parents=True)
    for name,raw in output.items():
        (dest/name).write_bytes(raw)
    (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    return receipt

if __name__ == '__main__':
    print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))
