import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("review_silver_strand",Path(__file__).with_name("review-silver-strand.py"))
review=importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)

class ReviewTests(unittest.TestCase):
    def test_projection_keeps_same_uniform_scale_and_north_up(self):
        frame={"origin":[-117.163,32.716],"horizontalScale":.125}
        self.assertEqual(review.project(frame["origin"],frame),(0,0))
        east,north=review.project([-117.153,32.726],frame)
        self.assertGreater(east,0)
        self.assertLess(north,0)
        doubled={**frame,"horizontalScale":.25}
        self.assertEqual(review.project([-117.153,32.726],doubled),(east*2,north*2))

    def test_crossings_are_half_open_and_deduplicate(self):
        self.assertEqual(review.crossings([[(1,0),(2,10),(4,20)],[(2,10),(4,20)]],10),[2])
        self.assertEqual(review.crossings([[(1,0),(2,10),(4,20)]],20),[])
        self.assertEqual(review.crossings([[(4,20),(2,10),(1,0)]],10),[2])

    def test_ambiguous_branches_and_missing_source_are_not_fabricated(self):
        self.assertEqual(review.center([11,13]),12)
        self.assertIsNone(review.center([11,33]))
        self.assertIsNone(review.center([]))

    def test_connected_route_uses_only_source_edges_and_rejects_gap(self):
        result=review.connected_route([[(0,0),(0,10)],[(0,10),(0,20)],[(0,10),(7,15),(0,20)]])
        self.assertEqual(result["lengthM"],20)
        self.assertEqual(result["points"],[(0,0),(0,10),(0,20)])
        with self.assertRaisesRegex(ValueError,"Disconnected"):
            review.connected_route([[(0,0),(0,9)],[(0,10),(0,20)]])

    def test_compiled_authored_grid_uses_actual_center_stations(self):
        world={"authored_layout":{"objects":[{"id":"bay-strand-0","solid":True,"yaw":0,
              "position":[100,0,200],"size":[20,1,50],"terrain":{"traffic":"two-way","columns":2,
              "points":[[-.5,0,-.5],[.5,0,-.5],[-.25,0,.5],[.5,0,.5]]}}]}}
        self.assertEqual(review.authored_lines(world,r"bay-strand-\d+"), [[(100,175),(102.5,225)]])
        with self.assertRaises(ValueError):
            review.authored_lines(world,r"does-not-exist")

if __name__=="__main__":unittest.main()
