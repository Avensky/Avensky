import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import tempfile

import numpy as np
from shapely.geometry import LineString, Polygon, box

spec = importlib.util.spec_from_file_location(
    "i805_crossings", Path(__file__).with_name("review-i805-sr54-structure-crossings.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Tests(unittest.TestCase):
    def test_shared_index_edge_requires_true_adjacency_and_west_east_order(self):
        west, east = box(-100, -100, 0, 100), box(0, -100, 100, 100)
        self.assertEqual(m.vertical_seam(west, east), (0, -100, 100))
        for bad in (box(.01, -100, 100, 100), box(-.01, -100, 100, 100),
                    box(0, 100, 100, 200), box(-100, 100, 0, 200),
                    Polygon([(0, -100), (100, -80), (100, 100), (0, 100)])):
            with self.subTest(bad=bad.wkt), self.assertRaises(ValueError):
                m.vertical_seam(west, bad)
        with self.assertRaises(ValueError):
            m.vertical_seam(east, west)

    def test_seam_strip_requires_entire_bin_in_single_probe(self):
        seam = (0., -200., 200.)
        keys = m.complete_seam_bins(np.array([[0., 0.]]), seam)
        self.assertEqual(len(keys), 98)
        self.assertIn(-49, keys)
        self.assertIn(48, keys)
        self.assertNotIn(-50, keys)
        self.assertNotIn(49, keys)
        self.assertEqual(len(m.complete_seam_bins(np.array([[101., 0.]]), seam)), 0)
        np.testing.assert_array_equal(keys, m.complete_seam_bins(np.array([[0., 0.], [0., 0.]]), seam))

    def test_spatial_coincidence_is_not_pulse_identity_and_preserves_levels(self):
        west = np.array([[-.01, .02, 4], [-.01, .02, 4],
                         [0, 0, 4], [0, 0, 12]])
        east = np.array([[0, 0, 4], [0, 0, 5], [1, 2, 3], [1, 2, 3]])
        combined, r = m.combine_observations(west, east)
        self.assertEqual(r["rawInWest"], 4)
        self.assertEqual(r["rawInEast"], 4)
        self.assertEqual(r["withinWestRepeatedXYZ"], 1)
        self.assertEqual(r["withinEastRepeatedXYZ"], 1)
        self.assertEqual(r["distinctXYZPresentInBoth"], 1)
        self.assertEqual(r["distinctXYPresentInBoth"], 1)
        self.assertEqual(r["sharedXYWithDifferentZSets"], 1)
        self.assertEqual(r["distinctXYZInUnion"], 5)
        self.assertTrue(r["spatialCoincidenceNotPulseIdentity"])
        self.assertEqual(sorted(combined[(combined[:, :2] == 0).all(axis=1), 2]), [4, 5, 12])

    def test_native_grid_not_scaled_and_invalid_quantization_held(self):
        data = np.array([[492999.99, 3613000.01, -0.01]])
        np.testing.assert_array_equal(m.quantized(data), [[49299999, 361300001, -1]])
        for bad in ([[0, 0, .001]], [[0, 0, np.nan]], [[0, 0]]):
            with self.assertRaises(ValueError):
                m.quantized(np.array(bad))

    def test_seam_bins_exclude_wrong_side_and_outside_strip(self):
        seam = (-1e-10, -10., 10.)  # index reproject roundoff only
        west = np.array([[-2, 0, 4], [-1, 0, 6], [-1, 0, 6], [0, 0, 100],
                         [-2.01, 0, 200], [-1, 2, 5], [-1, 9, 50]])
        east = np.array([[0, 0, 8], [1.99, 0, 12], [2, 0, 500], [-1, 0, 500],
                         [1, 4, 9], [1, 9, 50]])
        r = m.seam_observations(west, east, seam, np.array([0, 1, 2, 3]))
        self.assertEqual(r["fullyInsideProbeBins"], 4)
        self.assertEqual(r["pairedBins"], 1)
        self.assertEqual(r["westOnlyBins"], 1)
        self.assertEqual(r["eastOnlyBins"], 1)
        self.assertEqual(r["neitherBins"], 1)
        self.assertEqual(r["westSpatialSamplesInBins"], 3)
        self.assertEqual(r["eastSpatialSamplesInBins"], 3)
        self.assertEqual(r["eastMinusWestBinMedianNAVD88RealM"], [5]*5)
        self.assertEqual(r["pairedBinCombinedSpanRealM"], [8]*5)
        self.assertTrue(r["sampleDifferencesNotExactSeamMismatchOrClearance"])

    def test_same_xy_same_distinct_height_sets_are_not_conflicting(self):
        a = np.array([[0, 0, 4], [0, 0, 8], [0, 0, 8], [1, 2, 9]])
        b = np.array([[0, 0, 8], [0, 0, 4]])
        _, r = m.combine_observations(a, b)
        self.assertEqual(r["distinctXYZPresentInBoth"], 2)
        self.assertEqual(r["distinctXYPresentInBoth"], 1)
        self.assertEqual(r["sharedXYWithDifferentZSets"], 0)

    def test_actual_laz_decoder_counts_flags_and_preserves_local_cross_index_returns(self):
        import laspy
        import pyproj
        header = laspy.LasHeader(point_format=6, version="1.4")
        header.scales = np.array([.01, .01, .01])
        header.offsets = np.zeros(3)
        header.add_crs(pyproj.CRS.from_user_input("EPSG:6340+5703"))
        las = laspy.LasData(header)
        las.x = [-1, -2, -3, -4, 1, -5, -6, 120]
        las.y = [0, 1, 2, 3, 4, 5, 6, 0]
        las.z = [2, 3, 9, 4, 11, 1, 4, 12]
        las.classification = [2, 17, 17, 9, 17, 1, 9, 2]
        las.withheld = [0, 1, 0, 0, 0, 0, 0, 0]
        las.synthetic = [0, 0, 1, 0, 0, 0, 0, 0]
        las.overlap = [0, 0, 0, 0, 1, 0, 0, 0]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/"synthetic.laz"
            las.write(path)
            r, points, actual, coverage, owned = m.read_tile(
                path, box(-100, -100, 0, 100), np.array([[0., 0.]]))
        self.assertEqual(r["header"]["pointCount"], 8)
        self.assertEqual(r["allClassCounts"], {1: 1, 2: 2, 9: 2, 17: 3})
        self.assertEqual(r["withheld"], {17: 1})
        self.assertEqual(r["synthetic"], {17: 1})
        self.assertEqual(r["overlapFlagCount"], 1)
        self.assertEqual(r["localGoodReturns"], 5)
        self.assertEqual(r["localGoodOutsideNominalTileIndex"], 1)
        self.assertEqual([len(points[k]) for k in m.CLASSES], [1, 2, 1])
        self.assertEqual(points[17][0, 2], 11)
        self.assertEqual(coverage-owned, {(0, 0)})
        self.assertTrue(actual.is_valid)

    def test_flowline_without_polygon_is_not_water_surface(self):
        h = SimpleNamespace(primary=Polygon(), legacy_marsh=Polygon(),
                            legacy_nonmarsh=Polygon(),
                            primary_flow=LineString([(0, 1), (5, 1)]),
                            legacy_flow=LineString([(0, 1.01), (5, 1.01)]))
        r = m.hydro_local_receipt(h, box(1, 0, 4, 3))
        self.assertEqual(r["primaryPolygonAreaGameM2"], 0)
        self.assertEqual(r["legacyNonmarshAreaGameM2"], 0)
        self.assertEqual(r["primaryFlowlineLengthGameM"], 3)
        self.assertEqual(r["legacyFlowlineLengthGameM"], 3)
        self.assertTrue(r["noWaterWidthDepthOrStageInferredFromFlowline"])

    def test_no_paired_samples_is_not_zero_elevation(self):
        empty = np.empty((0, 3))
        r = m.seam_observations(empty, empty, (0, -4, 4), np.array([-1, 0]))
        self.assertEqual(r["neitherBins"], 2)
        self.assertIsNone(r["eastMinusWestBinMedianNAVD88RealM"])
        self.assertIsNone(r["pairedBinCombinedSpanRealM"])
        p, c = m.combine_observations(empty, empty)
        self.assertEqual(p.shape, (0, 3))
        self.assertEqual(c["distinctXYZInUnion"], 0)
        self.assertEqual(c["sharedXYWithDifferentZSets"], 0)


if __name__ == "__main__":
    unittest.main()
