import importlib.util
from pathlib import Path
import sys
import unittest

spec = importlib.util.spec_from_file_location("circuit", Path(__file__).with_name("review-local-street-circuit.py"))
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)


def edge(i,a,b,d="B",cls="5"):
    return m.Edge(i,(a,1),(b,1),d,"ROAD",cls,((a*1.,0.),(b*1.,0.)))


def source(i,a,b,coords,**props):
    p={"roadsegid":i,"fnode":a,"tnode":b,"f_level":1,"t_level":1,"oneway":"B",
       "segclass":"5","funclass":"L","pending":"N","segstat":"M","dedstat":"D","rd30full":"ROAD"}
    p.update(props)
    return {"geometry":{"type":"LineString","coordinates":coords},"properties":p}


FRAME={"origin":[-117.163,32.716],"horizontalScale":.125}
COLLECTION=lambda fs:{"type":"FeatureCollection","features":fs}


class TestReview(unittest.TestCase):
    def test_circuit_and_reduction_preserve_source_ids(self):
        edges={e.id:e for e in [edge(1,1,2),edge(2,2,3),edge(3,3,4),
                                edge(4,4,1),edge(5,2,5),edge(6,3,6,cls="4"),edge(7,6,7)]}
        route=m.simple_circuit(edges,[(1,1),(2,1),(3,1),(4,1)])
        self.assertEqual([p[2] for p in route],[1,2,3,4])
        self.assertEqual(set(m.retained_network(edges,route,access_nodes=[(5,1)])),{1,2,3,4,5,6})
        self.assertEqual(set(m.retained_network(edges,route,protected_ids=[7])),{1,2,3,4,6,7})

    def test_one_way_direction_is_enforced_for_verified_edges(self):
        adj=m.directed_graph({1:edge(1,1,2,"F"),2:edge(2,2,3,"T")})
        self.assertEqual(m.shortest(adj,(1,1),(2,1)),[((1,1),(2,1),1)])
        self.assertEqual(m.shortest(adj,(3,1),(2,1)),[((3,1),(2,1),2)])
        for a,b in [(2,1),(2,3)]:
            with self.assertRaisesRegex(ValueError,"No directed source"):
                m.shortest(adj,(a,1),(b,1))

    def test_no_reusing_edge_or_junction_to_fake_cycle(self):
        e={e.id:e for e in [edge(1,1,2),edge(2,2,3),edge(3,3,4)]}
        with self.assertRaisesRegex(ValueError,"No directed source"):
            m.simple_circuit(e,[(1,1),(2,1),(4,1)])
    
    def test_missing_access_or_protected_id_is_blocking(self):
        e={e.id:e for e in [edge(1,1,2),edge(2,2,3),edge(3,3,1)]}
        c=m.simple_circuit(e,[(1,1),(2,1),(3,1)])
        with self.assertRaisesRegex(ValueError,"Protected road missing"):
            m.retained_network(e,c,protected_ids=[100])
        with self.assertRaisesRegex(ValueError,"No directed source"):
            m.retained_network(e,c,access_nodes=[(10,1)])

    def test_source_level_and_one_way_exclusion(self):
        a,b,c=[-117.163,32.716],[-117.162,32.717],[-117.161,32.718]
        data=COLLECTION([source(1,1,2,[a,b]),source(2,2,3,[b,c],f_level=2),
                         source(3,2,3,[b,c],oneway="T")])
        es,x=m.read_edges(data,FRAME)
        self.assertEqual(set(es),{1})
        self.assertEqual(x,{"non-ground-or-unknown-level":1,"one-way-or-unverified-direction":1})

    def test_endpoint_disagreement_and_duplicate_fail(self):
        a,b,c=[-117.163,32.716],[-117.162,32.717],[-117.161,32.718]
        for fs,pattern in [([source(1,1,2,[a,b]),source(2,2,3,[a,c])],"endpoints disagree"),
                           ([source(1,1,2,[a,b]),source(1,2,3,[b,c])],"duplicate")]:
            with self.assertRaisesRegex(ValueError,pattern):
                m.read_edges(COLLECTION(fs),FRAME)

    def test_geojson_crossing_without_common_node_is_not_connected(self):
        a,b,c,d=[-117.163,32.716],[-117.161,32.718],[-117.161,32.716],[-117.163,32.718]
        es,_=m.read_edges(COLLECTION([source(1,1,2,[a,b]),source(2,3,4,[c,d])]),FRAME)
        with self.assertRaisesRegex(ValueError,"No directed source"):
            m.shortest(m.directed_graph(es),(1,1),(4,1))

    def test_truncated_source_and_wrong_world_scale_fail(self):
        with self.assertRaisesRegex(ValueError,"truncated"):
            m.read_edges({**COLLECTION([]),"properties":{"exceededTransferLimit":True}},FRAME)
        with self.assertRaisesRegex(ValueError,"frame changed"):
            m.read_edges(COLLECTION([]),{**FRAME,"horizontalScale":.2})


if __name__=="__main__":
    unittest.main()
