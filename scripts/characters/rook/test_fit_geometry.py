import math
import unittest
from fit_geometry import body_bands, garment_adjustment, smooth_pass


def oval(rx, ry, *, z=1.0, cx=0., cy=0., count=96):
    return [[cx + rx * math.cos(i * 2 * math.pi / count),
             cy + ry * math.sin(i * 2 * math.pi / count), z] for i in range(count)]


class GeometryTests(unittest.TestCase):
    def test_excess_width_reduced_without_moving_hardware_close_to_body(self):
        center, radius = body_bands(oval(.22, .15), 1.)
        point = [.35, -.22, 1.]
        narrowed = garment_adjustment(point, center, radius)
        self.assertAlmostEqual(narrowed[0], .332)
        self.assertAlmostEqual(narrowed[1], -.202)
        self.assertEqual(garment_adjustment([.2, -.1, 1], center, radius), [.2, -.1, 1])

    def test_candidate_keeps_vertex_order_z_and_source_geometry_untouched(self):
        body = oval(.20, .13, count=128)
        garment = oval(.34, .23, count=128)
        prior = [p[:] for p in garment]
        next_points, max_shift = smooth_pass(garment, body)
        self.assertAlmostEqual(max_shift, .018)
        self.assertEqual(len(next_points), len(garment))
        self.assertEqual([p[2] for p in next_points], [p[2] for p in garment])
        self.assertEqual(garment, prior)
        self.assertTrue(all(math.hypot(p[0], p[1]) <= math.hypot(q[0], q[1]) + 1.e-6
                            for p, q in zip(next_points, garment)))

    def test_invalid_bands_raise_instead_of_misfitting(self):
        with self.assertRaises(ValueError):
            body_bands([[0, 0, 1]], 1.)
        with self.assertRaises(ValueError):
            smooth_pass([], oval(.2, .1))


if __name__ == '__main__':
    unittest.main()
