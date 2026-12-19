#!/usr/bin/env python3
"""Offline, private, source-coordinate collision review only. No activation."""
import argparse, hashlib, json, struct
from pathlib import Path
import numpy as np
import vtk
from vtk.util.numpy_support import numpy_to_vtk, numpy_to_vtkIdTypeArray

SOURCE = '79f4883a4d5d99805acbb873ddcece2ada185b08bd0a6372ebd5a577e8f3f1b5'
MANIFEST = '69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
LEAF = '5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'
ORIGINAL = '508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202'
STATIC = '0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6'

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def verify(p, expected):
    if sha(p) != expected: raise ValueError('input hash mismatch: '+p.name)
    return p

def read_glb(p):
    b=p.read_bytes(); magic,version,n=struct.unpack_from('<4sII',b)
    if (magic,version,n)!=(b'glTF',2,len(b)): raise ValueError('invalid GLB')
    l,k=struct.unpack_from('<II',b,12)
    if k!=0x4e4f534a: raise ValueError('missing JSON')
    d=json.loads(b[20:20+l]); m,k=struct.unpack_from('<II',b,20+l)
    if k!=0x004e4942 or 28+l+m!=len(b): raise ValueError('missing binary')
    binary=b[28+l:];
    if d.get('extensionsRequired') or any('uri' in x for x in d['buffers']): raise ValueError('expected embedded uncompressed GLB')
    def acc(i):
        a=d['accessors'][i]; v=d['bufferViews'][a['bufferView']]; dt={5126:'<f4',5125:'<u4'}[a['componentType']]; dims={'SCALAR':1,'VEC3':3}[a['type']]
        if 'byteStride' in v or 'sparse' in a: raise ValueError('unexpected accessor')
        return np.frombuffer(binary,dtype=dt,count=a['count']*dims,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,dims)
    for i,node in enumerate(d['nodes']):
        if any(k in node for k in ('matrix','translation','rotation','scale','children')): raise ValueError('expected world-coordinate source nodes')
        p=d['meshes'][node['mesh']]['primitives'];
        if len(p)!=1 or p[0].get('mode',4)!=4: raise ValueError('expected triangle primitive')
        yield i,node,acc(p[0]['attributes']['POSITION']),acc(p[0]['indices']).reshape(-1,3)

def canonical(t):
    return sorted(tuple(sorted(tuple(np.rint(np.asarray(p,dtype=np.float64)*10000).astype(int)) for p in tri)) for tri in t)

def verify_static_partition(original_path, static_path, mf, closed):
    original=json.loads(original_path.read_text()); replacement=json.loads(static_path.read_text())
    source=original['assets'][0]['colliders']; target=replacement['assets'][0]['colliders']
    if len(source)!=3 or len(target)!=3: raise ValueError('unexpected collider census')
    removed=mf['selectors']['registeredWallsRemovedTriangleIds']; gone=set(removed)
    if len(removed)!=24 or len(gone)!=24: raise ValueError('unexpected removed triangle IDs')
    for a,b in zip(source,target):
        if a['role']!=b['role'] or a['vertices']!=b['vertices']: raise ValueError('collider vertices/role changed')
        if a['role']=='walls':
            if max(gone)>=len(a['indices']) or min(gone)<0: raise ValueError('removed index out of range')
            if [f for i,f in enumerate(a['indices']) if i not in gone]!=b['indices']: raise ValueError('unrelated wall triangles changed')
            if canonical(np.array(a['vertices'])[np.array([a['indices'][i] for i in removed])])!=canonical(closed): raise ValueError('removed registered faces differ from candidate leaf')
        elif a!=b: raise ValueError('unrelated role changed')
    original['assets'][0]['colliders']=target
    if original!=replacement: raise ValueError('unrelated registered metadata changed')

def actor(tris,color):
    tris=np.ascontiguousarray(tris,dtype=np.float64); points=vtk.vtkPoints(); points.SetData(numpy_to_vtk(tris.reshape(-1,3),deep=True))
    polys=vtk.vtkCellArray(); polys.SetData(numpy_to_vtkIdTypeArray(np.arange(0,3*len(tris)+1,3,dtype=np.int64),deep=True),numpy_to_vtkIdTypeArray(np.arange(3*len(tris),dtype=np.int64),deep=True))
    data=vtk.vtkPolyData(); data.SetPoints(points); data.SetPolys(polys)
    mapper=vtk.vtkPolyDataMapper(); mapper.SetInputData(data)
    a=vtk.vtkActor(); a.SetMapper(mapper); a.GetProperty().SetColor(*color); a.GetProperty().SetAmbient(.40); a.GetProperty().SetDiffuse(.60); return a

def main():
    p=argparse.ArgumentParser(); p.add_argument('source',type=Path,help='extracted private GE02 archive'); p.add_argument('output',type=Path); a=p.parse_args(); root=a.source.resolve(); out=a.output.resolve()
    repo=Path(__file__).resolve().parent
    if out.exists() or root in out.parents or out==root or (repo.name=='planning' and repo.parent.parent in out.parents): raise ValueError('output must be new and outside inputs and repository')
    glb=verify(root/'source/prepared/collision-review/shopping-mall-collision.glb',SOURCE)
    manifest=verify(root/'output/GE02-Door-Manifest.json',MANIFEST)
    leaf_file=verify(root/'output/GE02-Hinged-Leaf-Collision.json',LEAF)
    static=verify(root/'output/Mall-Static-Without-GE02-Leaf.bin',STATIC)
    original=verify(root/'source/prepared/models/world/shopping-mall/shopping-mall-colliders.v1.bin',ORIGINAL)
    mf=json.loads(manifest.read_text()); leaf=json.loads(leaf_file.read_text()); hinge=np.array(mf['frame']['hinge']);
    source_count=0; source_nodes=0; groups={}; records=[]; leaf_tris=None
    lo=np.array([-.5,-.35,37.5]); hi=np.array([22.,6.1,51.]);
    for i,n,v,f in read_glb(glb):
        source_count+=len(f); source_nodes+=1; t=v[f];
        if i==mf['selectors']['originalCollisionPiece']:
            if len(t)!=24 or n['extras']['sourceNode']!=leaf['sourceNode']: raise ValueError('unexpected original leaf')
            leaf_tris=t; continue
        sel=np.all(t.max(axis=1)>=lo,axis=1)&np.all(t.min(axis=1)<=hi,axis=1); t=t[sel]
        if not len(t): continue
        role=n['extras']['collisionRole']; group='GE02' if i==88 else role
        groups.setdefault(group,[]).append(t); records.append({'sourcePiece':i,'name':n['name'],'role':role,'selectedTriangles':len(t)})
    if source_count!=439553 or source_nodes!=759 or leaf_tris is None: raise ValueError('source census mismatch')
    # The candidate leaf is expressed relative to its hinge. Verify exact world triangles,
    # ignoring face order and float roundoff, before rendering either endpoint.
    v=np.array(leaf['vertices'],dtype=float); f=np.array(leaf['indices'],dtype=int).reshape(-1,3); closed=(v+hinge)[f]
    if canonical(closed)!=canonical(leaf_tris): raise ValueError('leaf source parity failed')
    verify_static_partition(original,static,mf,closed)
    theta=mf['frame']['openAngleRadians']; c,s=np.cos(theta),np.sin(theta); rot=np.array([[c,0,s],[0,1,0],[-s,0,c]]); opened=(v@rot.T+hinge)[f]
    out.mkdir(parents=True); colors={'floor':(.58,.63,.68),'roof':(.79,.80,.82),'walls':(.77,.79,.82),'GE02':(.16,.40,.36),'leaf':(.92,.57,.17)}
    captures={}
    views=[('gallery-closed',closed,(3.8,1.65,43.4),(8.15,1.55,44.1),False),('gallery-open',opened,(3.8,1.65,43.4),(8.15,1.55,44.1),False),('threshold-open',opened,(6.3,1.62,45.95),(11.0,1.4,46.7),False),('cutaway-open',opened,(-4.,14.,33.),(11.,1.2,44.),True)]
    for name,door,eye,target,cut in views:
        ren=vtk.vtkRenderer(); ren.SetBackground(.14,.17,.21); win=vtk.vtkRenderWindow(); win.SetOffScreenRendering(1); win.SetSize(1200,900); win.AddRenderer(ren)
        for key,parts in groups.items():
            t=np.concatenate(parts); # Crop whole triangles by visual clipping planes only.
            if cut: t=t[t[:,:,1].max(axis=1)<=4.2]
            if len(t):
                ac=actor(t,colors.get(key,colors['walls']));
                for axis in range(3):
                    for sign,bound in [(1,lo[axis]),(-1,hi[axis])]:
                        normal=[0,0,0]; normal[axis]=sign; origin=[0,0,0]; origin[axis]=bound; pl=vtk.vtkPlane(); pl.SetNormal(*normal); pl.SetOrigin(*origin); ac.GetMapper().AddClippingPlane(pl)
                ren.AddActor(ac)
        ren.AddActor(actor(door,colors['leaf'])); cam=ren.GetActiveCamera(); cam.SetPosition(*eye); cam.SetFocalPoint(*target); cam.SetViewUp(0,1,0); cam.SetViewAngle(65 if not cut else 48); cam.SetClippingRange(.03,70); win.Render()
        img=vtk.vtkWindowToImageFilter(); img.SetInput(win); img.Update(); writer=vtk.vtkPNGWriter(); file=out/(name+'.png'); writer.SetFileName(str(file)); writer.SetInputConnection(img.GetOutputPort()); writer.Write(); win.Finalize(); captures[file.name]={'sha256':sha(file),'eye':eye,'target':target,'cutaway':cut}
    receipt={'evidenceClass':'offline collision geometry render','nativeAccepted':False,'active':False,'deployedRevision':None,'sourceGlbSha256':SOURCE,'sourceManifestSha256':MANIFEST,'leafSha256':LEAF,'staticReplacementSha256':STATIC,'originalRegisteredSha256':ORIGINAL,'registeredStaticPartitionExact':True,'sourcePieces':source_nodes,'sourceTriangles':source_count,'removedOriginalLeafTriangles':24,'candidateLeafTriangles':len(closed),'leafWorldTriangleParityAt0.1mm':True,'cropBounds':[lo.tolist(),hi.tolist()],'selectedPieces':len(records),'selectedStaticTriangles':sum(x['selectedTriangles'] for x in records),'pieces':records,'renderer':vtk.vtkVersion.GetVTKVersion(),'captures':captures,'limitations':['Flat collision proxy, not textured shared visual shell or renovated shop.','Crop and cutaway are review-only.','No walking, performance, activation or staging evidence.']}
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n'); print(json.dumps({k:v for k,v in receipt.items() if k!='pieces'},indent=2))
if __name__=='__main__': main()
