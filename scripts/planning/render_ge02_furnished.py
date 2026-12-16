#!/usr/bin/env python3
"""Offline VTK still review of frozen GE02 assets. No gameplay or PBR parity claim.
Run after restore_ge02_native_inputs.py; keep the output outside the repo.
"""
import hashlib, json, os, struct, sys, tempfile
from pathlib import Path
import numpy as np
import vtk

FILES = {
    'signed/GE02-Closed-Review.glb': 'f77492284b06b24a15830614c423c38f00d3583ed943a7275fe6d46fe45c6478',
    'signed/GE02-Open-Review.glb': '5d9656d2cafae3cca66e849270ba1be31138e618c250e6565659d4e8a05b2260',
    'furnished/GE02-Original-Furnishings.glb': '6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48',
}
CAMERAS = {
    'front': ((.8, 1.85, 44), (8.3, 1.7, 44)),
    'inside': ((18, 1.65, 46.9), (12, 1.2, 42.6)),
    'entry': ((9.25, 1.65, 46.8), (14, 1.2, 42.2)),
}

def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def decode(raw):
    magic, version, total, n, kind = struct.unpack_from('<4sIIII', raw)
    need((magic, version, total, kind) == (b'glTF', 2, len(raw), 0x4e4f534a), 'GLB header')
    d = json.loads(raw[20:20+n]); size, kind = struct.unpack_from('<II', raw, 20+n)
    b = raw[28+n:]
    need(kind == 0x004e4942 and size == len(b) and len(d['buffers']) == 1 and d['buffers'][0]['byteLength'] == size, 'GLB binary')
    need(all('uri' not in x for key in ('buffers', 'images') for x in d.get(key, [])), 'external URI')
    return d, b


def adapter(raw):
    """VTK lacks required KHR_mesh_quantization; decode normalized attributes only."""
    d, old = decode(raw); b = bytearray(old); changed = 0
    need(set(d.get('extensionsRequired', [])) <= {'KHR_mesh_quantization'}, 'unsupported required extension')
    attrs = {i for m in d['meshes'] for p in m['primitives'] for i in p['attributes'].values()}
    for i in sorted(attrs):
        a = d['accessors'][i]; typ = a['componentType']
        if typ == 5126:
            continue
        v = d['bufferViews'][a['bufferView']]; k = int(a['type'][-1])
        dt = np.dtype({5120:'i1',5121:'u1',5122:'<i2',5123:'<u2'}[typ])
        need(a.get('normalized') is True and 'sparse' not in a, 'unexpected quantized attribute')
        original = np.ndarray((a['count'], k), dtype=dt, buffer=old, offset=v.get('byteOffset',0)+a.get('byteOffset',0), strides=(v.get('byteStride',dt.itemsize*k),dt.itemsize))
        exact = np.maximum(original.astype(np.float64)/np.iinfo(dt).max, -1)
        arr = exact.astype('<f4')
        need(np.max(np.abs(arr-exact)) <= 6e-8, 'attribute roundoff')
        b.extend(b'\0'*(-len(b)%4)); off = len(b); b.extend(arr.tobytes())
        d['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':arr.nbytes,'target':34962})
        a.update(bufferView=len(d['bufferViews'])-1, componentType=5126)
        a.pop('byteOffset',None); a.pop('normalized',None)
        if 'min' in a:
            a.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())
        changed += 1
    for key in ('extensionsRequired','extensionsUsed'):
        if 'KHR_mesh_quantization' in d.get(key, []):
            d[key].remove('KHR_mesh_quantization')
    d['buffers'][0]['byteLength'] = len(b)
    s = json.dumps(d,separators=(',',':'),allow_nan=False).encode(); s += b' '*(-len(s)%4)
    output = struct.pack('<4sIIII',b'glTF',2,28+len(s)+len(b),len(s),0x4e4f534a)+s+struct.pack('<II',len(b),0x004e4942)+b
    need(bytes(b[:len(old)]) == old, 'original binary changed')
    return output, changed


def import_actors(path, ren):
    d, _ = decode(path.read_bytes()); expected = []
    def walk(i):
        node = d['nodes'][i]
        if 'mesh' in node:
            expected.extend(d['accessors'][p['indices']]['count']//3 for p in d['meshes'][node['mesh']]['primitives'])
        for child in node.get('children', []):
            walk(child)
    for i in d['scenes'][d['scene']]['nodes']:
        walk(i)
    iw = vtk.vtkRenderWindow(); iw.SetOffScreenRendering(1)
    imp = vtk.vtkGLTFImporter(); imp.SetFileName(str(path)); imp.SetRenderWindow(iw); imp.Update()
    aa = imp.GetRenderer().GetActors(); aa.InitTraversal(); actual = []
    for _ in range(aa.GetNumberOfItems()):
        actor = aa.GetNextActor(); actual.append(actor.GetMapper().GetInput().GetNumberOfCells()); ren.AddActor(actor)
    need(sorted(actual) == sorted(expected), 'primitive/triangle census differs')
    return (iw, imp), {'primitives':len(actual), 'triangles':sum(actual)}


def run(root, dest):
    root, dest = root.resolve(), dest.resolve()
    repo = Path(__file__).resolve().parents[2]
    need(not dest.exists() and dest.parent.is_dir() and repo not in dest.parents and dest != repo and dest not in repo.parents, 'fresh private output outside repository required')
    need(root != dest and root not in dest.parents and dest not in root.parents, 'input/output overlap')
    inputs = {}
    for name, digest in FILES.items():
        raw = (root/name).read_bytes(); need(sha(raw)==digest, 'input digest differs: '+name); inputs[name]=raw
    mask = os.umask(0o077)
    try:
        dest.mkdir(mode=0o700)
        receipt = {'evidenceClass':'offline-asset-render','renderer':'VTK '+vtk.vtkVersion.GetVTKVersion(), 'sourceSha256':FILES,'scriptSha256':sha(Path(__file__).read_bytes()),'resolution':[1200,900],'cameraVerticalFov':52,'states':{},'nativeAccepted':False,'deployedRevision':None,'limitations':['Quantized attributes decoded to float in temporary copies; original input hashes unchanged.','VTK material/lighting behavior is not Avensky Three.js PBR parity; extra review lights only.','No gallery, native collision, player, working lighting or runtime acceptance.']}
        with tempfile.TemporaryDirectory(dir=dest) as tmp:
            for state in ('Closed','Open'):
                ren=vtk.vtkRenderer(); win=vtk.vtkRenderWindow();win.SetOffScreenRendering(1);win.SetSize(1200,900);win.AddRenderer(ren)
                source=f'signed/GE02-{state}-Review.glb'; adapted, count=adapter(inputs[source]); path=Path(tmp)/'front.glb';path.write_bytes(adapted)
                interior=Path(tmp)/'interior.glb';interior.write_bytes(inputs['furnished/GE02-Original-Furnishings.glb'])
                keep1, storefront=import_actors(path,ren);keep2, furniture=import_actors(interior,ren)
                ren.SetBackground(.12,.14,.17);ren.AutomaticLightCreationOff()
                for pos,target,intensity in [((3,4.2,44),(8.1,1.1,45),2),((11,3,45.5),(8.1,1.1,46.7),1.2),((17,3.5,46),(13,1,42),2.2)]:
                    light=vtk.vtkLight();light.SetLightTypeToSceneLight();light.SetPosition(*pos);light.SetFocalPoint(*target);light.SetIntensity(intensity);ren.AddLight(light)
                cam=ren.GetActiveCamera();cam.SetViewUp(0,1,0);cam.SetViewAngle(52)
                row={'adapterSha256':sha(adapted),'convertedAttributes':count,'storefront':storefront,'furnishings':furniture,'bounds':list(ren.ComputeVisiblePropBounds()),'captures':{}}
                for label in (('front',) if state=='Closed' else CAMERAS):
                    eye,target=CAMERAS[label];cam.SetPosition(*eye);cam.SetFocalPoint(*target);cam.SetClippingRange(.04,80);win.Render()
                    f=vtk.vtkWindowToImageFilter();f.SetInput(win);f.Update();out=dest/f'{state.lower()}-{label}.png';writer=vtk.vtkPNGWriter();writer.SetFileName(str(out));writer.SetInputConnection(f.GetOutputPort());writer.Write()
                    row['captures'][out.name]={'sha256':sha(out.read_bytes()),'eye':eye,'target':target}
                receipt['states'][state]=row;win.Finalize()
        for name, digest in FILES.items():
            need(sha((root/name).read_bytes())==digest,'source modified')
        (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
        return receipt
    finally:
        os.umask(mask)


if __name__=='__main__':
    print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))
