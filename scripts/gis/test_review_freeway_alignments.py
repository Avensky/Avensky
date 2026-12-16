"""Only synthetic features: no provider data required for regression tests."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

path = Path(__file__).with_name("review-freeway-alignments.py")
spec = importlib.util.spec_from_file_location("freeway_reference", path)
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)
FRAME = {"origin": [-117.163, 32.716], "horizontalScale": .125}

def feat(id, start, end, points, *, name="I-5 NB", direction="F", levels=(1,1), status="M"):
    return {"properties": dict(roadsegid=id, fnode=start, tnode=end,
        f_level=levels[0], t_level=levels[1], rd20name=name, oneway=direction, segstat=status),
        "geometry": {"type": "LineString", "coordinates": points}}

def doc(features, layer=m.FILES[0]):
    return layer, {"features": features}

A = [-117.16,32.70]
B = [-117.16,32.71]
C = [-117.16,32.72]
D = [-117.15,32.71]

class FreewayReferenceTests(unittest.TestCase):
    def test_direction_and_provider_node(self):
        edges, nodes, _ = m.source_edges([doc([
            feat(1,1,2,[A,B]),
            feat(2,3,2,[C,B],direction="T"),
            feat(3,4,5,[B,D],direction="B")])],FRAME)
        self.assertEqual([(e.u,e.v) for e in edges], [
            ((1,1),(2,1)), ((2,1),(3,1)), ((4,1),(5,1)), ((5,1),(4,1))])
        runs=m.routes(edges,nodes,1,-1)
        self.assertEqual([e.id for e in runs[0]], [1,2])
        self.assertEqual(len(m.components(edges).__iter__().__next__()),3)
        with self.assertRaises(ValueError):
            m.encode([edges[0], edges[2]])  # same XY, different ID

    def test_level_and_geometry_cannot_be_invented(self):
        edges,nodes,_=m.source_edges([doc([
            feat(1,1,2,[A,B]), feat(2,2,3,[B,C],levels=(2,2))])],FRAME)
        self.assertEqual(len(m.routes(edges,nodes,1,-1)),2)
        edges,_,held=m.source_edges([doc([
            feat(1,1,2,[A,B]),feat(2,2,3,[D,C])])],FRAME)
        self.assertFalse(edges)
        self.assertEqual(held["inconsistent-node-geometry"],2)

    def test_relative_level_transition_is_a_real_edge(self):
        edges,nodes,_=m.source_edges([doc([
            feat(1,1,2,[A,B],levels=(1,2)),
            feat(2,2,3,[B,C],levels=(2,2)),
            feat(3,3,4,[C,D],status="A")])],FRAME)
        self.assertEqual([e.id for e in m.routes(edges,nodes,1,-1)[0]],[1,2])

    def test_ramp_movement_direction_and_level(self):
        e=[m.Edge(1,(1,1),(2,1),((0,20),(0,10)),"I-5 NB",False),
           m.Edge(2,(3,2),(4,2),((10,0),(20,0)),"SR-54 EB",False),
           m.Edge(3,(2,1),(3,2),((0,10),(10,0)),"connector",True)]
        corridors={"I-5 NB":[e[:1]],"SR-54 EB":[e[1:2]]}
        paths=m.ramp_paths(corridors,e[2:])
        self.assertEqual(paths["I-5 NB -> SR-54 EB"]["edges"][0]["id"],3)
        self.assertIsNone(paths["SR-54 EB -> I-5 NB"])
        wrong=m.Edge(4,(2,2),(3,2),((0,10),(10,0)),"overpass",True)
        self.assertIsNone(m.ramp_paths(corridors,[wrong])["I-5 NB -> SR-54 EB"])

    def test_fit_keeps_identity_geometry_is_xz_only(self):
        edge=m.Edge(1,(1,1),(2,1),((10,100),(10,0)),"I-5 NB",False)
        road={"id":"i5-north-1","width":17.9,"lanes":{"forward":4,"backward":0},
              "oneWay":True,"from":"a","to":"b","points":[[50,12,80],[50,9,20]]}
        fit=m.fit_section(road,[[edge]],1)
        for k in ("id","width","lanes","oneWay","from","to"):
            self.assertEqual(road[k],fit[k])
        self.assertEqual(fit["pointsXZ"],[(10,80),(10,20)])
        self.assertTrue(fit["gradeAndClearance"].startswith("unverified"))
        self.assertEqual(fit["endpointShiftGameM"],[40.,40.])
        road["points"][-1][-1]=-10
        self.assertTrue(m.fit_section(road,[[edge]],1)["status"].startswith("held"))

    def test_duplicate_source_conflicts_and_partial_export_fail(self):
        a=doc([feat(1,1,2,[A,B])])
        self.assertEqual(len(m.source_edges([a,a],FRAME)[0]),1)
        with self.assertRaises(ValueError):
            m.source_edges([a,doc([feat(1,1,2,[A,D])])],FRAME)
        with self.assertRaises(ValueError):
            m.source_edges([(m.FILES[0],{"features":[],"exceededTransferLimit":True})],FRAME)

if __name__=="__main__":
    unittest.main()
