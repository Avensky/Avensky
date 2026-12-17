import importlib.util
import math
from pathlib import Path
import unittest
from copy import deepcopy

spec=importlib.util.spec_from_file_location("bridge",Path(__file__).with_name("build-coronado-bridge-plan.py"))
bridge=importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

def path(points, node_a, node_b):
    return {"pointsXZ":points,"edges":[{"id":1,"from":node_a,"to":node_b}],
            "lengthGameM":round(bridge.polyline_length(points),3)}

def fixture():
    data={"activation":"inactive","frame":{**bridge.FRAME,"verticalScale":.28},
          "sourceSHA256":{k:"a"*64 for k in bridge.FILES},
          "corridors":{"Bridge NB":[path([(0,0),(30,10),(60,15),(100,1)], [1,1],[2,2])],
                       "Bridge SB":[path([(100,0),(60,14),(30,9),(0,0)],[3,2],[1,1])]},
          "rampMovements":{}}
    for i,m in enumerate(bridge.MOVEMENTS):
        data["rampMovements"][m]=path([(100,1),(120,20)],[2,2],[10+i,1]) if m.startswith("Bridge") else \
            path([(130,-15),(100,0)],[10+i,1],[3,2])
    return data

class BridgePlanTests(unittest.TestCase):
    def test_real_scale_geometry_and_lane_directions(self):
        p=bridge.compile_plan(fixture())
        self.assertEqual(p["activation"],"inactive")
        self.assertEqual(p["widthM"],19.)
        self.assertEqual(p["metrics"]["laneCountNB"],3)
        self.assertEqual(p["metrics"]["laneCountSB"],2)
        self.assertEqual(len(p["lanes"]),5)
        for r in p["lanes"]:
            pts=r["pointsXZ"]
            self.assertAlmostEqual(r["widthM"],3.65)
            self.assertEqual(pts[-1][0]>pts[0][0],r["direction"]=="NB")
        self.assertEqual(p["centerlineXZ"][0],(0,0))
        self.assertEqual(p["centerlineXZ"][-1],(100,.5))
        self.assertLessEqual(p["metrics"]["maxSourceMidlineChordErrorM"],.2)
        self.assertEqual(len(p["rampMovements"]),4)
        self.assertTrue(all(r["activation"].startswith("held") for r in p["rampMovements"].values()))
        self.assertNotIn("pointsXYZ",p)

    def test_direction_split_other_way_is_explicit(self):
        p=bridge.compile_plan(fixture(),lanes_nb=2)
        self.assertEqual(p["metrics"]["laneCountNB"],2)
        self.assertEqual(p["metrics"]["laneCountSB"],3)
        with self.assertRaisesRegex(ValueError,"fixed direction"):
            bridge.compile_plan(fixture(),lanes_nb=4)

    def test_frame_hash_and_active_data_fail(self):
        for field,value in [("activation","active"),("sourceSHA256",{})]:
            data=fixture(); data[field]=value
            with self.assertRaises(ValueError): bridge.compile_plan(data)
        data=fixture();data["frame"]["horizontalScale"]=.25
        with self.assertRaisesRegex(ValueError,"frame"): bridge.compile_plan(data)

    def test_disconnected_ambiguous_direction(self):
        data=fixture();data["corridors"]["Bridge NB"]*=2
        with self.assertRaisesRegex(ValueError,"Ambiguous"): bridge.compile_plan(data)
        data=fixture(); r=data["corridors"]["Bridge NB"][0]
        r["edges"].append({"id":2,"from":[999,1],"to":[1000,1]})
        with self.assertRaisesRegex(ValueError,"Disconnected"): bridge.compile_plan(data)

    def test_missing_ramp_or_wrong_level_holds(self):
        data=fixture(); del data["rampMovements"][bridge.MOVEMENTS[0]]
        with self.assertRaisesRegex(ValueError,"Missing"): bridge.compile_plan(data)
        data=fixture(); data["rampMovements"][bridge.MOVEMENTS[0]]["edges"][-1]["to"]=[3,7]
        with self.assertRaisesRegex(ValueError,"Wrong bridge source node"): bridge.compile_plan(data)

    def test_malformed_direction_and_endpoint_gap_hold(self):
        data=fixture();data["corridors"]["Bridge NB"][0]=path([(0,0),(60,10),(30,10),(100,1)],[1,1],[2,2])
        with self.assertRaisesRegex(ValueError,"correspondence"):bridge.compile_plan(data)
        data=fixture();data["corridors"]["Bridge SB"][0]=path([(100,0),(60,14),(30,9),(15,0)],[3,2],[1,1])
        with self.assertRaisesRegex(ValueError,"Unmatched"):bridge.compile_plan(data)

    def test_degenerate_folded_offset_fails(self):
        with self.assertRaisesRegex(ValueError,"Folded"):
            bridge.validate_ribbon([[(0,-1),(0,1)],[(0,-1),(0,1)]])
        with self.assertRaisesRegex(ValueError,"Folded"):
            bridge.validate_ribbon([[(0,-1),(0,1)],[(2,1),(2,-1)]])
        with self.assertRaisesRegex(ValueError,"curvature"):
            bridge.offsets([(0,0),(2,0),(1,1)],[-9.5,9.5])

    def test_station_pairs_preserve_endpoints(self):
        p=[(0,0),(.5,.02),(10,0),(15,2)]
        q=bridge.sampled(bridge.simplify(p,.2))
        self.assertEqual(q[0],p[0]);self.assertEqual(q[-1],p[-1])
        self.assertLessEqual(max(bridge.point_line(x,q) for x in p),.2)
        self.assertLessEqual(max(math.dist(a,b) for a,b in zip(q,q[1:])),4+1e-8)

    def test_old_compiled_owner_only_and_metrics(self):
        def owner(i,a,b):
            return {"id":f"bay-bridge-{i}","solid":True,"yaw":0,"position":[0,0,0],
                    "size":[1,1,1],"terrain":{"columns":2,
                        "points":[[a,0,-1],[a,0,1],[b,0,-1],[b,0,1]]}}
        old={"sha":"a"*40,"objects":[owner(0,110,50),owner(1,50,-10)]}
        data=bridge.compile_plan(fixture(),old)
        self.assertEqual(data["bridgeOwnerIds"],["bay-bridge-0","bay-bridge-1"])
        self.assertEqual(data["oldCompiledBridgeXZ"][0],(-10,0))
        self.assertAlmostEqual(data["metrics"]["oldBridgeSocketShiftGameM"]["island"],10)
        self.assertGreater(data["metrics"]["oldBridgeSocketShiftGameM"]["mainland"],10)
        old["objects"].pop()
        with self.assertRaisesRegex(ValueError,"Missing stable"):bridge.compile_plan(fixture(),old)

if __name__=="__main__":
    unittest.main()
