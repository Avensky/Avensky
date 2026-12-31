import unittest

import numpy as np

from rook_rack_fit import Panels, collar


class FitTests(unittest.TestCase):
    def setUp(self):
        self.points = np.array([[.10, .90, .19], [.10, .69, -.06], [.10, .90, .19]])
        self.pose = np.tile(np.eye(4), (5, 1, 1))
        self.panels = Panels(self.points, [0, 0, 1],
                             ['pelvis', 'thigh_r', 'calf_r', 'thigh_l', 'calf_l'])

    def test_neutral(self):
        np.testing.assert_array_equal(self.panels.move(self.points, self.pose), self.points)

    def test_flex_and_sleeve(self):
        self.pose[3, 1:3, 1:3] = [[0, 1], [-1, 0]]
        before = self.points.copy()
        result = self.panels.move(self.points, self.pose)
        self.assertGreater(result[0, 1], before[0, 1])
        self.assertGreater(result[0, 2], before[0, 2])
        self.assertLess(result[1, 2], before[1, 2])
        np.testing.assert_array_equal(result[2], before[2])
        np.testing.assert_array_equal(self.points, before)
        np.testing.assert_array_equal(result, self.panels.move(self.points, self.pose))

    def test_actor_rotation(self):
        self.pose[3, 1:3, 1:3] = [[0, 1], [-1, 0]]
        turn = np.eye(4)
        turn[:3, :3] = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]
        expected = self.panels.move(self.points, self.pose) @ turn[:3, :3].T
        actual = self.panels.move(self.points @ turn[:3, :3].T, turn @ self.pose)
        np.testing.assert_allclose(actual, expected)

    def test_vehicle_mode(self):
        self.pose[3, 1:3, 1:3] = [[0, 1], [-1, 0]]
        standard = self.panels.move(self.points, self.pose)
        seated = self.panels.move(self.points, self.pose, vehicle=True)
        self.assertFalse(np.array_equal(standard, seated))
        self.assertTrue(np.isfinite(seated).all())

    def test_patch(self):
        points = np.array([[-.058, 1.553, -.023], [.15, 1.5, .1]])
        expected = points.copy()
        expected[0, 1] -= .003
        np.testing.assert_allclose(collar(points), expected, atol=1e-7)
        self.assertEqual(points[0, 1], 1.553)


if __name__ == '__main__':
    unittest.main()
