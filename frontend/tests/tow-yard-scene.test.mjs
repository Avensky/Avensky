import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Mesh, Vector3 } from "three";
import { bedManifest, freightModel, sharedLoadLimit } from "../src/world/freightModel.ts";
import { towYard } from "../src/world/towYard.ts";
import { dockMarkings, yardMarkings } from "../src/world/yardMarkings.ts";

test("one local load follows the active ticket even at the public replication limit", () => {
  const publicLoads = Array.from({length: sharedLoadLimit}, (_,i) => ({ player: String(i), offer: "cable" }));
  const board = { loads: publicLoads, freight: { active: { loaded: true, offer: "pumps" } } };
  assert.equal(bedManifest(board, "me").cable.length, sharedLoadLimit);
  assert.deepEqual(bedManifest(board, "me").pumps, ["me"]);
  board.loads = [{player:"me",offer:"cable"}, {player:"them",offer:"pumps"}];
  assert.deepEqual(bedManifest(board, "me"), {pumps:["them","me"], cable:[]});
  board.freight.active.loaded = false;
  assert.deepEqual(bedManifest(board, "me"), {pumps:["them"], cable:[]});
  assert.deepEqual(bedManifest(null, "me"), {pumps:[], cable:[]});
});

test("distinct pumps and cable clear the Sierra cab, bed sides, wheel housings and tailgate", () => {
  for (const [kind, center, height] of [["pumps",-1.48,.883],["cable",-1.88,1.01]]) {
    const model = freightModel(kind);
    model.computeBoundingBox();
    const {min,max} = model.boundingBox;
    assert.ok(min.z >= -2.65 && max.z <= -.97 && Math.abs((min.z+max.z)/2-center) < .01);
    assert.ok(Math.abs(min.y+.12)<.001 && Math.abs(max.y-height)<.001);
    const p = model.attributes.position;
    for (let i=0; i<p.count; i++) {
      assert.ok(Math.abs(p.getX(i)) < (p.getY(i) < .085 ? .6 : .78));
    }
    assert.equal(model.groups.length,0);
    assert.ok(model.index.count/3 < 2000);
    model.dispose();
  }
});

test("yard paint faces arrivals and marks the surveyed bay centers and release office", () => {
  const mesh = new Mesh(yardMarkings());
  const visible = (from,dir) => new Raycaster(new Vector3(...from),new Vector3(...dir),0,20).intersectObject(mesh).length > 0;
  const [gate,,entry] = towYard.entrance;
  assert.ok(visible([gate,6.2,entry+10],[0,0,-1]));
  assert.ok(visible([towYard.counter[0],2.75,towYard.counter[2]],[0,0,1]));
  for (const [x,,z] of [...towYard.bays,towYard.load]) {
    assert.ok(visible([x,2,z+3.25],[0,-1,0]));
    assert.ok(visible([x,1.75,z],[0,0,-1]));
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("both reverse boxes have an open +Z approach, chevrons, and the server footprint", () => {
  for (const [width,length] of [[5.4,10],[4.2,8.6],[3.8,8]]) {
    const mesh = new Mesh(dockMarkings(width,length,true));
    mesh.geometry.computeBoundingBox();
    const {min,max} = mesh.geometry.boundingBox;
    assert.ok(Math.abs(max.x-width/2)<.001 && Math.abs(min.x+width/2)<.001);
    assert.ok(Math.abs(min.z+length/2)<.001 && Math.abs(max.z-length/2-6)<.001);
    const painted = z => new Raycaster(new Vector3(0,1,z),new Vector3(0,-1,0)).intersectObject(mesh).length > 0;
    assert.ok(painted(-length/2+.1));
    assert.ok(painted(-.30));
    assert.equal(painted(length/2-.1),false);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
