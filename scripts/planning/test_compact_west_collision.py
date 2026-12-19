import copy, json, unittest
from pathlib import Path
from compact_west_collision import compact, read_glb, pack

class TestCompaction(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw=Path('final-a/collision.glb').read_bytes()
        cls.doc,cls.binary=read_glb(cls.raw)
    def test_reproducible_and_idempotent(self):
        a,r=compact(self.raw); b,_=compact(self.raw); c,_=compact(a)
        self.assertEqual(a,b); self.assertEqual(a,c)
        self.assertEqual(r['preservedNodes'],759); self.assertEqual(r['preservedTriangles'],439169)
    def reject(self, mutate):
        d=copy.deepcopy(self.doc); mutate(d)
        with self.assertRaises(ValueError): compact(pack(d,self.binary))
    def test_extension(self): self.reject(lambda d:d.update(extensionsUsed=['EXT_meshopt_compression']))
    def test_sparse(self): self.reject(lambda d:d['accessors'][0].update(sparse={}))
    def test_bad_reference(self): self.reject(lambda d:d['meshes'][0]['primitives'][0].update(indices=99999))
    def test_bad_view(self): self.reject(lambda d:d['bufferViews'][0].update(byteOffset=1))
    def test_bad_count(self): self.reject(lambda d:d['accessors'][0].update(count=9999))
    def test_unsupported_attributes(self): self.reject(lambda d:d['meshes'][0]['primitives'][0]['attributes'].update(NORMAL=0))
    def test_truncated(self):
        with self.assertRaises(ValueError): compact(self.raw[:-4])
    def test_index_overflow(self):
        v=self.doc['bufferViews'][self.doc['accessors'][self.doc['meshes'][0]['primitives'][0]['indices']]['bufferView']]; b=bytearray(self.binary); b[v['byteOffset']:v['byteOffset']+4]=b'\xff'*4
        with self.assertRaises(ValueError): compact(pack(self.doc,b))

if __name__=='__main__': unittest.main()
