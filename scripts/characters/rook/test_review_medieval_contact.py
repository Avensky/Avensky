import unittest
import numpy as np
from review_medieval_contact import proximity, sample_points


class ContactReviewTests(unittest.TestCase):
    def test_near_threshold_counts_are_strict_and_units_are_metres(self):
        reference = np.array([[0., 0., 0.], [1., 0., 0.]], dtype=float)
        source = np.array([[.001, 0, 0], [.004, 0, 0], [.008, 0, 0],
                           [.020, 0, 0]], dtype=float)
        result = proximity(source, reference)
        self.assertEqual(result["near2mm"], 1)
        self.assertEqual(result["near5mm"], 2)
        self.assertEqual(result["near10mm"], 3)
        self.assertEqual(result["sourceSamples"], 4)
        self.assertAlmostEqual(result["minimumMm"], 1)

    def test_trial_can_decrease_proximity_without_proving_collision_free(self):
        companion = np.array([[0., 0., 0.], [0., .1, 0.], [0., .2, 0.]])
        before = np.array([[.003, 0, 0], [.004, .1, 0], [.021, .2, 0]])
        after = before + np.array([.016, 0, 0])
        old = proximity(before, companion)
        new = proximity(after, companion)
        self.assertGreater(old["near5mm"], new["near5mm"])
        self.assertGreater(new["minimumMm"], old["minimumMm"])
        self.assertEqual(new["near5mm"], 0)

    def test_sampling_is_reproducible(self):
        points = np.column_stack([np.arange(1000), np.zeros(1000), np.zeros(1000)])
        a = sample_points(points, 50)
        b = sample_points(points, 50)
        self.assertEqual(a.shape, (50, 3))
        self.assertTrue(np.array_equal(a, b))


if __name__ == "__main__":
    unittest.main()
