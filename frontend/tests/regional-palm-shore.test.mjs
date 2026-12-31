import test from "node:test";
import assert from "node:assert/strict";
import {buildPalmGrid} from "../src/worldBuilder/roads/palmGrid.ts";
import {shorePlan} from "../src/worldBuilder/roads/palmShore.ts";
import trace from "../src/worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import beach from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};

const grid=buildPalmGrid();
const get=(id,g=grid)=>g.segments.find(s=>s.id===id);
const {blocks,stations,returnGuide}=grid.shore;
const distance=([x,z],[a,b])=>Math.hypot(x-a,z-b);

test("Saturn to the shore makes two rights, then returns through 7th on the eastbound carriageway",()=>{
  assert.equal(blocks.length,48);
  assert.equal(stations.length,69);
  assert.deepEqual(grid.shore.blocked,[]);
  assert.deepEqual(stations[0].point,trace.saturn.at(-1));
  assert.deepEqual(stations.at(-1).point,trace.palmEast[0]);
  assert.deepEqual(stations.at(-1).distanceM,grid.shore.lengthM);
  assert.ok(stations.slice(1).every((s,i)=>s.distanceM>stations[i].distanceM));
  const route=blocks.map(b=>get(b.id));
  assert.ok(route.every(s=>s.section.forward.length));
  assert.ok(!route.some(s=>s.kind==="fork"));
  for(const id of ["coast-ib-blvd","old-palm-seacoast-dr"]) {
    const i=route.findIndex(s=>s.id===id), a=route[i-1].points[0], p=route[i].points[0], b=route[i].points.at(-1);
    const sine=((p[0]-a[0])*(b[1]-p[1])-(p[1]-a[1])*(b[0]-p[0]))/(distance(a,p)*distance(p,b));
    assert.ok(sine>.99);
  }
  assert.deepEqual(returnGuide[0],get("beach").points.at(-1));
  assert.deepEqual(returnGuide[0],route.at(-1).points.at(-1));
  assert.equal(get("beach").lanes.backward,0);
  assert.ok(returnGuide[0][1]-returnGuide[3][1]>50);
  assert.ok(returnGuide.at(-1)[0]>returnGuide[3][0]+340);
  assert.ok(Math.abs(grid.shore.lengthM-6165)<1);
  assert.ok(Math.abs(blocks.find(b=>b.id==="old-palm-seacoast-dr").startM-4467)<1);
  assert.throws(()=>shorePlan(grid.segments.filter(s=>s.id!=="ib-2nd-st")),/Disconnected/);
});

test("Offset arms, T junctions and interrupted collectors stay distinct",()=>{
  for(const [road,gap] of [["Delaware St",31],["7th St",12],["4th St",73]]) {
    const pair=stations.filter(j=>j.arms.some(a=>a[0]==="Imperial Beach Blvd") && j.arms.some(a=>a[0]===road));
    assert.equal(pair.length,2);
    assert.deepEqual(pair.map(j=>j.shape),["T","T"]);
    assert.deepEqual(pair.map(j=>j.arms.find(a=>a[0]===road)[1]),["S","N"]);
    assert.ok(Math.abs(pair[1].distanceM-pair[0].distanceM-gap)<.5);
  }
  const link=id=>get("shore-"+id).points;
  assert.ok(distance(link("donaxBeach").at(-1),link("donaxEast")[0])>680);
  assert.ok(distance(link("elmBeach").at(-1),link("elmEast")[0])>50);
  for(const name of ["second","third","seventh"]) {
    for(const p of [link(name)[0],link(name).at(-1)])
      assert.ok(stations.some(j=>distance(j.point,p)===0));
  }
  for(const s of grid.segments.filter(s=>s.id.startsWith("shore-"))) {
    for(const p of [s.points[0],s.points.at(-1)])
      assert.ok(grid.segments.some(t=>t!==s && t.points.some(q=>distance(p,q)===0)),s.id);
  }
});

test("Planning preserves the fitted lips and flags the shortfall at Palm",()=>{
  assert.deepEqual(get("ib-9th").points[0],trace.imperialBeachWest.at(-1));
  const [x,z]=streets.links.find(s=>s.name==="Imperial Beach / Coronado").rows[0];
  assert.ok(distance([x,z],get("ib-9th").points[0])<32);
  const [start,,north,south]=beach.beach[0];
  const tie=get("old-palm-seacoast-dr");
  assert.ok(Math.abs(distance([start,(north+south)/2],tie.points[0])-11.33)<.1);
  assert.ok(!tie.installed && get("old-palm-2nd-st").installed);
  assert.ok(grid.segments.filter(s=>s.shore && s.street==="Seacoast Dr").every(s=>!s.installed));
});

test("Field checks stop at a profile change and expose an impassable choice",()=>{
  const choice={forward:2,backward:1,center:false,verified:true};
  const edit=buildPalmGrid({"ib-9th":choice,"coast-ib-blvd":{...choice,forward:0}});
  assert.equal(get("ib-8th-st",edit).source,"inherited");
  assert.equal(get("ib-9th",edit).source,"verified");
  for(const id of ["ib-connecticut-st","ib-3rd-st","coast-elm-ave","old-palm-seacoast-dr","south-emory"])
    assert.deepEqual(get(id,edit),get(id));
  assert.ok(edit.shore.blocked.includes("coast-ib-blvd"));
  assert.deepEqual(buildPalmGrid({"palm-ninth":{...choice,backward:0}}).shore.blocked,["palm-ninth"]);
});
