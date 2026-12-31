"""Run with python -m unittest test_strand_tiles from this directory."""
import csv
import tempfile
import unittest
from pathlib import Path

import numpy as np

from strand_tiles import FRAME, sha, validate
from strand_probe import Probe


class Tiles(unittest.TestCase):
    def test_frame(self):
        validate(FRAME)
        for key in FRAME:
            with self.assertRaises(ValueError):
                validate({k:v for k,v in FRAME.items() if k != key})
        for key in ("horizontalScale", "verticalScale", "metresPerUnit"):
            for bad in (0, .125, .28, 2, True, "1", None):
                with self.assertRaises(ValueError):
                    validate(dict(FRAME, **{key:bad}))

    def test_edges(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            path = root/"tiles.csv"
            with path.open("w") as f:
                writer = csv.writer(f)
                writer.writerow("id west north sha256 state".split())
                for x in range(6):
                    for y in range(2):
                        name = f"ss1-E{x*100}-N{-y*100}"
                        i,j = np.indices((200,200))
                        a = ((i+200*y)*2000+j+200*x).astype("<f4")
                        if x == 5:
                            a[5,5] = np.nan
                        raw = a.tobytes()
                        (root/(name+".f32")).write_bytes(raw)
                        writer.writerow([name,x*100,-y*100,sha(raw),"HOLD"])
            with self.assertRaises(ValueError):
                Probe(root,"other")
            pin = sha(path.read_bytes())
            p = Probe(root,pin)
            first = p.window(90,-90)
            self.assertEqual(first[-1,-1],400200)
            np.testing.assert_array_equal(first[:,-1],p.window(100,-90)[:,0])
            np.testing.assert_array_equal(first[-1],p.window(90,-100)[0])
            self.assertIsNone(p.window(500,0))
            self.assertIsNone(p.window(590,0))
            for x in range(6):
                p.window(100*x,-90)
            self.assertEqual(p.read.cache_info().currsize,8)
            np.testing.assert_array_equal(first,p.window(90,-90))
            (root/"ss1-E0-N0.f32").write_bytes(b"bad")
            with self.assertRaises(ValueError):
                Probe(root,pin).window(0,0)
