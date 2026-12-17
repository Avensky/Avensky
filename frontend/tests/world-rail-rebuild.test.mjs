import assert from "node:assert/strict";
import test from "node:test";
import {emptyLayout, parseLayout, partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {railCount, railObjects} from "../src/worldBuilder/fences/railRuns.ts";
import {rebuildRails} from "../src/worldBuilder/fences/rebuildRails.ts";
import {coastalDistrict} from "../src/worldBuilder/generation/coastalDistrict.ts";
import {colliderBox} from "../src/worldBuilder/generation/excavation.ts";
import {addHarborOverlook} from "../src/worldBuilder/generation/harborOverlook.ts";
import {harborLoop} from "../src/worldBuilder/generation/harborLoop.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
import {mountainPass} from "../src/worldBuilder/generation/mountainPass.ts";
import {parkingStructure} from "../src/worldBuilder/generation/parkingStructure.ts";
import {parkingReturns} from "../src/worldBuilder/generation/passParking.ts";
import {legacySummit,rebuildSummit} from "../src/worldBuilder/generation/rebuildSummit.ts";
import {regionalDrive} from "../src/worldBuilder/generation/regionalDrive.ts";

const group = objects => ({...emptyLayout("sandbox"), objects, groups:[{
  id:"district", kind:"district", name:"Embedded area", parentId:null, objectIds:objects.map(o=>o.id),
}]});
const at = (doc,id) => doc.objects.find(o => o.id === id);

test("a saved Harbor grade keeps its deck, paint, geographic owner and uphill rail endpoints",()=>{
  const old = {objects:[colliderBox("west-south-0-0-floor","road",[-540,0,0],[16,.5,100])]};
  addHarborOverlook(old);
  const grade = at(old,"overlook-south-grade-7");
  grade.yaw = 37;
  grade.id = "land-2-"+grade.id;
  const source = group([grade]), snapshot = structuredClone(source);
  const {doc,runs,panels} = rebuildRails(source);
  assert.deepEqual(source,snapshot);
  assert.equal(runs,2);
  assert.equal(panels,62);
  assert.deepEqual(doc.objects[0],{...grade,parts:[grade.parts[0],grade.parts[3]]});
  assert.deepEqual(doc.groups[0].objectIds,doc.objects.map(o=>o.id));
  assert.deepEqual(rebuildRails(doc).doc,doc);
  const fitted = railObjects(doc.objects);
  assert.equal(new Set(fitted.map(o=>o.id)).size,63);
  for (let side=0;side<2;side++) {
    const {position:[x,y,z],yaw} = partTransform(grade,grade.parts[side+1]);
    const rail = fitted.filter(o=>o.id.startsWith("@"+doc.objects[side+1].id+":"));
    assert.equal(rail.length,31);
    for (const [i,p] of rail.entries()) {
      const d = ((i+.5)/rail.length-.5)*110;
      assert.ok(p.destruction.enabled && p.solid && p.size[0]<=3.6);
      assert.ok(Math.hypot(x+Math.cos(yaw)*d-p.position[0], z-Math.sin(yaw)*d-p.position[2]) < .00001);
      assert.ok(Math.abs(y-.425+d*.15-p.position[1]) < .00001);
      assert.ok(Math.abs(p.parts[0].rise*p.size[1]-.15*p.size[0]) < .00001);
    }
  }
  for (const edit of [o=>o.locked=true,o=>o.parts[1].solid=false,o=>o.parts[2].size[0]=.8]) {
    const custom=structuredClone(source);
    edit(custom.objects[0]);
    assert.deepEqual(rebuildRails(custom).doc,custom);
  }
});

test("stock crossings and garage decks use fitted edges, with structural walls and stall IDs intact",()=>{
  const harbor = harborLoop();
  assert.equal(railCount(harbor.objects.filter(o=>o.id.startsWith("overlook-"))),277);
  for(const size of ["block","chunk","massive"]) {
    const coast = coastalDistrict("sandbox",11,0,size);
    const runs = coast.objects.filter(o=>o.piece==="highway-guardrail");
    assert.equal(runs.length,6);
    assert.ok(runs.every(rail=>coast.objects.some(o=>
      (o.piece==="coastal-bridge" || o.piece==="coastal-land-bridge") &&
      Math.abs(o.position[1]+o.size[1]-rail.position[1])<.00001 &&
      [0,2].every(i=>Math.abs(rail.position[i]-o.position[i])+rail.size[i]/2<=o.size[i]/2+.00001))));
    assert.ok(railObjects(runs).every(p=>p.solid && p.destruction.enabled && p.size[0]<=3.601));
    assert.equal(rebuildRails(coast).runs,0);
  }
  const garage=parkingStructure({above:3,below:1});
  assert.equal(garage.objects.filter(o=>o.piece==="parking-bay").length,128);
  assert.equal(at(garage,"park-b1-edge-W").piece,"garage-parapet");
  assert.equal(at(garage,"park-p1-well-edge").piece,"garage-parapet");
  assert.equal(at(garage,"park-p2-edge-E").piece,"highway-guardrail");
  assert.ok(at(garage,"park-p2-band-E").position[1]<4);
  assert.deepEqual(rebuildRails(garage).doc,garage);
});

test("a locked fascia, changed wall or explicit damage policy prevents replacement",()=>{
  const wall = colliderBox("land-3-park-p1-edge-E","garage-parapet",[9.284,0,-32.9456],[.28,1.05,55.8912],"#b6b6ad");
  const band = colliderBox("land-3-park-p1-band-E","garage-fascia",[9.464,.73,-32.9456],[.12,.26,55.8912],"#4bc3a4",0,false);
  wall.name="Street · edge E";
  band.name="Street · band E";
  const source=group([band,wall]);
  assert.equal(rebuildRails(source).panels,16);
  for (const edit of [
    (b)=>b.locked=true, (b)=>b.position[1]=.8, (b,w)=>w.size[2]=56,
    (b,w)=>w.destruction={enabled:false,hp:5,smallArms:1,cannon:1,bomb:1,rubble:"clear"},
  ]) {
    const custom=structuredClone(source);
    edit(...custom.objects);
    assert.deepEqual(rebuildRails(custom).doc,custom);
  }
});

test("legacy Regional Drive loses only coincident duplicate colliders with live native shoulders",()=>{
  const bridge=at(regionalDrive(),"viaduct");
  const old=[-1,1].map(side=>colliderBox("regional-bridge-"+side,"highway-guardrail",
    [-680+side*5.91,0,188],[240,1.05,.4],"#9da9aa",90));
  const source=group([bridge,...old]);
  const {doc,removed}=rebuildRails(source);
  assert.equal(removed,2);
  assert.deepEqual(doc.objects,[bridge]);
  assert.deepEqual(doc.groups[0].objectIds,[bridge.id]);
  assert.equal(railCount(source.objects)-railCount(doc.objects),134);
  assert.equal(rebuildRails(doc).removed,0);
  for (const edit of [b=>b.model.visible.walls=false,b=>b.model.collision.walls=false,b=>b.position[2]++]) {
    const custom=structuredClone(source);
    edit(custom.objects[0]);
    assert.deepEqual(rebuildRails(custom).doc,custom);
  }
  old[0].locked=true;
  assert.equal(rebuildRails(source).removed,1);
});

test("an over-budget rail rebuild fails atomically",()=>{
  const wall = colliderBox("coast-18-tile-0-0","coastal-wall",[0,0,0],[40,1,2/3],"#7d8994");
  wall.name="Bridge parapet";
  const deck = colliderBox("coast-17-tile-0-0","coastal-bridge",[0,-.6,12],[40,.6,70/3]);
  const source=parseLayout(group([wall,deck,...Array.from({length:32},(_,i)=>
    colliderBox("already-fitted-"+i,"highway-guardrail",[0,0,i],[460,1.05,.4]))]));
  assert.equal(railCount(source.objects),4096);
  assert.throws(()=>rebuildRails(source),/4096 fitted/);
  assert.equal(source.objects[0].piece,"coastal-wall");
});

test("Summit plants both banks against exported ground while keeping the grade separation clear",()=>{
  for(const biome of ["forest","hills","desert"]) {
    const doc=mountainPass({seed:41,biome,levels:2,flicker:false});
    const floor=landSurvey(doc.objects), crossing=at(doc,"cross-street-0").position[2];
    const props=doc.objects.filter(o=>o.id.startsWith("pass-prop-"));
    const trees=props.filter(o=>o.piece==="scenic-pine");
    assert.ok(props.length<=1400 && props.length>trees.length);
    assert.ok(biome==="forest"?trees.length>1000:biome==="hills"?trees.length>300 && trees.length<600:!trees.length);
    for(const side of [-1,1]) assert.ok(props.filter(o=>o.position[0]*side>0).length>props.length*.35);
    let steep=0;
    for(const {piece,position:[x,y,z],size:[w,h,d],solid} of props) {
      const ground=floor(x,z), rock=piece==="scenic-rock";
      assert.ok(!solid && ground>=-3 && Math.abs(y+(rock?h*.35:.28)-ground)<1e-6);
      const radius=Math.hypot(w,d)/2;
      assert.ok(Math.abs(x)-radius>19);
      assert.ok(Math.abs(x)-radius>56 || Math.abs(z-crossing)-radius>6);
      if(Math.hypot(floor(x+1,z)-ground,floor(x,z+1)-ground)>1) {
        assert.ok(rock);
        steep++;
      }
    }
    assert.ok(steep>0);
  }
});

test("both Summit generations rebuild with the original bays, biome, light circuit and seed",()=>{
  // Last retained IDs and roots from the original generator at a90a645.
  for(const [recipe,last,root] of [
    [{seed:41,biome:"forest",levels:2,flicker:false},1622,[160.228159,73.073798,387.683555]],
    [{seed:0,biome:"desert",levels:1,flicker:true},274,[41.597058,-2.950524,384.710425]],
    [{seed:0xffffffff,biome:"hills",levels:2,flicker:true},538,[51.790337,.715762,391.163065]],
  ]) {
    const expected=mountainPass({...recipe,ridgeLoop:true});
    const legacy=legacySummit(recipe);
    assert.equal(legacy.objects.at(-1).id,"pass-prop-"+last);
    assert.deepEqual(legacy.objects.at(-1).position.map(n=>Number(n.toFixed(6))),root);
    for(const source of [legacy,mountainPass(recipe)]) {
      const saved=JSON.parse(JSON.stringify(source));
      const loop=rebuildSummit(saved);
      assert.deepEqual(loop,expected);
      assert.deepEqual(saved,source);
      assert.deepEqual(parkingReturns(loop.objects),parkingReturns(saved.objects));
      assert.throws(()=>rebuildSummit(loop),/already has a ridge loop/);
    }
  }
});

test("Summit rebuild refuses touched scenery, ownership and road edits without changing the draft",()=>{
  const recipe={seed:0,biome:"desert",levels:1,flicker:false};
  for(const [generate,edits] of [
    [legacySummit,[
      doc=>at(doc,"pass-prop-0").position[1]+=.000001,
      doc=>at(doc,"slope-2-3").locked=true,
      doc=>doc.objects.pop(),
      doc=>doc.groups[0].objectIds.reverse(),
    ]],
    [mountainPass,[
      doc=>at(doc,"pass-prop-0").locked=true,
      doc=>at(doc,"slope-0-0").terrain.points[3][1]+=.001,
      doc=>doc.objects.splice(doc.objects.findIndex(o=>o.id==="slope-2-2"),1),
      doc=>at(doc,"viaduct").model.visible.floor=false,
      doc=>doc.objects.push(colliderBox("new-wall","coastal-wall",[12,0,5],[1,3,2])),
      doc=>doc.spawns[0].position[0]++,
      doc=>doc.title="My custom mountain",
    ]],
  ]) {
    const stock=generate(recipe);
    for(const edit of edits) {
      const draft=structuredClone(stock);
      edit(draft);
      const before=structuredClone(draft);
      assert.throws(()=>rebuildSummit(draft),/edited|original Summit Crossing/);
      assert.deepEqual(draft,before);
    }
  }
});
