#!/usr/bin/env python3
"""Root-frame regression on a synthetic GLB."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
spec=importlib.util.spec_from_file_location("rig",Path(__file__).with_name("prepare-ambulance-driving-rig.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class TestDrivingRig(unittest.TestCase):
    def test_root_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp);s=p/"s.glb";out=p/"o.glb";r=p/"r.json"
            b=b"ABCD";d={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
                "nodes":[{"name":"wheel","translation":[1,2,3],"children":[1]},{"name":"door"}],
                "buffers":[{"byteLength":len(b)}]}
            sha=m.g.write(s,d,b);r.write_text(json.dumps({"candidateSha256":sha,"nodeTransformsUnchanged":True}))
            receipt=m.prepare(s,r,out);after,data,_=m.g.read(out)
            self.assertEqual(after["nodes"][:-1],d["nodes"])
            self.assertEqual(after["nodes"][-1]["children"],[0])
            self.assertEqual(after["scenes"][0]["nodes"],[2])
            self.assertEqual(data,b)
            self.assertEqual(receipt["rootLiftM"],1.403)
            r.write_text(json.dumps({"candidateSha256":"wrong","nodeTransformsUnchanged":True}))
            with self.assertRaises(AssertionError):m.prepare(s,r,out)
if __name__=="__main__":unittest.main()
