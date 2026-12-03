import test from "node:test";
import assert from "node:assert/strict";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, parseLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { valleyDefault, varyValley } from "../src/worldBuilder/document/valleyProfile.ts";
import { riverValley, valleyAlignment, valleyMap, valleyStats } from "../src/worldBuilder/generation/riverValley.ts";
import { reviewValley } from "../src/worldBuilder/generation/valleyRevision.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { makeWorldProject, parseStoredWorldProject } from "../src/worldBuilder/state/worldProjectStorage.ts";

const initial = riverValley();
const update = change => {
  const next = structuredClone(valleyDefault);
  Object.assign(next.points[4],change);
  return next;
};
const close = (a,b) => assert.ok(Math.abs(a-b)<.0001, a+" differs from "+b);

test("handles and realized surfaces survive export, browser storage and independent reopening",()=>{
  assert.deepEqual(initial,riverValley());
  assert.deepEqual(parseLayoutText(layoutJSON(initial)),initial);
  assert.deepEqual(parseMapText(mapExport(valleyMap(initial))).authored_layout,initial);
  const record=makeWorldProject({name:initial.title,source:valleyMap(initial)});
  assert.deepEqual(parseStoredWorldProject(JSON.parse(JSON.stringify(record))).document.authored_layout,initial);
  const fixed=update({pinned:true});
  const alternate=varyValley(fixed);
  assert.deepEqual(alternate.points[4],fixed.points[4]);
  assert.notDeepEqual(alternate.points[3],fixed.points[3]);
  assert.deepEqual(varyValley(fixed),alternate);
  for (const broken of [{version:0},{points:[]},{crossing:9}, {seed:Infinity}])
    assert.throws(()=>parseLayout({...initial,valley:{...fixed,...broken}}));
  for (const bad of [{width:0},{peak:120},{offset:NaN},{bank:1},{pinned:1}])
    assert.throws(()=>parseLayout({...initial,valley:update(bad)}));
});

test("level open water reaches both banks and only raised road spans cross the river",()=>{
  let recipe=valleyDefault;
  for (const crossing of [0,2,4,6,4,2,6,0,2,4,6,4]) {
    recipe={...recipe,crossing};
    const {doc}=reviewValley(emptyLayout("harbor_loop"),recipe);
    const rows=valleyAlignment(recipe),stats=valleyStats(rows);
    assert(stats.grade<=.12);
    assert.equal(Boolean(stats.crossing),Boolean(crossing));
    assert.equal(doc.ground,false);
    assert.equal(doc.repeat,false);
    const sections=doc.objects.filter(o=>o.terrain);
    const water=doc.objects.filter(o=>o.piece==="coastal-water-visual");
    const roads=doc.objects.filter(o=>o.piece==="excavated-road");
    assert.equal(water.length,120);
    assert.equal(sections.length,8);
    assert.equal(roads.length,96);
    const vertex=(o,p)=>p.map((v,i)=>o.position[i]+v*o.size[i]);
    for (const [i,o] of sections.slice(1).entries()) {
      const prev=sections[i], columns=o.terrain.columns;
      for(let j=0;j<columns;j++) {
        const a=vertex(prev,prev.terrain.points.at(j-columns)),b=vertex(o,o.terrain.points[j]);
        for(let k=0;k<3;k++) close(a[k],b[k]);
      }
    }
    let wet=0;
    for(const [i,row] of rows.entries()) {
      const {x,z,half,road}=row;
      for(const bank of [-half,0,half]) assert.equal(waterSurfaceAt(water,x+bank,z),0);
      for(const edge of [-4.5,0,4.5]) if(waterSurfaceAt(water,road[0]+edge,z)!==null) {
        assert(road[1]-.5>=7,"bridge clearance under seven metres");
        wet++;
      }
      if(i===roads.length) continue;
      const run=excavationRun(roads[i]);
      for(let j=0;j<3;j++) { close(run.a[j],road[j]); close(run.b[j],rows[i+1].road[j]); }
    }
    assert.equal(wet>0,Boolean(crossing));
    for(const o of doc.objects.filter(o=>o.piece==="bridge-pier"))
      for (const dx of [-1.4,1.4]) for(const dz of [-1.4,1.4])
        assert.equal(waterSurfaceAt(water,o.position[0]+dx,o.position[2]+dz),null);
    const {lanes}=buildDrivingMap(doc.objects);
    assert.equal(lanes.length,192);
    assert.equal(lanes.filter(l=>l.next.length===0).length,2);
    assert(lanes.every(l=>l.next.length<=1));
    assert(doc.objects.length<=2048 && Buffer.byteLength(mapExport(valleyMap(doc)))<=2*1024*1024);
    recipe=varyValley(recipe);
  }
});

test("a ridge edit leaves water and pavement alone and a bend updates nearby geometry without mutating the base",()=>{
  const saved=structuredClone(initial);
  const hill=reviewValley(initial,update({peak:60}));
  assert.equal(hill.roads,0);
  assert.equal(hill.water,0);
  assert(hill.sectors>0 && hill.sectors<=4);
  const bend=reviewValley(initial,update({offset:-14}));
  assert(bend.water>0 && bend.water<120 && bend.roads>0 && bend.roads<96);
  assert.deepEqual(bend.reaches,[2,3,4,5]);
  assert.deepEqual(initial,saved);
  const lookup=(d,id)=>d.objects.find(o=>o.id===id);
  assert.deepEqual(lookup(bend.doc,"vale-sector-0"),lookup(initial,"vale-sector-0"));
  assert.notDeepEqual(lookup(bend.doc,"vale-sector-3"),lookup(initial,"vale-sector-3"));
  const back=reviewValley(bend.doc,initial.valley).doc;
  assert.deepEqual(new Map(back.objects.map(o=>[o.id,o])),new Map(initial.objects.map(o=>[o.id,o])));
});

test("protect custom pieces, renamed districts, locks, deleted pieces, moved spawns and obstructed lanes",()=>{
  const edited=structuredClone(initial), next=update({offset:-11});
  edited.title="My custom valley";
  edited.groups[0].name="Old valley road";
  edited.spawns[0].position=[1,8,10];
  const unrelated=colliderBox("custom","wall",[210,80,110],[1,2,3]);
  edited.objects.push(unrelated);
  edited.objects.find(o=>o.id==="vale-sector-0").locked=true;
  const {doc}=reviewValley(edited,next);
  assert.equal(doc.title,edited.title);
  assert.equal(doc.groups[0].name,"Old valley road");
  assert.deepEqual(doc.objects.find(o=>o.id==="custom"),unrelated);
  assert.deepEqual(doc.spawns,edited.spawns);
  assert.equal(doc.objects.find(o=>o.id==="vale-sector-0").locked,true);
  const world=structuredClone(initial);
  const affected=world.objects.find(o=>o.id==="vale-sector-3");
  affected.locked=true;
  assert.throws(()=>reviewValley(world,next),/locked/);
  const fork=reviewValley(world,next,true);
  assert.equal(fork.fresh,true);
  assert.equal(fork.base,world);
  assert.deepEqual(fork.doc,riverValley(next));
  assert.equal(affected.locked,true);
  affected.locked=false;affected.position[1]++;
  assert.throws(()=>reviewValley(world,next),/edited/);
  world.objects=world.objects.filter(o=>o!==affected);
  assert.throws(()=>reviewValley(world,next),/removed/);
  const [x,y,z]=valleyAlignment(next)[48].road;
  const block=colliderBox("block","wall",[x,y,z],[18,4,18]);
  assert.throws(()=>reviewValley({...initial,objects:[...initial.objects,block]},next),/blocked/);
});
