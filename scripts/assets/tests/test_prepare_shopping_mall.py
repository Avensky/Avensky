"""Synthetic topology/transform checks; no commercial assets are checked in."""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest

import numpy as np

SPEC = importlib.util.spec_from_file_location("prepare_shopping_mall", Path(__file__).resolve().parents[1] / "prepare_shopping_mall.py")
mall = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mall)


def ray_hits(vertices, faces, origin, direction):
    a, b, c = (vertices[faces[:, k]] for k in range(3))
    e1, e2 = b-a, c-a
    p = np.cross(np.broadcast_to(direction, e2.shape), e2)
    determinant = np.einsum("ij,ij->i", e1, p)
    valid = np.abs(determinant) > 1e-9
    reciprocal = np.divide(1, determinant, out=np.zeros_like(determinant, dtype=float), where=valid)
    s = np.asarray(origin)-a
    u = np.einsum("ij,ij->i", s, p)*reciprocal
    q = np.cross(s, e1)
    v = q @ np.asarray(direction)*reciprocal
    distance = np.einsum("ij,ij->i", e2, q)*reciprocal
    return distance[valid & (u >= -1e-8) & (v >= -1e-8) & (u+v <= 1+1e-8) & (distance >= 0)]


class MallCollisionTests(unittest.TestCase):
    def test_structure_never_uses_fixture_box(self):
        for name in ("Floor_Upper", "Party_Walls", "Shopfronts", "Gallery_Balustrades", "Shop_GE01_Example", "Empty_GE02", "Fire_Stairs"):
            self.assertEqual(mall.classify(name)[1], "authored-triangles", name)

    def test_only_entry_sliders_are_open(self):
        self.assertEqual(mall.classify("Entrance_South_Outer_Door_E_Leaf_L"), ("details", "open-entry-door"))
        for name in ("Glass_Lift_1_Landing_U_Leaf_L", "Glass_Lift_1_Car_Door_Leaf_R", "Fire_Stairs_Door_01_Leaf", "Toilets_Door_01_Leaf", "Entrance_South_Revolving_Wings"):
            self.assertEqual(mall.classify(name)[1], "closed-door", name)

    def test_merchandise_foliage_and_lights_are_visual_only(self):
        for name in ("GE01_BookRow_01_002", "GE03_Sneaker_01_002", "Tree_01", "Bed_Grass_01", "Ficus_01", "Downlights", "Roof_Prints"):
            self.assertEqual(mall.classify(name)[1], "visual-only", name)
        self.assertEqual(mall.classify("GW01_Chair_01_095")[1], "fixture-box")

    def test_nested_rotation_and_nonuniform_scale_apply_once(self):
        parent = mall.node_matrix({"translation": [20, 3, 40], "rotation": [0, np.sin(np.pi/4), 0, np.cos(np.pi/4)], "scale": [2, 3, 4]})
        child = mall.node_matrix({"translation": [1, 2, 3]})
        point = mall.transform(np.array([[1., 1., 1.]]), parent @ child)
        np.testing.assert_allclose(point, [[36, 12, 36]], atol=1e-10)
        encoded = (parent @ child).T.reshape(-1).tolist()
        np.testing.assert_allclose(mall.node_matrix({"matrix": encoded}), parent @ child)

    def test_welding_does_not_fill_floor_atrium(self):
        # Four rectangular strips surround a 2 x 2 metre opening.
        points, faces = [], []
        for x0, z0, x1, z1 in ((-3, -3, 3, -1), (-3, 1, 3, 3), (-3, -1, -1, 1), (1, -1, 3, 1)):
            base = len(points)
            points.extend([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]])
            faces.extend([[base, base+2, base+1], [base, base+3, base+2]])
        v, t = mall.clean_mesh(np.array(points), np.array(faces))
        self.assertEqual(len(ray_hits(v, t, [0, 4, 0], [0, -1, 0])), 0)
        self.assertGreater(len(ray_hits(v, t, [2, 4, 0], [0, -1, 0])), 0)

    def test_welding_does_not_fill_doorway(self):
        verts, faces = [], []
        for low, high in (([-3, 0, -.1], [-1, 3, .1]), ([1, 0, -.1], [3, 3, .1]), ([-1, 2.4, -.1], [1, 3, .1])):
            v, t = mall.box_mesh(np.array(low), np.array(high))
            faces.extend((t+len(verts)).tolist())
            verts.extend(v.tolist())
        v, t = mall.clean_mesh(np.array(verts), np.array(faces))
        v, t = mall.simplify_convex_components(v, t)
        self.assertEqual(len(ray_hits(v, t, [0, 1.2, -2], [0, 0, 1])), 0)
        self.assertGreater(len(ray_hits(v, t, [2, 1.2, -2], [0, 0, 1])), 0)

    def test_exact_convex_simplification_removes_only_redundant_subdivision(self):
        vertices, faces = mall.box_mesh(np.array([-1., 0, -1]), np.array([1., 2, 1]))
        points = vertices.tolist()
        subdivided = []
        for a, b, c in faces:
            middle = len(points)
            points.append(((vertices[a]+vertices[b]+vertices[c])/3).tolist())
            subdivided.extend([[a, b, middle], [b, c, middle], [c, a, middle]])
        v, t = mall.simplify_convex_components(np.array(points), np.array(subdivided))
        self.assertEqual(len(t), 12)
        self.assertAlmostEqual(min(ray_hits(v, t, [0, 4, 0], [0, -1, 0])), 2)

    def test_escalator_ramp_retains_landings_and_upward_faces(self):
        steps = []
        for i, y in enumerate([0, 0, .2, .4, .6, .6]):
            steps.append(mall.box_mesh(np.array([-.5, y-.12, i*.4]), np.array([.5, y, i*.4+.4])))
        v, t, report = mall.ramp_from_steps(steps)
        self.assertAlmostEqual(report["width"], 1)
        self.assertAlmostEqual(v[:, 1].min(), 0)
        self.assertAlmostEqual(v[:, 1].max(), .6)
        normals = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])
        self.assertTrue(np.all(normals[:, 1] > 0))
        self.assertGreater(len(ray_hits(v, t, [0, 2, 1.1], [0, -1, 0])), 0)

    def test_escalator_rejects_missing_tread(self):
        steps = [mall.box_mesh(np.array([-.5, 0, z]), np.array([.5, .2, z+.4])) for z in (0, 2)]
        with self.assertRaisesRegex(ValueError, "unexpected gap"):
            mall.ramp_from_steps(steps)

    def test_collision_glb_roundtrip_preserves_rotated_open_structure(self):
        vertices, triangles = mall.box_mesh(np.array([-2., 0, -.1]), np.array([-1., 3, .1]))
        matrix = mall.node_matrix({"translation": [7, 2, -4], "rotation": [0, np.sin(.3), 0, np.cos(.3)]})
        vertices = mall.transform(vertices, matrix)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/"fixture.glb"
            mall.write_glb(path, [{"name": "test-wall", "role": "walls", "sourceNode": 12, "vertices": vertices, "indices": triangles}])
            result = mall.Glb(path)
            got_v, got_t = result.geometry(0)
            np.testing.assert_allclose(got_v, vertices, atol=1e-6)
            np.testing.assert_array_equal(got_t, triangles)


if __name__ == "__main__":
    unittest.main()
