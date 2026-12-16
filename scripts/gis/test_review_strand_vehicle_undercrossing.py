import importlib.util
from pathlib import Path
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location("uc_review",Path(__file__).with_name("review-strand-vehicle-undercrossing.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


def road(i,name,kind,ded,fn,fl,tn,tl,oneway,xy):
    return {"props":{"objectid":i,"rd20full":name,"segclass":kind,"dedstat":ded,
                    "segstat":"M","fnode":fn,"f_level":fl,"tnode":tn,"t_level":tl,"oneway":oneway},
            "xz":np.array(xy,dtype=float)}


def fixture():
    return [road(1,"SILVER STRAND BL","2","D",1,1,3,2,"F",[[0,-10],[0,0]]),
            road(2,"SILVER STRAND BL","2","D",3,2,2,1,"F",[[0,0],[0,10]]),
            road(3,"CORONADO CAYS BL","Z","P",4,1,3,1,"B",[[-10,0],[0,0]]),
            road(4,"CORONADO CAYS BL","Z","P",3,1,5,1,"B",[[0,0],[10,0]])]


class TestUC(unittest.TestCase):
    def test_split_level_not_xy_join(self):
        rows=fixture()
        nodes=m.endpoint_graph(rows,np.zeros(2))
        n,groups=m.groups_at_split(rows,nodes)
        self.assertEqual(n["levels"],[1,2])
        self.assertEqual(n["directedSourceContinuities"],[[1,2],[3,4],[4,3]])
        self.assertFalse(n["physicalJoinVerified"])
        self.assertEqual(len(groups["lower_private_access"]),2)

    def test_same_level_or_bad_endpoint_rejected(self):
        rows=fixture()
        rows[0]["props"]["t_level"]=1
        with self.assertRaises(ValueError):m.groups_at_split(rows,m.endpoint_graph(rows,np.zeros(2)))
        rows=fixture()
        rows[2]["xz"][-1]=[.1,0]
        n=m.endpoint_graph(rows,np.zeros(2))[0]
        self.assertEqual(n["directedSourceContinuities"],[])
        with self.assertRaises(ValueError):m.groups_at_split(rows,[n])

    def test_distinct_nodes_at_same_coordinates_no_turn(self):
        rows=fixture()
        rows[3]["props"]["fnode"]=99
        nodes=m.endpoint_graph(rows,np.zeros(2))
        with self.assertRaises(ValueError):m.groups_at_split(rows,nodes)
        self.assertTrue(all([3,4] not in n["directedSourceContinuities"] for n in nodes))

    def test_reverse_direction_no_invented_turn(self):
        rows=fixture()
        rows[1]["props"]["oneway"]="T"
        n=m.endpoint_graph(rows,np.zeros(2))[0]
        self.assertEqual(n["directedSourceContinuities"],[[3,4],[4,3]])

    def test_observed_plan_extent_not_a_design_dimension(self):
        pts=np.array([[0.,0.,8.],[4.,0.,9.],[0.,1.,8.],[4.,1.,9.]])
        np.testing.assert_allclose(m.observed_plan_extent(pts)["principalAxisGameM"],[4.,1.])
        self.assertIsNone(m.observed_plan_extent(pts[:2]))
        self.assertIsNone(m.observed_plan_extent(np.array([[0.,0.,8.],[1.,0.,9.],[2.,0.,8.]])))

    def test_surface_stats_use_actual_edges_and_distinct_absence(self):
        path=fixture()[0]
        points=np.array([[0,-2,4],[1,-2,10]])
        s=m.local_surface_stats(points,[path])
        self.assertEqual(s["nearSourceCenterCount"],1)
        self.assertEqual(s["nearSourceCenterNAVD88RealM"][2],4)
        self.assertIsNone(m.local_surface_stats(np.empty((0,3)),[path])["NAVD88RealM"])


if __name__=="__main__":
    unittest.main()
