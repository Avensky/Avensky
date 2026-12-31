#!/usr/bin/env python3
"""Synthetic fixture exercising the append-only private plate fitter."""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("plates",Path(__file__).with_name("prepare-player-plate-surfaces.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class TestPlates(unittest.TestCase):
    def test_append_and_reject_invalid_review(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/"source.glb"; out=root/"candidate.glb"
            review=root/"review.json"; receipt=root/"receipt.json"
            binary=struct.pack("<9f",0,0,0,1,0,0,0,0,1)
            d={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0,1]}],
               "nodes":[{"mesh":0,"translation":[0,1,0]},{"mesh":0,"translation":[0,-1,0]}],
               "meshes":[{"primitives":[{"attributes":{"POSITION":0},"material":0}]}],
               "materials":[{"name":"Original"}],"buffers":[{"byteLength":len(binary)}],
               "bufferViews":[{"buffer":0,"byteLength":len(binary)}],
               "accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3"}]}
            sha=m.glb.write(source,d,binary)
            receipt.write_text(json.dumps({"candidateSha256":sha,"sourceSha256":"reviewed",
                                           "nodeTransformsUnchanged":True,"originalBinaryUnchanged":True}))
            plates=[{"side":side,"node":i,"center_donor_xyz":[0,y,0],"width_m":.30,"height_m":.15,
                    "sample_count":325,"min_backing_gap_mm":1,"max_backing_gap_mm":3,
                    "max_obstruction_mm":0,"profile_cols":9,"profile_rows":5,
                    "profile_donor_y_m":[[y]*9 for _ in range(5)]}
                    for i,(side,y) in enumerate([("front",1.002),("rear",-1.002)])]
            def save():review.write_text(json.dumps({"source_sha256":"reviewed","coordinate_system":"donor-local","plates":plates}))
            save(); result=m.prepare(source,review,receipt,out)
            after,data,digest=m.glb.read(out)
            self.assertEqual(result["candidateSha256"],digest)
            self.assertEqual(result["triangles"],128)
            self.assertEqual(data[:len(binary)],binary)
            self.assertEqual(after["meshes"][0],d["meshes"][0])
            for i,side in enumerate(["front","rear"]):
                child=after["nodes"][after["nodes"][i]["children"][0]]
                self.assertEqual(child["name"],"AvenskyPlayerPlate:"+side)
                self.assertEqual(after["nodes"][i]["translation"],d["nodes"][i]["translation"])
            plates[0]["max_obstruction_mm"]=1;save()
            with self.assertRaises(AssertionError):m.prepare(source,review,receipt,out)
            plates[0]["max_obstruction_mm"]=0;plates[1]["side"]="front";save()
            with self.assertRaises(AssertionError):m.prepare(source,review,receipt,out)

if __name__=="__main__":unittest.main()
