import district from "./fixtures/road-district.json" with { type: "json" };
import { reviewRoadDistrict } from "../src/worldBuilder/roads/districtRoadReview.ts";
import { crestIntrusion, pavementCrossings } from "../src/worldBuilder/roads/roadClearance.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {auditRoadNetwork,graphReachable,pathProfile} from "../src/worldBuilder/roads/regionalRoadNetwork.ts";

test("road auditor covers freeway ramps, U-turns, mountain grades, dead ends, alleys and parking", () => {
    const n=(id,kind,x,z,y=0)=>({id,kind,position:[x,y,z]});
    const nodes=[n("interchange","junction",0,0),n("ramp_end","merge",100,0),
      n("avenue","junction",0,100),n("shopping_entrance","parking_access",0,200),
      n("culdesac","cul_de_sac",100,200)];
    const links=[
      {id:"ramp",from:"interchange",to:"ramp_end",kind:"motorway_link",lanes:1,
        direction:"one_way",path:[[0,0,0],[100,0,0]],structure:"ramp"},
      {id:"street",from:"interchange",to:"avenue",kind:"collector",lanes:2,
        direction:"two_way",path:[[0,0,0],[0,0,100]]},
      {id:"lot",from:"avenue",to:"shopping_entrance",kind:"parking_aisle",lanes:2,
        direction:"two_way",path:[[0,0,100],[0,0,200]]},
      {id:"dead_end",from:"shopping_entrance",to:"culdesac",kind:"residential",lanes:2,
        direction:"two_way",path:[[0,0,200],[100,0,200]]},
    ];
    const destinations=[{id:"mall",name:"Shopping Center",category:"shopping_center",
      roadNode:"shopping_entrance",spaces:80}];
    const network={nodes,links,destinations};
    assert.deepEqual(auditRoadNetwork(network),[]);
    assert.ok(graphReachable(network,"interchange").has("culdesac"));
    assert.ok(!graphReachable(network,"ramp_end").has("interchange"),"one-way ramp is not bidirectional");
    assert.equal(pathProfile([[0,20,0],[100,10,0]]).verticalDrop,10);
    assert.equal(pathProfile([[0,20,0],[100,10,0]]).maxGrade,.1);
    const codes=diff=>auditRoadNetwork({...network,...diff}).map(i=>i.code);
    assert.ok(codes({links:[{...links[0],direction:"two_way"},...links.slice(1)]}).includes("ramp_direction"));
    assert.ok(codes({links:[{...links[0],turn:"u_turn",kind:"motorway"},...links.slice(1)]}).includes("illegal_motorway_uturn"));
    assert.ok(codes({links:[{...links[0],path:[[0,0,0],[100,70,0]]},...links.slice(1)]}).includes("steep_grade"));
    assert.ok(codes({destinations:[{...destinations[0],roadNode:"missing"}]}).includes("orphan_destination"));
    assert.ok(codes({nodes:nodes.map(x=>x.id==="culdesac"?{...x,kind:"parking_access"}:x)}).every(x=>x!=="invalid_dead_end"));
    assert.ok(codes({nodes:[...nodes,{...nodes[0]}]}).includes("invalid_or_duplicate_node"));
    assert.ok(codes({links:[{...links[0],path:[[1,0,0],[100,0,0]]},...links.slice(1)]}).includes("detached_endpoint"));
});

const review = ({ network, probe }) => reviewRoadDistrict(network, probe);
const codes = data => review(data).issues.map(i => i.code);
const link = (data, name) => data.network.links.find(l => l.id === name);

test("a flyover connects to the street only through the one-way exit", () => {
  const data = structuredClone(district);
  const result = review(data);
  assert.deepEqual(result.issues, []);
  assert.equal(result.crossings.length, 1);
  assert.equal(result.crossings[0].headroomM, 6.3);
  assert.ok(graphReachable(data.network, "west").has("garage"));
  assert.ok(!graphReachable(data.network, "garage").has("east"));
  data.network.links = data.network.links.filter(l => l.id !== "off_ramp");
  assert.ok(!graphReachable(data.network, "west").has("garage"));
  assert.deepEqual(codes(data), []);
});

test("a shared node cannot join different levels or conceal a small road lip", () => {
  const data = structuredClone(district), ramp = link(data, "off_ramp");
  ramp.toLevel = 1;
  assert.ok(codes(data).includes("level_mismatch"));
  ramp.toLevel = null;
  assert.ok(codes(data).includes("missing_level"));
  ramp.toLevel = 0;
  ramp.path[0][1] += .15;
  assert.ok(codes(data).includes("unsnapped_seam"));
});

test("garage access needs both an entrance and an escape, including disconnected cycles", () => {
  const data = structuredClone(district), drive = link(data, "drive");
  drive.direction = "one_way";
  assert.deepEqual(codes(data), ["no_exit"]);
  [drive.to, drive.from] = [drive.from, drive.to];
  drive.path.reverse();
  assert.deepEqual(codes(data), ["no_entry"]);
  drive.direction = "two_way";
  data.network.links = data.network.links.filter(l => !["street","avenue"].includes(l.id));
  const garage = review(data).issues.filter(i => i.id === "garage");
  assert.deepEqual(garage.map(i => i.code), ["no_entry","no_exit"]);
});

test("incomplete probes, unresolved directions, widths and underside data fail closed", () => {
  const data = structuredClone(district), upper = link(data, "flyover");
  delete upper.deckDepthM;
  assert.deepEqual(codes(data), ["unknown_underside"]);
  upper.widthM = -1;
  assert.ok(codes(data).includes("invalid_section"));
  upper.direction = "unknown";
  assert.ok(codes(data).includes("unverified_direction"));
  data.probe.wheelbaseM = NaN;
  assert.ok(codes(data).includes("invalid_probe"));
  data.network.nodes[0].position = null;
  assert.ok(codes(data).includes("invalid_position"));
});

test("a sloping flyover clears at its center but fails on the low edge in either order", () => {
  const data = structuredClone(district);
  const flyover = link(data, "flyover");
  flyover.path = [[-150,7.5,0],[-20,5.8,0],[20,7.8,0],[100,7.5,0]];
  for (const links of [data.network.links, [...data.network.links].reverse()]) {
    const result = reviewRoadDistrict({ ...data.network, links }, data.probe);
    assert.deepEqual(result.issues.map(i => i.code), ["low_headroom"]);
    const c = result.crossings[0];
    assert.equal(c.upper,"flyover");
    assert.equal(c.at.x,-5);
    assert.ok(Math.abs(c.headroomM - 5.35) < 1e-9);
  }
});

test("overlapping parallel decks, oblique crossings and changing vertical order", () => {
  const top = { ...link(district,"flyover"), path: [[-50,8,0],[50,8,0]] };
  const bottom = { ...link(district,"avenue"), path: [[-30,1,8],[30,1,8]] };
  assert.equal(pavementCrossings([top,bottom])[0].headroomM, 5.8);
  bottom.path = [[-30,1,9],[30,1,9]];
  assert.deepEqual(pavementCrossings([top,bottom]), []);
  bottom.path = [[-30,5,-30],[30,11,30]];
  const [overlap] = pavementCrossings([top,bottom]);
  assert.ok(overlap.surfaceGapM < 1e-8);
  const data = structuredClone(district);
  link(data,"avenue").path = [[0,0,-150],[0,7.5,0],[0,0,60]];
  assert.ok(codes(data).includes("surface_conflict"));
});

test("a 10% crest can bottom out a low vehicle even when grade passes", () => {
  const path = [[0,0,0],[20,2,0],[40,0,0]];
  const crest = crestIntrusion(path, 3);
  assert.ok(Math.abs(crest.intrusionM - .15) < 1e-9);
  assert.equal(crest.stationM, 20);
  assert.equal(crest.rearM, 18.5);
  assert.ok(crestIntrusion(path, 2.5).intrusionM < district.probe.groundClearanceM);
  assert.equal(crestIntrusion([[0,2,0],[0,0,20],[0,2,40]], 3).intrusionM, 0);
  assert.equal(crestIntrusion([[0,0,0],[1,0,0]], 3), null);
  assert.throws(() => crestIntrusion(path, 0), /wheelbase/);
  assert.throws(() => crestIntrusion([[0,0,0],[0,0,0]], 3), /Collapsed/);
});

test("uneven sampling and reversal preserve peak intrusion across several profile segments", () => {
  const path = [[0,0,0],[8,.8,0],[9.5,.95,0],[10,1,0],[10.25,.975,0],[20,0,0]];
  for (const points of [path, [...path].reverse()]) {
    const crest = crestIntrusion(points, 3);
    assert.ok(Math.abs(crest.intrusionM - .15) < 1e-9);
    assert.ok(Math.abs(crest.rearM - 8.5) < 1e-9);
  }
});

test("a crest split at a street node still fails, easing the profile clears it", () => {
  const data = structuredClone(district);
  const street = link(data,"street"), avenue = link(data,"avenue");
  const access = data.network.nodes.find(n => n.id === "access");
  access.position[1] = 2;
  link(data,"drive").path[0][1] = 2;
  avenue.path = [[0,0,-150],[0,0,40],[0,2,60]];
  street.path = [[0,2,60],[0,0,80],[0,0,140]];
  assert.deepEqual(codes(data), ["crest_contact"]);
  assert.match(review(data).issues[0].id, /access/);
  avenue.path.splice(2,0,[0,1.95,57]);
  street.path.splice(1,0,[0,1.95,63]);
  assert.deepEqual(codes(data), []);
});
