import importlib.util
from pathlib import Path
import unittest
import numpy as np

s=importlib.util.spec_from_file_location("neighbor_review",Path(__file__).with_name("review-strand-transport-neighbors.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)


def road(i,xy,fn,tn,fl=1,tl=1,oneway="B",kind="2",status="M",ded="D"):
    return {"props":{"objectid":i,"rd20full":"Test","segclass":kind,"dedstat":ded,
                     "segstat":status,"oneway":oneway,"fnode":fn,"tnode":tn,"f_level":fl,"t_level":tl},
            "xz":np.array(xy,dtype=float)}


def bike(xy,cls=1):
    return {"props":{"objectid":55,"bike_class":cls},"xz":np.array(xy,dtype=float)}


def prior(n):
    return [{"start":2.*i,"end":2.*(i+1),"reasons":[],"cuspPadded":[]} for i in range(n)]


class Tests(unittest.TestCase):
    def test_matching_requires_whole_piece_not_crossing(self):
        roads=[road(1,[[0,0],[4,0]],1,2),road(2,[[2,-4],[2,4]],3,4)]
        e=m.Edges(roads)
        self.assertEqual(list(e.matches(np.array([1.,0]),np.array([3.,0]))),[0])
        self.assertEqual(len(e.matches(np.array([1.,1]),np.array([3.,1]))),0)

    def test_bike_within_miter_holds_otherwise_supported_source(self):
        p=np.array([[0.,0],[4.,0]])
        rows,_,met=m.audit(p,[road(1,p,1,2)],[bike([[0,2],[4,2]])],prior(2),2.5,[])
        self.assertTrue(all(r["neighborScreenClear"] for r in rows))
        self.assertTrue(all(r["bikeMiterClasses"]==[1] and r["candidateHeld"] for r in rows))
        self.assertEqual(met["maxMiterHalfExtentGameM"],6.)
        self.assertEqual(met["originalNonUpwardOrCollapsedPlanTriangles"],0)

    def test_separate_access_and_direction_hold(self):
        p=np.array([[0.,0],[4.,0]])
        roads=[road(1,p,1,2,oneway="F"),road(2,[[1,1],[3,1]],3,4,kind="Z",ded="P")]
        rows,_,_=m.audit(p,roads,[bike([[0,19],[4,19]])],prior(2),2.5,[])
        self.assertTrue(all("single-direction-source" in r["roadReasons"] and "neighbor-class-Z" in r["roadReasons"] for r in rows))

    def test_same_xy_different_node_or_level_not_source_continuity(self):
        p=np.array([[0.,0],[2.,0],[4.,0]])
        for branch in [road(2,[[2,0],[4,0]],99,3),road(2,[[2,0],[4,0]],2,3,fl=2)]:
            rows,_,_=m.audit(p,[road(1,[[0,0],[2,0]],1,2),branch],[bike([[0,19],[4,19]])],prior(2),2.5,[])
            self.assertTrue(all("source-node-discontinuous" in r["roadReasons"] for r in rows))

    def test_triangle_crossing_containment_and_noncontact(self):
        t=np.array([[0.,0],[3,0],[0,3]])
        a=np.array([[.2,.2],[-1,1],[4,4],[3,0]]);b=np.array([[.3,.3],[3,1],[5,5],[4,0]])
        np.testing.assert_array_equal(m.triangle_hits(t,a,b),[True,True,False,True])

    def test_short_turn_does_not_silently_normalize_inverted_strip(self):
        p=np.array([[0.,0],[1.,0],[1.,1],[1.,2]])
        st,n=m.cross_sections(p)
        tris=m.ribbon_piece(p[0],p[1],st[0],st[1],st,n)
        self.assertTrue(any(m.W.cross(t[1]-t[0],t[2]-t[0])>=-m.W.EPS for t in tris))

    def test_prior_and_locator_holds_never_released(self):
        p=np.array([[0.,0],[4.,0]])
        prev=prior(2);prev[0]["reasons"]=["wetland-reference"]
        rows,_,_=m.audit(p,[road(1,p,1,2)],[bike([[0,19],[4,19]])],prev,2.5,[{"xz":[4,10]}])
        self.assertFalse(rows[0]["priorClear"]);self.assertTrue(all(r["candidateHeld"] for r in rows))


if __name__=="__main__":unittest.main()
