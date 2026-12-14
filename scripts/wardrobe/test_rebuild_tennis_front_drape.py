import unittest

import numpy as np

from rebuild_tennis_front_drape import rebuild, warp
from restore_tennis_ruffles import FitError


class FrontDrapeTests(unittest.TestCase):
    def test_preserves_fold_layers_and_untargeted_geometry(self):
        points = np.array([[.04, .89, .12], [.04, .89, .14], [.04, 1.25, .12],
                           [.04, .80, .12], [.18, .89, .12], [.04, .89, -.10]], dtype="<f4")
        normals = np.tile([0., 0., 1.], (len(points), 1)).astype("<f4")
        morph = np.zeros_like(points)
        fitted, fitted_normals, _, _ = warp(points, normals, morph, morph)
        np.testing.assert_array_equal(fitted[:, :2], points[:, :2])
        np.testing.assert_allclose(fitted[1] - fitted[0], points[1] - points[0], atol=2e-8, rtol=0)
        self.assertLess(fitted[0, 2], points[0, 2])
        np.testing.assert_array_equal(fitted[2:], points[2:])
        np.testing.assert_array_equal(fitted_normals[2:], normals[2:])

    def test_keeps_seated_position_and_authored_normal_sums(self):
        points = np.array([[.03, .895, .15], [-.07, .875, .13], [.14, .905, .08]], dtype="<f4")
        normals = np.tile([0., 0., 1.], (len(points), 1)).astype("<f4")
        seated_p = np.array([[.03, .12, .25], [-.02, -.3, .5], [.01, -.1, .1]], dtype="<f4")
        seated_n = np.array([[.2, -.1, -.2], [.1, .2, -.1], [-.2, .3, -.4]], dtype="<f4")
        p, n, mp, mn = warp(points, normals, seated_p, seated_n)
        np.testing.assert_allclose(p.astype(float) + mp, points.astype(float) + seated_p, atol=1e-7, rtol=0)
        np.testing.assert_allclose(n.astype(float) + mn, normals.astype(float) + seated_n, atol=1e-7, rtol=0)

    def test_authored_normal_follows_the_deformation_jacobian(self):
        center = np.array([.07, .89, .14])
        epsilon = .0001
        points = np.array([center, center + [epsilon, 0, 0], center - [epsilon, 0, 0],
                           center + [0, epsilon, 0], center - [0, epsilon, 0]], dtype="<f4")
        normals = np.tile([0., 0., 1.], (len(points), 1)).astype("<f4")
        fitted, transformed, _, _ = warp(points, normals, np.zeros_like(points), np.zeros_like(points))
        geometric = np.cross(fitted[1] - fitted[2], fitted[3] - fitted[4])
        geometric /= np.linalg.norm(geometric)
        self.assertGreater(np.dot(geometric, transformed[0]), .9999)
        np.testing.assert_allclose(np.linalg.norm(transformed, axis=1), 1, atol=1e-6)

    def test_outer_window_never_adds_a_forward_bulge(self):
        x = np.linspace(-.20, .20, 401)
        points = np.column_stack((x, np.full_like(x, .895), np.full_like(x, .12))).astype("<f4")
        normals = np.tile([0., 0., 1.], (len(points), 1)).astype("<f4")
        result, _, _, _ = warp(points, normals, np.zeros_like(points), np.zeros_like(points))
        self.assertTrue(np.all(result[:, 2] <= points[:, 2]))
        np.testing.assert_array_equal(result[abs(x) >= .165], points[abs(x) >= .165])

    def test_rejects_a_different_private_revision(self):
        with self.assertRaisesRegex(FitError, "reviewed restored tennis dress"):
            rebuild(b"not the pinned private model")


if __name__ == "__main__":
    unittest.main()
