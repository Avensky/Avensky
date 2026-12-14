import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { cityShellGeometry, cityShells } from "../src/worldBuilder/models/cityShellGeometry.ts";
import { cityScenePool } from "../src/worldBuilder/models/cityScenePool.ts";

test("both independent levels keep the tower offset of the source model and five-face atlas coordinates", () => {
  const root = new Group(), mat = new MeshBasicMaterial();
  const base = new Mesh(new BoxGeometry(10,4,8,10,4,8), mat); base.position.y = 2; root.add(base);
  const tower = new Mesh(new BoxGeometry(3,8,3,3,8,3), mat); tower.position.set(-3,8,2); root.add(tower);
  const [far, middle] = cityShells(root, { size:[10,12,8], origin:[0,0,0], source_scale:1 });
  assert.ok(far.indices.length < middle.indices.length);
  for (const shell of [far, middle]) {
    const g = cityShellGeometry(shell), position = g.getAttribute("position"), uv = g.getAttribute("uv");
    assert.ok([...position.array].every(Number.isFinite));
    assert.ok([...uv.array].every(v => v >= 0 && v <= 1));
    const roof = [];
    for(let i=0;i<position.count;i++) if (position.getY(i) > .91) roof.push(position.getX(i));
    assert.ok(roof.length >= 3 && Math.max(...roof) < 0, "the upper tower is offset to the left at both levels");
    assert.equal(uv.count,position.count); g.dispose();
  }
});

test("a parked driver refines after a failed fetch; instances share the retry and release", async () => {
  const watch = cityScenePool(2);
  const released = [], seen = [[],[]];
  let attempts = 0, recovered;
  const result = new Promise(resolve => { recovered = resolve; });
  const load = async () => { if (++attempts === 1) throw Error("temporary"); return "facade"; };
  const a = watch("hash", load, s => released.push(s), s => seen[0].push(s));
  const b = watch("hash", load, s => released.push(s), s => { seen[1].push(s); if(s) recovered(); });
  await result; a(); assert.deepEqual(released, []); b();
  assert.equal(attempts, 2); assert.deepEqual(seen, [[undefined,"facade"],[undefined,"facade"]]);
  assert.deepEqual(released,["facade"]);
});

test("leaving during a failure cancels its retry; returning rechecks the source", async () => {
  const watch = cityScenePool(5);
  let attempts=0, report;
  const failed = new Promise(resolve => { report=resolve; });
  const stop = watch("same", async () => { attempts++; throw Error("offline"); }, () => {}, report);
  await failed; stop();
  await new Promise(resolve => setTimeout(resolve,16));
  assert.equal(attempts,1);
  let receive;
  const available = new Promise(resolve => { receive=resolve; });
  const back = watch("same", async () => { attempts++; return "installed"; }, () => {}, receive);
  assert.equal(await available,"installed"); assert.equal(attempts,2); back();
});

test("the skyline ground keeps authored yaw, elevation and grade and yields to each local tile", async () => {
  const { cityBackdrop } = await import("../src/world/cityBackdrop.ts");
  const water = {piece:"excavated-water",position:[10,-4,0],yaw:90,size:[20,2,4],color:"#557788",
    parts:[{shape:"box",solid:false,position:[0,.5,0],size:[1,1,1]}]};
  const slope = {piece:"terrain-grid",position:[0,1,0],size:[8,6,8],yaw:0,color:"#778855",
    terrain:{columns:2,points:[[-.5,0,-.5],[.5,1,-.5],[-.5,0,.5],[.5,1,.5]]}};
  const {geometry,update} = cityBackdrop([water,slope]);
  const p = geometry.getAttribute("position");
  assert.deepEqual([p.getX(0),p.getY(0),p.getZ(0)], [8,-2,10]);
  assert.equal(p.getY(9),7);
  update(new Set([water]),0,0,4000);
  assert.equal(geometry.drawRange.count,6);
  assert.ok(Array.from(geometry.index.array.slice(0,6)).every(i => i>=8));
  update(new Set(),0,0,4000); assert.equal(geometry.drawRange.count,36);
  update(new Set(),40,40,1600); assert.equal(geometry.drawRange.count,0);
  geometry.dispose();
});
