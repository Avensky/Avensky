import assert from "node:assert/strict";
import test from "node:test";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { createScope } from "../src/worldBuilder/document/layoutScopes.ts";
import { furnishings, furnishingFor, worldApproaches } from "../src/worldBuilder/generation/furnishing.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { localBounds } from "../src/worldBuilder/roads/layoutSnapping.ts";

const blank = () => emptyLayout("furnishing_test");
const zero = [0, 0, 0];
const near = (v,e) => assert.ok(Math.abs(v-e)<1e-5, v+" vs "+e);
const stamp = (id, base=blank(), origin=zero, yaw=0) => placeSceneKit(base,id,null,origin,yaw);

test("furnishing uses catalog members and independently editable transforms on every floor", () => {
  assert.deepEqual(furnishings.map(k=>k.members.length),[3,5,7,2,3,6]);
  for (const kit of furnishings) for (const yaw of [0,45,90,187,-90]) {
    const {layout,groupId}=stamp(kit.id,blank(),[7,3,-6],yaw);
    const a=yaw*Math.PI/180;
    for (const [index,m] of layout.objects.entries()) {
      const authored=kit.members[index];
      near(m.position[1]+localBounds(m).min[1],3);
      near(m.position[0],7+authored.x*Math.cos(a)+authored.z*Math.sin(a));
      near(m.position[2],-6-authored.x*Math.sin(a)+authored.z*Math.cos(a));
      assert.ok(m.model && m.solid);
    }
    assert.equal(layout.groups[0].id,groupId);
    assert.deepEqual(layout.groups[0].objectIds,layout.objects.map(o=>o.id));
    assert.deepEqual(parseLayoutText(layoutJSON(layout)),layout);
    const first=layout.objects[0];
    const edited=updatePiece(layout,first.id,{position:[20,3,20]});
    assert.deepEqual(edited.objects.slice(1),layout.objects.slice(1));
  }
});

test("chairs face the table, and the stools and fridge retain the loft's measured offsets", () => {
  for (const n of [2,4,6]) {
    const [table,...chairs]=stamp("dining-"+n).layout.objects;
    assert.equal(chairs.length,n);
    for (const chair of chairs) {
      const [x,,z]=chair.position, a=chair.yaw*Math.PI/180;
      const depth=x*Math.cos(a)-z*Math.sin(a);
      near(depth, (table.size[Math.abs(x)>.1?0:2]+chair.size[0])/2+.035);
    }
  }
  const [island,stools,fridge]=stamp("kitchen-with-fridge").layout.objects;
  near(stools.position[2]-island.position[2],-.690767);
  near(fridge.position[2]-island.position[2],2.370577);
});

test("standing areas reject a blocker, including at an arbitrary rotation, without partial edits", () => {
  for (const kit of furnishings) for (const yaw of [0,37]) {
    for (const pad of worldApproaches(kit,zero,yaw)) {
      const doc=addPiece(blank(),"stage-prop-49",pad.position,0);
      const before=structuredClone(doc);
      assert.throws(()=>stamp(kit.id,doc,zero,yaw),/blocks/);
      assert.deepEqual(doc,before);
    }
  }
});

test("nearby fit is opt-in, deterministic and keeps the original elevation and rotation", () => {
  const anchor=[0,3,0], yaw=30;
  const pad=worldApproaches(furnishingFor("dining-2"),anchor,yaw)[0];
  const doc=addPiece(blank(),"stage-prop-49",pad.position,0);
  const fit=()=>placeSceneKit(doc,"dining-2",null,anchor,yaw,0,true);
  assert.throws(()=>stamp("dining-2",doc,anchor,yaw),/blocks/);
  const found=fit();
  assert.deepEqual(fit(),found);
  assert.equal(found.origin[1],3);
  const distance=Math.hypot(found.origin[0],found.origin[2]);
  assert.ok(distance>0 && distance<=1.000001);
  assert.equal(found.yaw,yaw);
  assert.deepEqual(stamp("dining-2",doc,found.origin,yaw).layout,found.layout);
  const blocked=addPiece(blank(),"wall",zero,0);
  assert.throws(()=>placeSceneKit(blocked,"dining-6",null,zero,0,0,true),/No clear spot/);
});

test("floor contact is allowed, stacked rooms stay independent, and existing model geometry blocks duplicates", () => {
  const floor=addPiece(blank(),"floor",[0,-.4,0],0);
  const placed=stamp("garage-studio",floor).layout;
  assert.throws(()=>stamp("garage-studio",placed),/blocks/);
  assert.equal(stamp("garage-studio",placed,[0,3,0]).layout.objects.length,13);
  const fridge=addPiece(blank(),"prefab-loft13-refrigerator",zero,30);
  assert.throws(()=>stamp("dining-2",fridge),/blocks/);
  let doc=blank();
  for (const kind of ["district","block","building"])
    doc=createScope(doc,{kind,name:kind,parentId:doc.groups?.at(-1)?.id??null});
  const room=placeSceneKit(doc,"dining-4",doc.groups.at(-1).id,zero);
  assert.equal(room.layout.groups.length,3);
  assert.equal(room.layout.groups.at(-1).objectIds.length,5);
});

// Independent top-down check. A square of half-width .32 m encloses
// the walking capsule. Every route can be traversed in either direction.
test("a clear entrance connects to each task point in six reference rooms", () => {
  for (const kit of furnishings) {
    const room=kit.id==="garage-studio"?[3.7,2.9]:[3.8,3.8];
    const obstacles=stamp(kit.id).layout.objects.map(o=>{
      const [x,,z]=o.position;
      const [w,,d]=o.size;
      const side=Math.abs(o.yaw)===90;
      return {x,z,rx:(side?d:w)/2+.32,rz:(side?w:d)/2+.32};
    });
    const queue=[[0,Math.round((-room[1]+.4)*10)]], seen=new Set();
    for (let i=0;i<queue.length;i++) {
      const [x,z]=queue[i], key=x+","+z;
      if(seen.has(key)||Math.abs(x/10)>room[0]-.32||Math.abs(z/10)>room[1]-.32)continue;
      if(obstacles.some(o=>Math.abs(o.x-x/10)<o.rx&&Math.abs(o.z-z/10)<o.rz))continue;
      seen.add(key);
      queue.push([x-1,z],[x+1,z],[x,z-1],[x,z+1]);
    }
    for(const p of kit.approaches)assert.ok(seen.has(Math.round(p.x*10)+","+Math.round(p.z*10)),kit.name+" / "+p.label);
  }
});
