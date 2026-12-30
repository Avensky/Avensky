import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {Box3, Vector3} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {vehicleModelUrl} from "../src/vehicles/assetCatalog.ts";

// Measure connected paint islands on the pinned model, including UV seams.
function measure(mesh, weld) {
  const {index, attributes:{position:p}} = mesh.geometry;
  const parent = Array.from({length:p.count}, (_,i)=>i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const join = (a,b) => { parent[find(a)] = find(b); };
  const byPoint = new Map();
  if (weld) for (let i=0; i<p.count; i++) {
    const point = new Vector3().fromBufferAttribute(p,i).toArray().join();
    if (byPoint.has(point)) join(i,byPoint.get(point));
    byPoint.set(point,i);
  }
  for (let i=0; i<index.count; i+=3) {
    join(index.getX(i),index.getX(i+1));
    join(index.getX(i),index.getX(i+2));
  }
  const islands = new Map();
  for (let i=0; i<p.count; i++) {
    const id = find(i);
    if (!islands.has(id)) islands.set(id, {bounds:new Box3(), ranges:[]});
    const {bounds,ranges} = islands.get(id);
    bounds.expandByPoint(new Vector3().fromBufferAttribute(p,i));
    if (ranges.at(-1)?.[1] === i-1) ranges.at(-1)[1] = i;
    else ranges.push([i,i]);
  }
  for (const {bounds,ranges} of islands.values()) {
    const mm = v=>v.toArray().map(x=>Math.round(x*1000));
    console.log("Paint island",mesh.name,weld,JSON.stringify(ranges),mm(bounds.min).join(),mm(bounds.max).join());
  }
}

test("Camaro deck and mirror paint island bounds",async t=>{
  const file=await readFile(new URL("../public"+vehicleModelUrl("camaro"),import.meta.url));
  if (file.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate Camaro");
  const {scene}=await loadVehicleGeometry(file);
  const rear=scene.getObjectByName("TRUNK_WING");
  assert.equal(rear.geometry.attributes.position.count,1003);
  for (const weld of [true,false]) measure(rear,weld);
  for (const name of ["MIRROR_LEFT","MIRROR_LEFT_2","MIRROR_LEFT_3"]) {
    const mesh=scene.getObjectByName(name);
    console.log("Mirror material",name,mesh.material.name);
    measure(mesh,true);
  }
});
