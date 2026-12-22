"""Reconstruct private full GLB and verify new visual dependencies and paired bounds.
No deployment or publication. The full GLB stays private.
"""
import hashlib, json, struct, sys
from pathlib import Path
import numpy as np
from prepare_west_pilots import digest, glb
from compose_west_collision import require


def verify(root, source, result, output):
    root, result, source, output = map(Path,(root,result,source,output))
    raw=source.read_bytes();require(digest(raw)=='271c2c3c57c57268ff562508c5a959ff55daf03f1b4aebe66d2d039adc8fa1f4','wrong source')
    jlen=struct.unpack_from('<I',raw,12)[0];original=memoryview(raw)[28+jlen:]
    pj=(root/'candidate-json-chunk.bin').read_bytes();pt=(root/'candidate-binary-append.bin').read_bytes()
    prior=json.loads(pj);r=json.loads((result/'receipt.json').read_bytes()); j=(result/'visual-json.bin').read_bytes(); tail=(result/'visual-tail.bin').read_bytes()
    require(digest(j)==r['visualJsonSha256'] and digest(tail)==r['visualTailSha256'],'changed result')
    def header(js, size):
        js=js+b' '*(-len(js)%4)
        return struct.pack('<4s4I',b'glTF',2,28+len(js)+size,len(js),0x4e4f534a)+js+struct.pack('<2I',size,0x004e4942)
    size=len(original)+len(pt);hh=hashlib.sha256();hh.update(header(pj,size));hh.update(original);hh.update(pt)
    require(hh.hexdigest()==r['visualBaseCandidateSha256'],'prior full GLB reconstruction mismatch')
    d=json.loads(j); require(d['buffers'][0]['byteLength']==size+len(tail),'new buffer size')
    with output.open('wb') as f:
        for part in (header(j,size+len(tail)),original,pt,tail): f.write(part)
    # Added components use only the new tail; check every remapped accessor and image.
    views=d['bufferViews']; old_views=len(prior['bufferViews']); checked=0
    def view(i):
        v=views[i];start=v.get('byteOffset',0)-size;end=start+v['byteLength']
        require(i>=old_views and 0<=start<=end<=len(tail),'new component points outside tail')
        return tail[start:end]
    def acc(i):
        a=d['accessors'][i];k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];dt={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]
        return np.frombuffer(view(a['bufferView']),dtype=dt,count=a['count']*k,offset=a.get('byteOffset',0)).reshape(-1,k)
    for i in range(len(prior['accessors']),len(d['accessors'])):
        a=d['accessors'][i]; x=acc(i);require(np.isfinite(x).all(),'nonfinite accessor')
        if 'min' in a: require(np.allclose(x.min(0),a['min'],atol=1e-6,rtol=0),'min mismatch')
        if 'max' in a: require(np.allclose(x.max(0),a['max'],atol=1e-6,rtol=0),'max mismatch')
        checked+=1
    from PIL import Image
    import io
    for im in d['images'][len(prior['images']):]:
        x=Image.open(io.BytesIO(view(im['bufferView'])));x.load();require(x.size==(1024,160),'sign dimensions')
    nodes=d['nodes'];meshes=d['meshes']; owners={};frame_meshes=[]
    def walk(i, offset, owner):
        n=nodes[i]; require(i not in owners,'component node used twice');owners[i]=owner
        require(not any(k in n for k in ('matrix','rotation','scale')),'unexpected visual transform')
        offset=offset+np.asarray(n.get('translation',[0,0,0]))
        res=[]
        if 'mesh' in n:
            for p in meshes[n['mesh']]['primitives']:
                a=acc(p['attributes']['POSITION']); ix=acc(p['indices']); require(ix.max()<len(a),'bad index')
                res.append(a+offset)
        for k in n.get('children',[]): res.extend(walk(k,offset,owner))
        return res
    fr=json.loads((root/'frame-a/receipt.json').read_bytes()); bounds={}
    for unit,pl in fr['placements'].items():
        i=next(i for i,n in enumerate(nodes) if n['name']==pl['id']+'/finish');n=nodes[i]
        require(i in d['scenes'][d['scene']]['nodes'],'unattached entrance')
        x=np.concatenate(walk(i,np.zeros(3),unit));lo=x.min(0);hi=x.max(0);bounds[unit]=[lo.tolist(),hi.tolist()]
        # First child is frame root; check exact bounds of each visual frame box and sign backing.
        frame=nodes[n['children'][0]];frame_meshes.append(tuple(nodes[k]['mesh'] for k in frame['children']))
        sign=nodes[n['children'][1]]; parts=frame['children']+[sign['children'][0]]
        for k,(_,a,b) in zip(parts,pl['collisionBoxesLocal']):
            q=nodes[k];p=meshes[q['mesh']]['primitives'][0];v=acc(p['attributes']['POSITION'])+np.asarray(pl['sourceTranslation'])
            require(np.allclose(v.min(0),np.asarray(a)+pl['sourceTranslation'],atol=1e-6,rtol=0) and np.allclose(v.max(0),np.asarray(b)+pl['sourceTranslation'],atol=1e-6,rtol=0),'visual collision component bounds mismatch')
    require(frame_meshes[0]==frame_meshes[1],'shared frame was duplicated')
    old=fr['oldTemporaryLeaf'];x=np.concatenate(walk(old['visualNodeIndex'],np.zeros(3),'fixed-pane'))
    require(np.allclose(x.min(0),old['sourceTranslation'],atol=1e-6,rtol=0) and np.allclose(x.max(0),np.asarray(old['sourceTranslation'])+old['replacementBoxLocal'][1],atol=1e-6,rtol=0),'pane envelope')
    require(set(owners).issuperset(range(len(prior['nodes']),len(nodes))),'orphan new nodes')
    with output.open('rb') as f: final_hash=hashlib.file_digest(f,'sha256').hexdigest()
    return {'visualSha256':final_hash,'visualBytes':output.stat().st_size,'priorFullReconstructionExact':True,'newAccessorsChecked':checked,'signImagesDecoded':len(d['images'])-len(prior['images']),'pairedComponentBoundsChecks':8,'fixedPaneBoundsExact':True,'sharedFrameMeshIds':list(frame_meshes[0]),'newVisualNodes':len(nodes)-len(prior['nodes']),'evidenceClass':'offline full private GLB reconstruction and structural geometry checks; not renderer/native acceptance','active':False,'nativeAccepted':False}

if __name__=='__main__':
    r=verify(*sys.argv[1:]); print(json.dumps(r,sort_keys=True,indent=2))
