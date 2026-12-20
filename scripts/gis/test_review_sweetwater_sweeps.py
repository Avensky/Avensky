import unittest
import numpy as np
from review_sweetwater_sweeps import chain, fit, tangent, cross_section, station, prepare, PATHS
class SweepTests(unittest.TestCase):
    def test_straight_and_fixed_endpoints(self):
        p=np.array([[0.,0],[20.,0],[40.,0]])
        dev,radius,q,spans,spline=fit(p)
        np.testing.assert_allclose(q[[0,-1]],p[[0,-1]],atol=1e-9)
        self.assertLess(dev,.12);self.assertGreater(radius,1e5)
    def test_smooth_curve_and_heading(self):
        theta=np.linspace(0,np.pi/2,40);p=np.column_stack((50*np.sin(theta),50*(1-np.cos(theta))))
        dev,radius,q,spans,spline=fit(p,np.array([1.,0]),np.array([0.,1]))
        np.testing.assert_allclose(q[[0,-1]],p[[0,-1]],atol=1e-9)
        for t,want in [(0,[1,0]),(1,[0,1])]:
            v=spline(t,1);np.testing.assert_allclose(v/np.linalg.norm(v),want,atol=1e-9)
        self.assertLess(dev,1.25);self.assertGreater(radius,30)
    def test_source_grade_crossing_not_join(self):
        edges={1:((1,1),(2,1),((0.,0.),(10.,0.)),'a'),
               2:((2,2),(3,1),((10.,0.),(20.,0.)),'b')}
        with self.assertRaisesRegex(ValueError,'incompatible node'):chain([1,2],edges)
    def test_same_node_inconsistent_coordinates_hold(self):
        edges={1:((1,1),(2,1),((0.,0.),(10.,0.)),'a'),
               2:((2,1),(3,1),((10.2,0.),(20.,0.)),'b')}
        with self.assertRaisesRegex(ValueError,'incompatible node'):chain([1,2],edges)
    def test_shoulders_not_scaled_down(self):
        self.assertAlmostEqual(cross_section(1)['fullWidthM'],7.35)
        self.assertAlmostEqual(cross_section(2)['fullWidthM'],11.0)
        self.assertAlmostEqual(cross_section(4)['fullWidthM'],18.3)
    def test_source_merge_gate(self):
        # Build a valid individual synthetic polyline for every route but
        # deliberately give each separate endpoint identities.
        edges={}
        for j,ids in enumerate(PATHS.values()):
            for i,k in enumerate(ids):
                edges[k]=((100*j+i,1),(100*j+i+1,1),((10.*i,20.*j),(10.*(i+1),20.*j)),'fiction')
        with self.assertRaisesRegex(ValueError,'not an actual source join'):prepare(edges)
if __name__=='__main__':unittest.main()
