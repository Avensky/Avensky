import assert from "node:assert/strict";
import test from "node:test";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { rainShelter } from "../src/world/rainCover.ts";
import { emptyLayout, parseLayoutText, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { underwaterHighway } from "../src/worldBuilder/generation/underwaterHighway.ts";
import { cameraWater } from "../src/worldBuilder/generation/waterRegions.ts";

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a+" != "+b);
const design = {id:"test",from:[-1000,2,0],to:[1000,3,0],floorY:-18};
const bay = colliderBox("bay","coastal-water-visual",[0,-.1,0],[400,.1,60],"#306784",0,false);
const layout = {...emptyLayout("binational_practice"),repeat:false,ground:false,objects:[bay]};
const isDeck = o => o.piece === "excavated-road";
const bridge = colliderBox("bridge","bridge-span",[0,2,0],[18,1,50]);

test("both ramps ease into four directed lanes and stay below a separate overpass", () => {
  const before = structuredClone(layout);
  const result = underwaterHighway(layout,design,[bridge]);
  assert.deepEqual(layout,before);
  assert.equal(result.mouths.length,2);
  const doc = parseLayoutText(JSON.stringify({...layout,objects:[bay,bridge,...result.objects]}));
  const decks = doc.objects.filter(isDeck), graph = buildDrivingMap(doc.objects);
  const lanes = graph.lanes.filter(l => l.road.startsWith("subsea-"));
  assert.equal(lanes.length,4*decks.length);
  assert.equal(lanes.filter(l => !l.next.length).length,4);
  for (const lane of lanes) {
    assert.ok([3.3,6.9].some(d => Math.abs(Math.abs(lane.start.z)-d) < 1e-6));
    assert.equal(Math.sign(lane.start.z),Math.sign(lane.end.x-lane.start.x));
    assert.ok(lane.next.every(i => graph.lanes[i].road !== bridge.id));
  }
  let y = 2, grade = 0;
  for (const road of decks) {
    const part = road.parts[0], {position,size} = partTransform(road,part);
    const slope = (part.rise ?? 0)*road.size[1]/size[0];
    assert.ok(Math.abs(slope) <= .05 && Math.abs(slope-grade) < .006);
    grade = slope;
    const top = position[1]+size[1]/2;
    near(top - slope*road.size[0]/2,y);
    y = top + slope*road.size[0]/2;
    const solids = road.parts.slice(1).filter(p => p.solid).map(p => partTransform(road,p))
      .sort((a,b) => a.position[2]-b.position[2]);
    const gap = (a,b) => b.position[2]-a.position[2]-(a.size[2]+b.size[2])/2;
    near(gap(solids[0],solids[1]),1+2*3.6+3);
    near(gap(solids[1],solids[2]),1+2*3.6+3);
    near(gap(solids[2],solids[3]),4);
  }
  near(y,3);
  near(grade,0);
});

test("diagonal tunnel keeps lanes, shoulders and cycle path dry underneath navigable water", () => {
  const angled = {...design,from:[-800,2,-600],to:[800,3,600]};
  const result = underwaterHighway(layout,angled);
  const map = {cell:[2500,2500],layout:{kind:"fixed_grid",origin:[1,-1]},
    authored_layout:{...layout,objects:[bay,...result.objects]}};
  const query = cameraWater(map), shelter = rainShelter(map);
  for (const side of [-10,-6.9,-3.3,3.3,6.9,10,13.3,15.3]) {
    const x = 2500-.6*side, z = -2500+.8*side;
    near(query.roadFloorAt(x,-17,z),-18);
    assert.equal(query.submergedAt(x,-17,z),false);
    assert.equal(shelter(x,-17,z),"tunnel");
    assert.equal(query.submergedAt(x,-10,z),true);
    assert.equal(query.submergedAt(x,-19,z),true);
  }
  assert.equal(query.submergedAt(2500-12,-17,-2500+16),true);
  assert.equal(shelter(1700,4,-3100),"street");
});

test("reject unsupported portals, duplicate placement, old-world ground and intrusions before modifying source", () => {
  const reject = (update, pattern) => assert.throws(() => underwaterHighway(layout,{...design,...update}),pattern);
  reject({from:[-100,2,0]},/too little/);
  reject({floorY:-1},/depth/);
  reject({to:[1000,NaN,0]},/finite/);
  assert.throws(() => underwaterHighway({...layout,ground:true},design),/explicit ground/);
  assert.throws(() => underwaterHighway({...layout,objects:[]},design),/water/);
  const {objects} = underwaterHighway(layout,design);
  assert.throws(() => underwaterHighway({...layout,objects:[bay,...objects]},design),/already/);
  const approach = {...bay,position:[-760,-.1,0]};
  assert.throws(() => underwaterHighway(layout,design,[approach]),/inland/);
  for (const item of [
    colliderBox("pier","viaduct-pier",[13,-20,14],[.2,24,.2]),
    colliderBox("cycle","road",[500,-17,-3],[1,2,4]),
    colliderBox("garage","parking-bay",[-995,2,-4],[4,.1,7],"#ffffff",0,false),
  ]) assert.throws(() => underwaterHighway(layout,design,[item]),new RegExp("conflicts with "+item.id));
});
