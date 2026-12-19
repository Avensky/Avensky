#!/usr/bin/env python3
"""Private offline regression. Usage: python verify_ge02_furnished_review.py EXTRACTED_PACKAGE."""
import hashlib, json, sys, tempfile
from pathlib import Path
import numpy as np
import prepare_ge02_shop as shop
import prepare_ge02_composite as signed
import prepare_ge02_furnished_review as review

EXPECTED={'GE02-Furnished-Static.v1.glb':'eea1474ff79b53dc85d93433cb7d11ca627342ca63ad0b464617d50951f825e6','GE02-Furnished-Closed-Review.glb':'9a077b9acd4afb589edb7eb7526450c557cc3d4cfde77310fcf0b8c8fd99bc4b','GE02-Furnished-Open-Review.glb':'6275456023520df35f91cc5af6efb6cc962947cefcf16ed343f7288b10a1238a'}

def run(root):
    root=root.resolve(); signed.checked(root/'validation/review_ge02.py','dff2e0430e345228569ab0c753b1bc078a5c787367ae3babc8160657dae309d3'); sys.path.insert(0,str(root/'validation'))
    from review_ge02 import Gltf
    controls=[]
    def reject(name,fn):
        try: fn()
        except ValueError: controls.append(name); return
        raise AssertionError('accepted '+name)
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp); s,f,c=p/'signed',p/'furnished',p/'combined'; signed.run(root,s); shop.run(root,f,s); review.run(s,f,c)
        shop.run(root,p/'furnished-repeat',s); review.run(s,p/'furnished-repeat',p/'combined-repeat')
        for name in EXPECTED: assert (c/name).read_bytes()==(p/'combined-repeat'/name).read_bytes()
        rows=[]
        for name,digest in EXPECTED.items():
            raw=signed.checked(c/name,digest); old=Gltf(s/name.replace('GE02-Furnished-','GE02-')).primitives(); new=Gltf(c/name).primitives()
            assert len(new)-len(old)==91 and sum(len(q['triangles']) for q in new)-sum(len(q['triangles']) for q in old)==1092
            assert all(np.array_equal(a['triangles'],b['triangles']) for a,b in zip(old,new))
            rows.append({'file':name,'sha256':digest,'triangles':sum(len(q['triangles']) for q in new),'addedNodes':91})
        interior=(f/'GE02-Original-Furnishings.glb').read_bytes(); doc,buf=signed.decode(interior); parts,proxies=shop.recipe(); assert len(proxies)==8
        pos=np.frombuffer(buf[:288],'<f4').reshape(-1,3); normals=np.frombuffer(buf[288:576],'<f4').reshape(-1,3); ix=np.frombuffer(buf[576:],'<u2').reshape(-1,3)
        assert np.all(np.einsum('ij,ij->i',np.cross(pos[ix[:,1]]-pos[ix[:,0]],pos[ix[:,2]]-pos[ix[:,0]]),normals[ix[:,0]])>0)
        by={q['id']:q for q in parts}; stock=[q for q in parts if '/stock-' in q['id']]; assert len(stock)==44
        for n in doc['nodes']:
            q=by[n['name']]; assert np.allclose(n['translation'],q['center']) and np.allclose(n['scale'],q['size'])
        def bounds(q):
            center=np.array(q['center']); half=np.array(q['size'])/2; return center-half,center+half
        for q in stock:
            prefix,role=q['id'].rsplit('/',1); lo,hi=bounds(q); sl,sh=bounds(by[prefix+'/tier-'+role.split('-')[1]])
            assert abs(lo[1]-sh[1])<1e-9 and all(lo[k]>=sl[k]-1e-9 and hi[k]<=sh[k]+1e-9 for k in (0,2))
            for other in stock:
                if q is other: continue
                ol,oh=bounds(other); assert not np.all(np.minimum(hi,oh)-np.maximum(lo,ol)>1e-9)
        reject('duplicate insertion',lambda:review.compose((c/'GE02-Furnished-Open-Review.glb').read_bytes(),interior))
        reject('output overwrite',lambda:shop.run(root,f,s)); reject('incorrect digest',lambda:shop.checked(f/'GE02-Original-Furnishings.glb','0'*64))
        routes=shop.ROUTES
        try:
            shop.ROUTES=routes+((11,40.5,12,41),); reject('reserved route intrusion',lambda:shop.run(root,p/'bad-route',s))
        finally: shop.ROUTES=routes
        return {'evidence':'offline private geometry regression; not runtime acceptance','models':rows,'stockSupportedAndNonoverlapping':44,'positiveWindingTriangles':len(ix),'controls':controls,'deterministic':True,'nativeAccepted':False}
if __name__=='__main__': print(json.dumps(run(Path(sys.argv[1])),indent=2))
