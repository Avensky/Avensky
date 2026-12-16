import importlib.util
from pathlib import Path
import unittest

import numpy as np

spec = importlib.util.spec_from_file_location("review_elevation", Path(__file__).with_name("review-south-bay-elevation.py"))
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)


class ReviewTest(unittest.TestCase):
    def test_frame_keeps_xz_and_real_slopes(self):
        f = review.Frame({"origin": [-117.163, 32.716], "horizontalScale": .125, "verticalScale": .28})
        coords = np.array([[-117.163, 32.716], [-117.15, 32.69]])
        self.assertTrue(np.allclose(f.unproject(f.project(coords)), coords))
        self.assertEqual(f.vertical, f.horizontal)
        self.assertAlmostEqual(f.original_vertical / f.vertical, 2.24)
        self.assertLess(f.project([-117.163, 32.72])[1], 0)

    def test_dem_pixel_center_bilinear_and_no_data(self):
        t = review.Terrain.__new__(review.Terrain)
        t.geometry = [10, 1, 0, 20, 0, -1]
        t.values = np.array([[0, 2, 4], [4, 6, 8], [8, 10, 12]])
        t.valid = np.full((3,3), True)
        self.assertEqual(t.sample([10.5,19.5]), (0,[0,0]))
        self.assertEqual(t.sample([11,19]), (3,[0,0]))
        self.assertEqual(t.sample([10.2,19.5]), (None,None))
        t.valid[0,1] = False
        self.assertEqual(t.sample([11,19]), (None,[0,0]))

    def test_fit_respects_anchored_endpoints_and_limits(self):
        y = review.fit_profile([0, 5, 10], [0, .7, 0])
        self.assertIsNotNone(y)
        self.assertAlmostEqual(y[0], 0)
        self.assertAlmostEqual(y[-1], 0)
        self.assertLessEqual(np.max(np.abs(np.diff(y)/5)), .08+1e-10)
        self.assertLessEqual(np.max(np.abs(y-[0,.7,0])), .35+1e-10)

    def test_fit_rejects_unattainable_deck(self):
        self.assertIsNone(review.fit_profile([0, 5, 10], [0, 1.5, 0]))
        self.assertIsNone(review.fit_profile([0, 5], [0, .5]))
        self.assertIsNone(review.fit_profile([0, 0], [0, .1]))

    def test_sampling_preserves_endpoints_and_no_tiny_final_interval(self):
        points = review.sample_line([[0,0],[0,0],[10.1,0]])
        self.assertEqual(len(points),3)
        self.assertAlmostEqual(points[-1][0],10.1)
        self.assertTrue(np.allclose(points[-1][1], [10.1,0]))

    def test_ring_hole_and_boundary_detection(self):
        ring = np.array([[0,0],[10,0],[10,10],[0,10],[0,0]])
        self.assertTrue(review.inside_ring(np.array([5,5]),ring))
        self.assertFalse(review.inside_ring(np.array([11,5]),ring))

    def test_wet_terrain_never_receives_fitted_road_height(self):
        class StubTerrain:
            msl=.765
            mhw=1.388
            def sample(self, lonlat):
                # Return unrealistically low regardless of sample location.
                return .9, [10,20]
        class StubWater:
            def blocked(self, p):
                return None
        f=review.Frame({"origin":[-117.163,32.716],"horizontalScale":.125,"verticalScale":.28})
        p=review.profile("wet",[[0,0],[20,0]],StubTerrain(),f,StubWater())
        self.assertEqual(p["summary"]["screenedLandCount"],0)
        self.assertEqual(p["summary"]["gradeFitRuns"],[])
        self.assertTrue(all("inferredNearGradeY" not in r for r in p["stations"]))
        self.assertTrue(all(r["status"]=="below-local-high-water; not bathymetry" for r in p["stations"]))


if __name__ == "__main__":
    unittest.main()
