#!/usr/bin/env python3
"""Synthetic exact-role and original badge fixture; no commercial geometry."""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
m=load("prepare-ambulance-road-lamps")
brand=load("prepare-ambulance-brand")
class TestRoad(unittest.TestCase):
    def test_exact_roles_and_brand(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp);src=p/"source.glb";out=p/"out.glb";new=p/"new.glb"
            b=struct.pack("<9f3H",0,0,0,1,0,0,0,0,1,0,1,2)+b"\0\0"
            d={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
               "nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1,"material":i} for i in range(8)]}],
               "materials":[{"name":str(i)} for i in range(8)],"buffers":[{"byteLength":len(b)}],
               "bufferViews":[{"buffer":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":6}],
               "accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3"},{"bufferView":1,"componentType":5123,"count":3,"type":"SCALAR"}]}
            sha=m.g.write(src,d,b)
            roles=[{"node":0,"material":i,"indexCount":3,"vertexCount":3,"role":role,"side":side,"triangles":[0]}
                   for i,(role,side) in enumerate((role,side) for role in ("headlamp-upper-clear","front-indicator","rear-tail-brake-candidate") for side in ("negative-x","positive-x"))]
            review=p/"review.json";lens=p/"lens.json";plate=p/"plate.json"
            review.write_text(json.dumps({"source_sha256":"base","roles":roles}))
            lens.write_text(json.dumps({"sourceSha256":"base","candidateSha256":"lens","nodeTransformsUnchanged":True}))
            plate.write_text(json.dumps({"sourceSha256":"lens","candidateSha256":sha,"nodeTransformsUnchanged":True,"sourceMeshesUnchanged":True}))
            result=m.prepare(src,review,lens,plate,out)
            self.assertEqual(result["roadTriangles"],6)
            after,data,digest=m.g.read(out);self.assertEqual(after["nodes"],d["nodes"]);self.assertEqual(data[:len(b)],b)
            self.assertEqual(len([x for x in after["materials"] if x["name"].startswith("AvenskyRoadLamp:")]),6)
            badge=p/"badge.json";badge.write_text(json.dumps({"sourceSha256":digest,"node":0,"badgePrimitives":[{"material":i,"indexCount":3,"vertexCount":3} for i in (6,7)],"center":[0,0,0],"size":[.224,.084]}))
            r=brand.prepare(out,badge,new);self.assertEqual(r["removedBadgePrimitives"],2)
            final,data2,_=m.g.read(new);self.assertEqual(data2[:len(data)],data)
            self.assertEqual(final["nodes"],d["nodes"])
            self.assertEqual([x["name"] for x in final["materials"][-2:]],["AvenskyGrillePlaque","AvenskyGrilleMark"])
            roles[0]["triangles"]=[0,0];review.write_text(json.dumps({"source_sha256":"base","roles":roles}))
            with self.assertRaises(AssertionError):m.prepare(src,review,lens,plate,out)
if __name__=="__main__":unittest.main()
