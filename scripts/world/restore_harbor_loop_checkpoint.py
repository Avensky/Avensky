"""Restore the exact V52 collision pack and run native validation from the three saved checkpoint archives."""
import argparse
from collections import defaultdict
from contextlib import ExitStack
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import zipfile

ARCHIVES = {
    50: 'e09baad1ff419ad934c72987522202b9d58099f61550bb408f3d7ead86444f4f',
    51: 'e1bb7220ff6719e3c438711bdb4af668a59c105133ae004ae36cc71be4c321e6',
}
V50_PACK = 'fcaca1b218f83fe0b1f145f9bc08dba8c059fa8b69dd6e58c259cd7538e2481c'
V51_PACK = 'f5f48a89b177939133b2cf7aaa4ecb83862c4cfedafd623b21f7162a00d79100'
MIXED = 'circuit_mixed::private_mixed_collision_replay'
POWERED = 'world::circuit_brz_trial::circuit_brz_private_powered_segments'

def digest(data):
    return hashlib.sha256(data).hexdigest()

def verify(condition, message):
    if not condition:
        raise ValueError(message)

class Checkpoint:
    def __init__(self, stack, path, expected=None, verify_all=False):
        if expected:
            with path.open('rb') as stream:
                verify(hashlib.file_digest(stream,'sha256').hexdigest()==expected,f'{path.name} whole-file SHA-256 mismatch')
        self.zip = stack.enter_context(zipfile.ZipFile(path))
        names = self.zip.namelist()
        self.manifest = json.loads(self.zip.read('MANIFEST.json'))
        verify(len(names)==len(set(names)) and set(names)==set(self.manifest)|{'MANIFEST.json'}, f'{path.name} manifest membership mismatch')
        if verify_all:
            for name in self.manifest:
                with self.zip.open(name) as stream:
                    verify(hashlib.file_digest(stream,'sha256').hexdigest()==self.manifest[name],f'Incorrect member digest: {name}')

    def read(self, name):
        data = self.zip.read(name)
        verify(digest(data)==self.manifest[name],f'Incorrect member digest: {name}')
        return data

    def json(self, name):
        return json.loads(self.read(name))

def catalog(data):
    magic, east, north, count, nlinks = struct.unpack_from('<8s2dII', data)
    verify(magic==b'AVMIX001','Unrecognized collision catalog')
    pos=32; records={}
    for _ in range(count):
        start=pos; west,north_key,flags=struct.unpack_from('<iiI',data,pos);pos+=12
        verify(flags in (1,2,3) and (west,north_key) not in records,'Invalid tile record')
        for flag in (1,2):
            if flags&flag:
                nv,nf=struct.unpack_from('<II',data,pos);pos+=8+12*(nv+nf)
        records[west,north_key]=memoryview(data)[start:pos]
    verify(pos+nlinks*16==len(data),'Invalid dependency table')
    links=[data[p:p+16] for p in range(pos,len(data),16)]
    return data[:24],records,links

def apply_delta(base, archive, revision):
    folder=f'v{revision}integration/'
    meta=archive.json(folder+'delta-manifest.json')
    delta=archive.read(folder+f'v{revision}-geometry.delta')
    verify(digest(base)==meta['previous_pack_sha256'] and digest(delta)==meta['delta_sha256'],f'V{revision} base or delta digest mismatch')
    header,records,links=catalog(base)
    update={}; pos=0
    for row in meta['records']:
        start,size=row['range'];verify(start==pos and size>=12,'Invalid record range')
        pos+=size;patch=memoryview(delta)[start:pos];key=tuple(row['key'])
        verify(key not in update and struct.unpack_from('<ii',patch)==key and digest(patch)==row['sha256'],'Invalid updated record')
        update[key]=patch
    verify(pos==len(delta),'Unconsumed delta bytes')
    records.update({key:update[key] for key in sorted(update)})
    newlinks=sorted({bytes.fromhex(k) for k in meta['dependencies']}-set(links));links+=newlinks
    out=header+struct.pack('<II',len(records),len(links))+b''.join(records.values())+b''.join(links)
    verify(digest(out)==meta['pack_sha256'],f'V{revision} reconstructed pack SHA-256 mismatch')
    return out

def native(runner, test, env):
    run=subprocess.run([str(runner),test,'--ignored','--exact','--nocapture'],env={**os.environ,**env},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    print(run.stdout,flush=True)
    verify(run.returncode==0 and '1 passed; 0 failed' in run.stdout,f'Native test failed: {test}')

def all_fixtures(archives):
    v50,v51,v52=archives
    specs={q['label']:(v50,q['fixture'],q['fixture_sha256']) for q in v50.json('v50final/compact-powered/receipt.json')['segments']}
    for revision,archive in [(51,v51),(52,v52)]:
        for prefix in ('joined-powered','new-powered','corridor-powered'):
            folder=f'v{revision}integration/{prefix}/'
            if folder+'receipt.json' not in archive.manifest:continue
            obj=archive.json(folder+'receipt.json')
            for q in (obj['segments'] if isinstance(obj,dict) else obj):
                if q.get('status','READY_NATIVE_POWERED')!='READY_NATIVE_POWERED':
                    continue
                name=folder+q['label']+'.json'
                if name in archive.manifest:
                    specs[q['label']]=archive,name,q.get('sha256',archive.manifest[name])
    return specs

def run_powered(pack, archives, tmp, labels):
    specs=all_fixtures(archives)
    v50,_,v52=archives
    expected=v52.json('v52integration/regression/receipt.json')
    verify(expected['pack_sha256']==digest(pack),'Powered evidence belongs to a different pack')
    target=expected['tests']
    if labels==['all']:labels=sorted(target)
    verify(set(labels)<=target.keys() and set(labels)<=specs.keys(),'Unknown or unavailable powered fixture')
    runner=tmp/'brz';runner.write_bytes(v50.read('v39native/avensky-brz-tests'));runner.chmod(0o700)
    verify(digest(runner.read_bytes())==expected['runner_sha256'],'BRZ runner digest mismatch')
    header,records,links=catalog(pack);neighbors=defaultdict(set);pairs=[]
    for link in links:
        w,n,x,y=struct.unpack('<4i',link);a,b=(w,n),(x,y);neighbors[a].add(b);neighbors[b].add(a);pairs.append((a,b,link))
    for label in labels:
        archive,name,recorded=specs[label];fixture=archive.read(name)
        verify(digest(fixture)==recorded==target[label]['original_fixture_sha256'],f'Changed fixture {label}')
        keys={tuple(k) for _,samples in json.loads(fixture) for _,ks in samples for k in ks}
        pending=list(keys)
        while pending:
            adjacent=neighbors[pending.pop()]-keys;keys.update(adjacent);pending.extend(adjacent)
        verify(keys<=records.keys(),f'Missing driver tile {label}')
        selected=[raw for a,b,raw in pairs if a in keys and b in keys]
        compact=header+struct.pack('<II',len(keys),len(selected))+b''.join(v for k,v in records.items() if k in keys)+b''.join(selected)
        verify(digest(compact)==target[label]['catalog_sha256'],f'BRZ catalog mismatch: {label}')
        f=tmp/'fixture.json';f.write_bytes(fixture);p=tmp/'compact.bin';p.write_bytes(compact)
        native(runner,POWERED,dict(AVENSKY_MIXED_PACK=str(p),AVENSKY_MIXED_SHA256=digest(compact),AVENSKY_BRZ_SEGMENTS=str(f),AVENSKY_BRZ_SEGMENTS_SHA256=recorded))
    return len(labels)

def restore_and_test(paths, output=None, powered=(), v52_sha=None):
    with ExitStack() as stack:
        archives=[Checkpoint(stack,path,ARCHIVES.get(rev,v52_sha),verify_all=(rev==52)) for rev,path in zip((50,51,52),paths)]
        v50,v51,v52=archives
        base=v50.read('v50final/mixed-collision-v26-candidate.bin')
        verify(digest(base)==V50_PACK,'V50 base mismatch')
        intermediate=apply_delta(base,v51,51);verify(digest(intermediate)==V51_PACK,'V51 base mismatch')
        pack=apply_delta(intermediate,v52,52);del base,intermediate
        frame_data=v52.read('v52integration/mixed-replay-v28.bin');receipt=v52.json('v52integration/replay-receipt.json')
        verify(digest(frame_data)==receipt['frames_sha256'] and digest(pack)==receipt['pack_sha256'],'V52 replay receipt mismatch')
        tmp=Path(stack.enter_context(tempfile.TemporaryDirectory()))
        frames=tmp/'frames.bin';frames.write_bytes(frame_data)
        path=tmp/'collision.bin';path.write_bytes(pack)
        runner=tmp/'replay';runner.write_bytes(v50.read('v24native/circuit-native-tests'));runner.chmod(0o700)
        native(runner,MIXED,dict(AVENSKY_MIXED_PACK=str(path),AVENSKY_MIXED_SHA256=digest(pack),AVENSKY_MIXED_FRAMES=str(frames),AVENSKY_MIXED_FRAMES_SHA256=digest(frame_data)))
        n=run_powered(pack,archives,tmp,list(powered)) if powered else 0
        if output:
            with Path(output).open('xb') as stream:stream.write(pack)
        return dict(pack_sha256=digest(pack),frames_sha256=digest(frame_data),frames=receipt['frames'],native_mixed_tests=1,powered_tests=n)
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('v50',type=Path);parser.add_argument('v51',type=Path);parser.add_argument('v52',type=Path)
    parser.add_argument('--output',type=Path,help='Save the reconstructed pack to a new file after testing')
    parser.add_argument('--v52-sha256',help='Pin the complete V52 ZIP against the published digest')
    parser.add_argument('--powered',nargs='+',default=[],help='Run the named original BRZ fixtures or all')
    args=parser.parse_args()
    print(json.dumps(restore_and_test([args.v50,args.v51,args.v52],args.output,args.powered,args.v52_sha256),indent=2))
