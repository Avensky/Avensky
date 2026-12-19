"""Inactive private storefront pair. Inputs are prior reviewed private candidates.
Outputs a collision GLB and a visual JSON/binary delta, never a production release.
"""
import copy, json, sys
from pathlib import Path
import numpy as np
from prepare_west_pilots import digest, glb, triangles, hits
from compose_west_collision import encode, append_accessor, require


def read(path, sha):
    raw = Path(path).read_bytes()
    require(digest(raw) == sha, 'changed input: '+str(path))
    return raw


def save_json(path, obj):
    path.write_text(json.dumps(obj, sort_keys=True, indent=2, allow_nan=False)+'\n')


def box_tri(lo, hi):
    import trimesh
    lo, hi = np.asarray(lo), np.asarray(hi)
    m = trimesh.creation.box(extents=hi-lo)
    m.apply_translation((lo+hi)/2)
    return np.asarray(m.triangles, dtype='<f4').astype(float)


def import_model(doc, tail, raw, base):
    """Append simple original GLB dependencies, sharing one import per resource."""
    d, b = glb(raw)
    lists = ('bufferViews','accessors','images','textures','materials','meshes','nodes')
    require(set(d) <= set(lists)|{'asset','scene','scenes','buffers'}, 'unsupported component schema')
    offsets = {k:len(doc.setdefault(k, [])) for k in lists}
    require(len(d['buffers']) == 1 and len(b)%4 == 0, 'component binary layout')
    for k in lists:
        for v in copy.deepcopy(d.get(k, [])):
            if k == 'bufferViews':
                require(v['buffer']==0 and 'extensions' not in v,'buffer mapping')
                v['byteOffset'] = base+len(tail)+v.get('byteOffset',0)
            elif k in ('accessors','images'):
                require('bufferView' in v and 'sparse' not in v and 'uri' not in v, 'external component')
                v['bufferView'] += offsets['bufferViews']
            elif k == 'textures':
                require(set(v) == {'source'}, 'texture mapping')
                v['source'] += offsets['images']
            elif k == 'materials':
                require(not any(x in v for x in ('extensions','normalTexture','emissiveTexture','occlusionTexture')), 'material mapping')
                p = v.get('pbrMetallicRoughness',{})
                for x in ('baseColorTexture','metallicRoughnessTexture'):
                    if x in p: p[x]['index'] += offsets['textures']
            elif k == 'meshes':
                for p in v['primitives']:
                    require(set(p) <= {'attributes','indices','material','mode'}, 'primitive mapping')
                    p['attributes'] = {a:i+offsets['accessors'] for a,i in p['attributes'].items()}
                    p['indices'] += offsets['accessors']
                    if 'material' in p: p['material'] += offsets['materials']
            elif k == 'nodes':
                require(set(v) <= {'name','mesh','children','matrix','translation','rotation','scale'}, 'node mapping')
                if 'mesh' in v: v['mesh'] += offsets['meshes']
                if 'children' in v: v['children'] = [i+offsets['nodes'] for i in v['children']]
            doc[k].append(v)
    tail.extend(b)
    return [i+offsets['nodes'] for i in d['scenes'][d.get('scene',0)]['nodes']]


def run(root, output):
    root, out = Path(root), Path(output)
    frame = root/'frame-a'
    r = json.loads(read(frame/'receipt.json','8fa1e90d1a6378b1535795923a863e99bceafa38c7a02db6dd55e501098dbc40'))
    raw = read(root/'composed-a/west-collision-candidate.glb',r['collisionCandidateSha256'])
    v = json.loads(read(root/'candidate-json-chunk.bin',r['oldTemporaryLeaf']['visualJsonSha256']))
    prior = copy.deepcopy(v)
    c, original = glb(raw); b = bytearray(original)
    pieces = {n['name']:triangles(c,original,n) for n in c['nodes']}
    require(len(pieces)==759 and sum(map(len,pieces.values()))==439085,'collision census')
    resources = {k:read(frame/f,meta['sha256']) for k,f,meta in [('frame','shared-frame.glb',r['resources']['frame']),('GW03','GW03-sign.glb',r['resources']['GW03']),('UW03','UW03-sign.glb',r['resources']['UW03']),('pane','fixed-glass-panel.glb',r['oldTemporaryLeaf']['asset'])]}
    base=v['buffers'][0]['byteLength']; tail=bytearray()
    imported={k:import_model(v,tail,raw,base) for k,raw in resources.items()}
    # Remove only the named temporary prints, not a shared storefront or material.
    collision_sources={n.get('extras',{}).get('sourceNode') for n in c['nodes']}
    removed={263:'Empty_GW03_Print',297:'Empty_UW03_Print',3696:'UW03_PullupBanner_01_001',3697:'UW03_Stepladder_01_003'}
    for i,name in removed.items():
        n=v['nodes'][i]; require(n['name']==name and i not in collision_sources and 'children' not in n,'unpaired removal')
        n.pop('mesh')
    n=v['nodes'][261]; p=v['meshes'][n['mesh']]['primitives'][1]
    require(n['name']=='Empty_GW03' and p['material']==66 and sum(x.get('mesh')==n['mesh'] for x in prior['nodes'])==1,'hoarding identity')
    # Retain the wall envelope and geometry; change only this primitive's material.
    p['material']=len(v['materials']);v['materials'].append({'name':'west-fixed-glazing-preview','doubleSided':True,'alphaMode':'BLEND','pbrMetallicRoughness':{'baseColorFactor':[.68,.85,.89,.26],'metallicFactor':0,'roughnessFactor':.12}})
    old=r['oldTemporaryLeaf']; n=v['nodes'][old['visualNodeIndex']]
    require(n['name']==old['piece'] and 'children' not in n,'leaf identity')
    n.pop('mesh');n['translation']=old['sourceTranslation'];n['children']=imported['pane']
    # Use the exact original panel faces, without the obsolete handle.
    t=pieces[old['piece']];lo=np.asarray(old['sourceTranslation']);hi=lo+old['replacementBoxLocal'][1]
    import trimesh
    mesh=trimesh.Trimesh(vertices=t.reshape(-1,3),faces=np.arange(t.size//3).reshape(-1,3),process=True)
    components=sorted(mesh.split(only_watertight=False),key=lambda m:m.volume,reverse=True)
    require(len(components)==2 and all(m.is_watertight and len(m.faces)==12 for m in components),'old leaf components')
    keys={tuple(sorted(map(tuple,face))) for face in components[0].triangles}
    keep=t[[tuple(sorted(map(tuple,face))) in keys for face in t]]
    require(len(keep)==12 and np.allclose(keep.min((0,1)),lo,atol=1e-6,rtol=0) and np.allclose(keep.max((0,1)),hi,atol=1e-6,rtol=0),'panel envelope')
    expected={old['piece']:keep}
    # Shared frame mesh is imported once; instantiate by cloning only its tiny node tree.
    def clone_tree(i):
        n=copy.deepcopy(v['nodes'][i]);n['children']=[clone_tree(k) for k in n.get('children',[])]
        if not n['children']: n.pop('children')
        v['nodes'].append(n);return len(v['nodes'])-1
    for unit,placement in r['placements'].items():
        offset=np.asarray(placement['sourceTranslation']); name={'GW03':'Empty_GW03','UW03':'Shopfronts'}[unit]
        additions=[box_tri(np.asarray(lo)+offset,np.asarray(hi)+offset) for _,lo,hi in placement['collisionBoxesLocal']]
        expected[name]=np.concatenate([pieces[name],*additions])
        children=(imported['frame'] if unit=='GW03' else [clone_tree(i) for i in imported['frame']])+imported[unit]
        v['nodes'].append({'name':placement['id']+'/finish','translation':offset.tolist(),'children':children})
        v['scenes'][v['scene']]['nodes'].append(len(v['nodes'])-1)
    for name,t in expected.items():
        n=next(n for n in c['nodes'] if n['name']==name);p=c['meshes'][n['mesh']]['primitives'][0]
        pts,idx=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
        p['attributes']['POSITION']=append_accessor(c,b,pts.astype('<f4'),'VEC3',5126,34962)
        p['indices']=append_accessor(c,b,idx.astype('<u4'),'SCALAR',5125,34963)
    result=encode(c,b);rd,rb=glb(result)
    require(rd['nodes']==c['nodes'] and rb[:len(original)]==original,'collision identity')
    actual={n['name']:triangles(rd,rb,n) for n in rd['nodes']}
    for name,t in actual.items(): require(np.array_equal(t,expected.get(name,pieces[name])), 'collision reload '+name)
    for y in (0.,5.5):
        require(not any(len(hits(t,[-10.4,y+.01211,35.10001],[-7.4,y+1.84999,36.89999])) for t in actual.values()),'opening obstructed')
    v['buffers'][0]['byteLength']=base+len(tail)
    changed=[i for i,n in enumerate(prior['nodes']) if v['nodes'][i]!=n]
    require(set(changed)==set(removed)|{old['visualNodeIndex']},'unrelated visual node edit')
    changed_meshes=[i for i,m in enumerate(prior['meshes']) if v['meshes'][i]!=m]
    require(changed_meshes==[50],'unrelated visual mesh edit')
    require(all(v[k][:len(prior[k])]==prior[k] for k in ('accessors','bufferViews','images','textures','materials')),'original visual resource edit')
    out.mkdir(exist_ok=False);(out/'collision.glb').write_bytes(result)
    (out/'visual-json.bin').write_bytes(json.dumps(v,separators=(',',':'),allow_nan=False).encode())
    (out/'visual-tail.bin').write_bytes(tail)
    save_json(out/'receipt.json',{'active':False,'nativeAccepted':False,'deployedRevision':None,'evidenceClass':'offline collision GLB and visual metadata/binary append; full source reconstruction pending','collisionSha256':digest(result),'collisionBytes':len(result),'collisionPieces':len(actual),'unchangedCollisionPieces':len(actual)-len(expected),'collisionTriangles':sum(map(len,actual.values())),'visualBaseBinaryBytes':base,'visualBaseJsonSha256':r['oldTemporaryLeaf']['visualJsonSha256'],'visualBaseCandidateSha256':'d07d314970d0da1aa304617b10dd43623a1d7988dbf313a61c02f9aa8d2099e0','visualJsonSha256':digest((out/'visual-json.bin').read_bytes()),'visualTailSha256':digest(tail),'visualTailBytes':len(tail),'originalVisualNodesPreserved':len(prior['nodes']),'changedOriginalNodes':changed,'changedOriginalMeshes':changed_meshes,'removedNoncollisionDecorations':list(removed.values()),'strictApertureCollisionHits':0,'panelFacesPreserved':12,'handleFacesRemoved':12,'addedFrameAndSignBoxes':8,'inputPortalReceiptSha256':'8fa1e90d1a6378b1535795923a863e99bceafa38c7a02db6dd55e501098dbc40'})

if __name__=='__main__': run(*sys.argv[1:])
