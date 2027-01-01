import math
from collections import Counter
import unittest

from ground_mesh import compile_patch, NODATA


def surface(points, indices, x, z):
    for i in range(0, len(indices), 3):
        a, b, c = [points[3*k:3*k+3] for k in indices[i:i+3]]
        det = (b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2])
        assert det < 0, "Expected upward-wound triangle"
        u = ((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det
        v = ((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det
        if min(u, v, 1-u-v) >= -1e-9:
            return a[1]*u+b[1]*v+c[1]*(1-u-v)
    return None


class GroundMeshTests(unittest.TestCase):
    def test_plane_hole_ridge_and_truncated_border(self):
        rows = [[u+v+(23 if u == 9 and v > 3 else 0) for u in range(16)] for v in range(12)]
        rows[5][4] = NODATA
        patch = dict(x=4100, z=13300, rows=rows, step=1)
        pts, faces, report = compile_patch(patch, 100, [], 0, .05, 100)
        self.assertLess(report["meshTriangles"], report["sourceTriangles"])
        # Every interior edge is paired. All and only the actual reference
        # boundary edges remain single, including all edges around the hole.
        xy = [(pts[k],pts[k+2]) for k in range(0,len(pts),3)]
        def edge(a,b): return tuple(sorted((a,b)))
        incidence = Counter(edge(xy[a],xy[b]) for k in range(0,len(faces),3)
                            for a,b in zip(faces[k:k+3], (faces[k+1],faces[k+2],faces[k])))
        expected = Counter()
        for j in range(11):
            for i in range(15):
                if NODATA in (rows[j][i],rows[j][i+1],rows[j+1][i],rows[j+1][i+1]): continue
                corners = [(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
                expected.update(edge(a,b) for a,b in zip(corners,corners[1:]+corners[:1]))
        self.assertEqual({e for e,n in incidence.items() if n == 1},
                         {e for e,n in expected.items() if n == 1})
        self.assertLessEqual(max(incidence.values()),2)
        for z in range(11):
            for x in range(15):
                nw, ne = rows[z][x:x+2]
                sw, se = rows[z+1][x:x+2]
                for u, v in ((.2,.3),(.5,.5),(.7,.8)):
                    got = surface(pts, faces, x+u, z+v)
                    if NODATA in (nw, ne, sw, se):
                        self.assertIsNone(got)
                        continue
                    expected = (nw*(1-u-v)+ne*u+sw*v if u+v <= 1
                                else se*(u+v-1)+sw*(1-u)+ne*(1-v))/100
                    self.assertLessEqual(abs(expected-got),
                                         report["maxVerticalBoundM"]+report["maxFloatHeightRoundingM"]+1e-12)

    def test_street_keeps_source_triangles_and_all_seams(self):
        rows = [[4*x+z for x in range(33)] for z in range(17)]
        patch = dict(x=500., z=100., step=.5, rows=rows)
        pts, faces, r = compile_patch(patch, 200, [(504,102,504,108)], .5, .15, 160)
        self.assertGreater(r["heroCells"], 0)
        self.assertLess(r["meshTriangles"], r["sourceTriangles"])
        coords = [(pts[k], pts[k+2]) for k in range(0,len(pts),3)]
        tris = {tuple(coords[v] for v in faces[k:k+3]) for k in range(0,len(faces),3)}
        for j in range(4,16):
            for i in range(7,9):
                x, z = i*.5, j*.5
                self.assertIn(((x,z),(x,z+.5),(x+.5,z)), tris)
                self.assertIn(((x+.5,z),(x,z+.5),(x+.5,z+.5)), tris)
        self.assertTrue(all((i*.5,0.) in coords and (i*.5,8.) in coords for i in range(33)))
        self.assertTrue(all((0.,j*.5) in coords and (16.,j*.5) in coords for j in range(17)))
        self.assertEqual(len(coords), len(set(coords)))

    def test_flat_ground_and_invalid_grid(self):
        p = dict(x=0., z=0., step=2, rows=[[120]*17 for _ in range(17)])
        _, _, report = compile_patch(p, 100, [], 0, 0, 32)
        self.assertEqual((report["sourceTriangles"], report["meshTriangles"]), (512,64))
        self.assertEqual(report["maxVerticalBoundM"], 0)
        with self.assertRaises(ValueError): compile_patch(dict(p, step=math.nan), 100, [], 0, .1, 32)
        with self.assertRaises(ValueError): compile_patch(dict(p, rows=[[1,2],[3]]), 100, [], 0, .1, 32)


if __name__ == "__main__":
    unittest.main()
