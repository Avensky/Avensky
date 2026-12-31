import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, parseLayout, layoutJSON, parseLayoutText, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { valleyDefault, varyValley } from "../src/worldBuilder/document/valleyProfile.ts";
import { riverValley, valleyAlignment, valleyMap, valleyStats } from "../src/worldBuilder/generation/riverValley.ts";
import { reviewValley } from "../src/worldBuilder/generation/valleyRevision.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { makeWorldProject, parseStoredWorldProject } from "../src/worldBuilder/state/worldProjectStorage.ts";
import { streetTree } from "../src/worldBuilder/scene/streetTree.ts";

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
  assert.equal(parseMapText(mapExport(valleyMap(initial))).authored_layout.valley.scenery,2);
  for (const broken of [{version:0},{scenery:1},{scenery:3},{scenery:null},{points:[]},{crossing:9}, {seed:Infinity}])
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
    const water=doc.objects.filter(o=>o.piece==="excavated-water");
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

test("the saved pre-scenery draft reopens exactly and upgrades only through reviewed changes",()=>{
  // Exported before this change from 1e5191e0. This is an actual older saved
  // layout, not a fixture generated by the implementation under test.
  const legacy=parseLayoutText(gunzipSync(readFileSync(new URL("./fixtures/river-valley-v1.json.gz",import.meta.url))).toString());
  const before=structuredClone(legacy);
  assert.equal(legacy.valley.scenery,undefined);
  assert.deepEqual(riverValley(legacy.valley),legacy);
  const upgraded=reviewValley(legacy,legacy.valley);
  assert.equal(upgraded.doc.valley.scenery,2);
  assert.equal(upgraded.roads,0);
  assert.equal(upgraded.water,120);
  assert.equal(upgraded.sectors,8);
  assert.deepEqual(upgraded.doc,riverValley({...legacy.valley,scenery:2}));
  assert.deepEqual(legacy,before);
  const edited=structuredClone(legacy);
  const retained=edited.objects.find(o=>o.id==="vale-road-0");
  retained.locked=true;
  edited.groups[0].name="Keep my road name";
  edited.spawns[0].position=[1,8,10];
  edited.objects.push(colliderBox("custom","wall",[210,80,110],[1,2,3]));
  const {doc}=reviewValley(edited,edited.valley);
  assert.deepEqual(doc.objects.find(o=>o.id===retained.id),retained);
  assert.deepEqual(doc.spawns,edited.spawns);
  assert.equal(doc.groups[0].name,edited.groups[0].name);
  assert.deepEqual(doc.objects.find(o=>o.id==="custom"),edited.objects.at(-1));
  for (const id of ["vale-sector-0","vale-water-40"]) {
    const changed=structuredClone(legacy);
    changed.objects.find(o=>o.id===id).color="#ac38d7";
    assert.throws(()=>reviewValley(changed,changed.valley),/edited, locked or removed/);
    changed.objects=changed.objects.filter(o=>o.id!==id);
    assert.throws(()=>reviewValley(changed,changed.valley),/edited, locked or removed/);
    const separate=reviewValley(changed,changed.valley,true);
    assert.equal(separate.base,changed);
    assert.deepEqual(separate.doc,riverValley({...legacy.valley,scenery:2}));
  }
});

test("shallow bank triangles vary along the reach while the road shelf and mountain planting stay put",()=>{
  const legacyRecipe={...valleyDefault};delete legacyRecipe.scenery;
  const old=riverValley(legacyRecipe), rows=valleyAlignment(valleyDefault);
  const vertex=(o,p)=>p.map((v,i)=>o.position[i]+v*o.size[i]);
  const heights=[];
  for (let sector=0;sector<8;sector++) {
    const patch=initial.objects.find(o=>o.id==="vale-sector-"+sector);
    const previous=old.objects.find(o=>o.id===patch.id);
    const points=patch.terrain.points, cols=patch.terrain.columns;
    assert.equal(cols,33);
    for (let n=0;n<=12;n++) {
      const start=n*cols, row=rows[sector*12+n];
      for (const j of [13,19]) close(vertex(patch,points[start+j])[1],0);
      for (const j of [14,18]) close(vertex(patch,points[start+j])[1],-1.35);
      for (const j of [12,20]) {
        const height=vertex(patch,points[start+j])[1];
        assert(height>.2 && height<.8,"no tall vertical shoreline");
        heights.push(height);
      }
      // Four original shelf points on either side still support the road.
      for (const [now,then] of [[7,7],[8,8],[9,9],[10,10],[22,18],[23,19],[24,20],[25,21]]) {
        const a=vertex(patch,points[start+now]),b=vertex(previous,previous.terrain.points[n*29+then]);
        for(let k=0;k<3;k++) close(a[k],b[k]);
      }
      close(vertex(patch,points[start+13])[0],row.left[0]);
      close(vertex(patch,points[start+19])[0],row.right[0]);
    }
  }
  assert(Math.max(...heights)-Math.min(...heights)>.3);
  const oldProps=old.objects.filter(o=>o.id.startsWith("vale-prop-"));
  assert.deepEqual(initial.objects.filter(o=>o.id.startsWith("vale-prop-")),oldProps);
  assert(initial.objects.some(o=>o.id.startsWith("vale-bank-tree-")));
  assert(initial.objects.some(o=>o.id.startsWith("vale-bank-rock-")));
});

test("bank tree crowns clear the rendered graded bridge deck at each crossing",()=>{
  const geometry=streetTree(), points=geometry.attributes.position;
  for (const crossing of [0,2,4,6]) {
    const doc=riverValley({...valleyDefault,crossing});
    const roads=doc.objects.filter(o=>o.piece==="excavated-road").map(road=>({
      ...partTransform(road,road.parts[0]),rise:(road.parts[0].rise ?? 0)*road.size[1],id:road.id,
    }));
    for (const tree of doc.objects.filter(o=>o.id.startsWith("vale-bank-tree-"))) {
      const angle=tree.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      for (let i=0;i<points.count;i++) {
        const x=tree.position[0]+points.getX(i)*tree.size[0]*c+points.getZ(i)*tree.size[2]*s;
        const y=tree.position[1]+points.getY(i)*tree.size[1];
        const z=tree.position[2]-points.getX(i)*tree.size[0]*s+points.getZ(i)*tree.size[2]*c;
        for (const deck of roads) {
          const dx=x-deck.position[0],dz=z-deck.position[2],c=Math.cos(deck.yaw),s=Math.sin(deck.yaw);
          const lx=c*dx-s*dz,lz=s*dx+c*dz;
          if (Math.abs(lx)>=deck.size[0]/2 || Math.abs(lz)>=deck.size[2]/2) continue;
          const center=deck.position[1]+deck.rise*lx/deck.size[0];
          assert(y<center-deck.size[1]/2 || y>center+deck.size[1]/2,
            `${tree.id} intersects ${deck.id} at crossing ${crossing}`);
        }
      }
    }
  }
  geometry.dispose();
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
