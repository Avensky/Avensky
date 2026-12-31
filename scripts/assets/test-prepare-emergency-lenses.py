#!/usr/bin/env python3
"""Tiny synthetic fixture, never a commercial source model."""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("prepare",Path(__file__).with_name("prepare-emergency-lenses.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class TestSplit(unittest.TestCase):
    def test_exact_partition_and_rejections(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);source=root/"source.glb";out=root/"out.glb";report=root/"report.json"
            vertices=struct.pack("<"+"f"*36,*([0.]*36))
            triangles=struct.pack("<"+"H"*12,*range(12))
            binary=vertices+triangles
            d={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
               "nodes":[{"mesh":0,"translation":[1,2,3]}],
               "meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1,"material":0}]}],
               "materials":[{"name":"Unchanged"}],"buffers":[{"byteLength":len(binary)}],
               "bufferViews":[{"buffer":0,"byteLength":len(vertices)},{"buffer":0,"byteOffset":len(vertices),"byteLength":len(triangles)}],
               "accessors":[{"bufferView":0,"componentType":5126,"count":12,"type":"VEC3"},{"bufferView":1,"componentType":5123,"count":12,"type":"SCALAR"}]}
            sha=m.write(source,d,binary)
            roles=[{"node":0,"primitive":0,"material":0,"vertexCount":12,"indexCount":12,"role":"emergency-red-fixture","side":side,"triangles":[i]}
                   for i,side in enumerate(["negative-x","positive-x","center"])]
            def save():report.write_text(json.dumps({"source_sha256":sha,"roles":roles}))
            save();receipt=m.prepare(source,report,out)
            result, data, digest=m.read(out)
            self.assertEqual(receipt["lensTriangles"],3)
            self.assertEqual(digest,receipt["candidateSha256"])
            self.assertEqual(result["nodes"],d["nodes"])
            self.assertEqual(result["materials"][0],d["materials"][0])
            self.assertEqual(data[:len(binary)],binary)
            values=[]
            for p in result["meshes"][0]["primitives"]:
                a=result["accessors"][p["indices"]];view=result["bufferViews"][a["bufferView"]]
                values.extend(struct.unpack_from("<"+"H"*a["count"],data,view["byteOffset"]))
            self.assertEqual(sorted(values),list(range(12)))
            roles.append({**roles[0],"role":"rear-brake"})
            save()
            with self.assertRaisesRegex(AssertionError,"ordinary lighting overlap"):m.prepare(source,report,out)
            roles.pop();roles[1]["triangles"]=[0];save()
            with self.assertRaisesRegex(AssertionError,"overlapping emergency lenses"):m.prepare(source,report,out)

if __name__=="__main__":unittest.main()
