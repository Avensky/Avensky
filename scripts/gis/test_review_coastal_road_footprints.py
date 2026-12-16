import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("footprints",Path(__file__).with_name("review-coastal-road-footprints.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class TestFootprints(unittest.TestCase):
    def setUp(self):
        self.coast={"activation":"inactive","domain":[-10,0,10,10],
                    "bands":[{"z0":0,"z1":10,"spans":[[-10,-2,-10,-2,"water"],[-2,2,-2,2,"land"],[2,10,2,10,"water"]]}]}
    def test_wide_road_hits_water_even_if_center_is_land(self):
        result=m.screen(m.classifier(self.coast),[[(0,0),(0,10)]],6)
        self.assertEqual(result["center_land"],10)
        self.assertEqual(result["outer_water"],20)
        self.assertEqual(result["either_outer_not_land"],10)
    def test_narrow_road_stays_on_land(self):
        result=m.screen(m.classifier(self.coast),[[(0,0),(0,10)]],2)
        self.assertEqual(result["outer_land"],20)
        self.assertEqual(result["either_outer_not_land"],0)
    def test_stations_are_independent_of_vertex_density(self):
        a=list(m.sample([(0,0),(0,10)]))
        b=list(m.sample([(0,0),(0,.1),(0,2.9),(0,10)]))
        self.assertEqual(len(a),len(b))
        for a1,b1 in zip(a,b):
            for x,y in zip(a1,b1):
                self.assertAlmostEqual(x,y)
    def test_invalid_band_and_gap_fail(self):
        self.coast["bands"][0]["z0"]=1
        with self.assertRaises(ValueError):m.classifier(self.coast)
        with self.assertRaisesRegex(ValueError,"not source-contiguous"):
            m.connected_circuit({"activation":"inactive","circuit":[{"from":[1,1],"to":[2,1],"points":[[0,0],[0,1]]}]})

if __name__=="__main__":
    unittest.main()
