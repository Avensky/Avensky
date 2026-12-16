import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location("structure_tile",Path(__file__).with_name("review-strand-structure-tile.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Tests(unittest.TestCase):
    def test_class_counts_keep_empty_deck_distinct(self):
        counts=m.count_classes(np.array([1,2,2,7,9]))
        self.assertEqual(counts,{1:1,2:2,7:1,9:1})
        self.assertEqual(m.height_stats(np.empty((0,3)),np.empty(0))["NAVD88RealM"],None)

    def test_exact_source_edge_distance_no_chord_at_bend(self):
        path=np.array([[0.,0.],[0.,5.],[5.,5.],[100.,100.]])
        edges=m.local_edges(path,np.array([1.,2.]),6.)
        d=m.nearest_route(np.array([[1.,2.],[2.,4.],[0.,3.]]),edges)
        np.testing.assert_allclose(d,[1.,1.,0.])

    def test_source_center_stats_not_deck(self):
        points=np.array([[0,0,3.],[1,0,5.],[2,0,6.]])
        s=m.height_stats(points,np.array([.1,.5,1.]))
        self.assertEqual(s["nearSourceCenterCount"],2)
        self.assertEqual(s["NAVD88RealM"][2],5.)
        self.assertEqual(s["nearSourceCenterNAVD88RealM"][2],4.)
        with self.assertRaises(ValueError):m.height_stats(points,np.array([1.]))

    def test_header_checks_both_crs_components(self):
        def crs(epsg):return SimpleNamespace(to_authority=lambda:("EPSG",epsg))
        h=SimpleNamespace(version="1.4",are_points_compressed=True,point_count=3,
                          scales=np.array([.01,.01,.01]),point_format=SimpleNamespace(id=6),
                          parse_crs=lambda:SimpleNamespace(sub_crs_list=[crs("6340"),crs("5703")]))
        self.assertEqual(m.check_header(h)["verticalEPSG"],5703)
        h.parse_crs=lambda:SimpleNamespace(sub_crs_list=[crs("6340"),crs("3855")])
        with self.assertRaises(ValueError):m.check_header(h)


if __name__=="__main__":
    unittest.main()
