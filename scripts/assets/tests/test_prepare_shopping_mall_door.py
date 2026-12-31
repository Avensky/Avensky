"""Source-safe checks for the private GE02 recipe; no vendor payloads included.

Override GE02_PREPARATION_SCRIPT / GE02_DECODER_SCRIPT when reviewing a private
candidate. In the repository the defaults are the sibling assets scripts.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

import numpy as np

ASSETS = Path(__file__).resolve().parents[1]
PREP = Path(os.environ.get('GE02_PREPARATION_SCRIPT', ASSETS/'prepare_shopping_mall_door.py'))
DECODE = Path(os.environ.get('GE02_DECODER_SCRIPT', ASSETS/'decode_shopping_mall_door.mjs'))
spec=importlib.util.spec_from_file_location('door_recipe', PREP)
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)

class GeometryTests(unittest.TestCase):
    def test_print_partition_preserves_affine_uvs_and_area(self):
        # An authored synthetic two-triangle sign on X=2; UVs are a known affine field.
        xyz=np.array([[2.,0.,0.],[2.,0.,5.],[2.,4.,5.],[2.,4.,0.]])
        normal=np.tile([1.,0.,0.],(4,1));uv=np.column_stack([xyz[:,2]/5,xyz[:,1]/4])
        values=np.column_stack([xyz,normal,uv]);triangles=values[[[0,1,2],[0,2,3]]]
        rect={'yMin':.5,'yMax':2.5,'zMin':1.,'zMax':3.}
        outside,inside=recipe.partition_rect(triangles,rect)
        self.assertAlmostEqual(recipe.yz_area(inside),4.,places=11)
        self.assertAlmostEqual(recipe.yz_area(outside),16.,places=11)
        self.assertAlmostEqual(recipe.yz_area(inside)+recipe.yz_area(outside),20.,places=11)
        for tri in inside+outside:
            np.testing.assert_allclose(tri[:,6],tri[:,2]/5,atol=1e-12,rtol=0)
            np.testing.assert_allclose(tri[:,7],tri[:,1]/4,atol=1e-12,rtol=0)
            np.testing.assert_allclose(tri[:,3:6],normal[:3],atol=1e-12,rtol=0)
        # The two-sided partition must not leave an opaque triangle over the cutout.
        for tri in outside:
            center=tri[:,:3].mean(0)
            self.assertFalse(.5+1e-10<center[1]<2.5-1e-10 and 1.+1e-10<center[2]<3.-1e-10)

    def test_connected_components_join_duplicate_position_vertices_only(self):
        v=np.array([[0,0,0],[1,0,0],[0,1,0],[1,0,0],[1,1,0],[0,1,0],
                    [0,0,.02],[1,0,.02],[0,1,.02]],dtype=float)
        t=np.array([[0,1,2],[3,4,5],[6,7,8]])
        self.assertEqual(sorted(sorted(x) for x in recipe.components(v,t)),[[0,1],[2]])

    def test_degenerate_clipped_faces_are_not_written(self):
        flat=[np.array([0.,0.,0.,0.,1.,0.,0.,0.]),np.array([0.,1.,0.,0.,1.,0.,0.,1.]),np.array([0.,2.,0.,0.,1.,0.,0.,2.])]
        self.assertEqual(recipe.triangulate(flat),[])

    def test_require_still_rejects_in_optimized_python(self):
        code='import importlib.util; s=importlib.util.spec_from_file_location("recipe",'+repr(str(PREP))+');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);m.require(False,"deliberate invariant failure")'
        run=subprocess.run([sys.executable,'-O','-c',code],capture_output=True,text=True)
        self.assertNotEqual(run.returncode,0)
        self.assertIn('deliberate invariant failure',run.stderr)

class FailureSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.prepared=self.root/'prepared';self.prepared.mkdir()
        self.decoded=self.root/'decoded';self.decoded.mkdir()
        self.out=self.root/'output'
        self.files={
            'VISUAL_SHA':('models/world/shopping-mall/unit-ge02.v1.glb',b'synthetic visual fixture'),
            'COLLISION_SHA':('models/world/shopping-mall/shopping-mall-colliders.v1.bin',b'synthetic collision fixture'),
            'COLLISION_MANIFEST_SHA':('collision-review/mall-collision-manifest.json',b'synthetic hinge metadata fixture'),
            'COLLISION_REVIEW_GLB_SHA':('collision-review/shopping-mall-collision.glb',b'synthetic piece geometry fixture'),
        }
        for name,data in self.files.values():
            p=self.prepared/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
    def tearDown(self):self.temp.cleanup()
    def args(self,out=None):return ['--prepared',str(self.prepared),'--decoded',str(self.decoded),'--output',str(out or self.out)]
    def run_prep(self,out=None,optimized=False):
        return subprocess.run([sys.executable,*(['-O'] if optimized else []),str(PREP),*self.args(out)],capture_output=True,text=True)
    def run_decoder(self,out=None):
        if not shutil.which('node'):self.skipTest('Node is required for decoder path tests')
        return subprocess.run(['node',str(DECODE),'--prepared',str(self.prepared),'--output',str(out or self.out),'--node-modules-owner',str(self.root)],capture_output=True,text=True)
    def test_nonempty_candidate_is_never_overwritten(self):
        self.out.mkdir();sentinel=self.out/'keep.txt';sentinel.write_text('existing candidate')
        for optimized in [False,True]:
            run=self.run_prep(optimized=optimized)
            self.assertNotEqual(run.returncode,0);self.assertIn('never overwritten',run.stderr)
            self.assertEqual(sentinel.read_text(),'existing candidate')
        run=self.run_decoder();self.assertNotEqual(run.returncode,0);self.assertIn('overwritten',run.stderr)
        self.assertEqual(list(self.out.iterdir()),[sentinel])
    def test_python_output_cannot_alias_either_input(self):
        for base in [self.prepared,self.decoded]:
            for path in [base,base/'new-output']:
                run=self.run_prep(path);self.assertNotEqual(run.returncode,0);self.assertIn('outside both immutable input',run.stderr)
                self.assertFalse((base/'new-output').exists())
    def test_decoder_output_cannot_be_inside_input(self):
        run=self.run_decoder(self.prepared/'new-output')
        self.assertNotEqual(run.returncode,0);self.assertIn('immutable prepared input',run.stderr)
        self.assertFalse((self.prepared/'new-output').exists())
    def test_symlinked_empty_output_does_not_bypass_immutable_input(self):
        target=self.prepared/'empty';target.mkdir();link=self.root/'alias';link.symlink_to(target,target_is_directory=True)
        for run in [self.run_prep(link),self.run_decoder(link),self.run_decoder(link/'nested')]:
            self.assertNotEqual(run.returncode,0);self.assertIn('immutable',run.stderr)
        self.assertEqual(list(target.iterdir()),[])
    def test_four_source_bindings_are_enforced_under_optimized_python(self):
        # Earlier synthetic fields are explicitly bound inside this test process
        # so each later production gate is exercised without private input bytes.
        messages=['Original GE02 visual digest mismatch','Original full collision digest mismatch',
                  'Collision manifest digest mismatch','Collision review GLB digest mismatch']
        patches={}
        for (constant,(_,data)),message in zip(self.files.items(),messages):
            code=('import importlib.util,sys,json; s=importlib.util.spec_from_file_location("recipe",'+repr(str(PREP))+');'
                  'm=importlib.util.module_from_spec(s);s.loader.exec_module(m);'
                  '[setattr(m,k,v) for k,v in json.loads('+repr(json.dumps(patches))+').items()];'
                  'sys.argv='+repr([str(PREP),*self.args()])+';m.main()')
            run=subprocess.run([sys.executable,'-O','-c',code],capture_output=True,text=True)
            self.assertNotEqual(run.returncode,0);self.assertIn(message,run.stderr)
            self.assertFalse(self.out.exists(),'Invalid inputs must not create a partial candidate')
            patches[constant]=hashlib.sha256(data).hexdigest()
    def test_missing_source_files_do_not_create_output(self):
        (self.prepared/self.files['VISUAL_SHA'][0]).unlink()
        run=self.run_prep();self.assertNotEqual(run.returncode,0);self.assertFalse(self.out.exists())

if __name__=='__main__':unittest.main()
