import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { mountPatrolKit, patrolKits } from "../src/vehicles/tools/patrolKit.ts";
import { plateHolders } from "../src/vehicles/cosmetics/plateFits.ts";
import { mountLicensePlate, patrolUnits } from "../src/vehicles/cosmetics/licensePlate.ts";

function canvas(t) {
  const original = globalThis.document;
  const labels = [];
  globalThis.document = { createElement: () => {
    const canvas = {};
    canvas.getContext = () => new Proxy({
      canvas, fillText(text) { labels.push(text); },
      createLinearGradient: () => ({ addColorStop(){} }),
    }, {get: (obj,key) => obj[key] ?? (()=>{})});
    return canvas;
  }};
  t.after(()=>{if (original) globalThis.document=original; else delete globalThis.document;});
  return labels;
}

for (const [id,fit] of patrolKits) test(id+" keeps factory and custom finishes isolated", t=>{
  const labels=canvas(t);
  const root=new Group();
  const stock=new MeshStandardMaterial({name:fit.paint,color:0xac8021});
  const shell=new Mesh(new BoxGeometry(),stock);
  root.add(shell);
  const doors=fit.doors.map(name=>{
    const door=shell.clone();
    door.name=name;
    return door;
  });
  root.add(...doors.slice(1));
  assert.equal(mountPatrolKit(root,id),undefined);
  root.add(doors[0]);
  const first=root.clone(true);
  for (const painted of [false,true]) {
    const kit=mountPatrolKit(root,id,painted);
    assert.ok(kit);
    assert.equal(first.getObjectByName(fit.doors[0]).material,stock);
    assert.equal(shell.material===stock,painted);
    assert.equal(stock.color.getHex(),0xac8021);
    assert.ok(labels.includes("POLICE") && labels.includes(patrolUnits.get(id)));
    for(const d of doors) {
      assert.notEqual(d.material,stock);
      assert.equal(d.material.map,doors[0].material.map);
      const shader={uniforms:{}, vertexShader:"#include <uv_vertex>"};
      d.material.onBeforeCompile(shader,{});
      assert.match(shader.vertexShader,/vMapUv =/);
      assert.ok(shader.uniforms.patrolFrame.value.elements.every(Number.isFinite));
    }
    const red=root.getObjectByName("Patrol red"), blue=root.getObjectByName("Patrol blue");
    assert.ok(kit.update(0,true,false) && red.material.opacity>blue.material.opacity);
    assert.ok(kit.update(1/3,true,false) && red.material.opacity<blue.material.opacity);
    assert.equal(kit.update(1,true,true),false);
    assert.equal(red.material.opacity,blue.material.opacity);
    assert.equal(kit.update(2,false,false),false);
    assert.ok(!red.visible && !blue.visible);
    kit.dispose();
    assert.ok(!root.getObjectByName("Patrol lightbar"));
    assert.ok(doors.every(d=>d.material===stock));
    assert.equal(shell.material,stock);
  }
});

// Optional original assets are supplied privately, never checked in.
for (const [id,path] of [
  ["stage-nissan-gt-r-black-edition",process.env.AVENSKY_PATROL_GLB],
  ["review-camry-xv70-hybrid",process.env.AVENSKY_CAMRY_GLB],
  ["review-fortuner-sigma4",process.env.AVENSKY_SIGMA4_GLB],
]) if(path) test(id+" covers the two factory registrations",async t=>{
  const {scene}=await loadVehicleGeometry(await readFile(path));
  const labels=canvas(t);
  const mounted=patrolKits.has(id)?mountPatrolKit(scene,id):mountLicensePlate(scene,id,{});
  assert.ok(mounted && labels.includes("SD "+patrolUnits.get(id)));
  scene.updateMatrixWorld(true);
  for (const holder of plateHolders(id)) for(const f of holder.faces){
    const side=Math.sign(f.z);
    for (const x of [-.46,0,.46]) for (const y of [-.44,0,.44]){
      const ray=new Raycaster(new Vector3((f.x+side*x*f.width)/1000,(f.y+y*f.height)/1000,3*side),new Vector3(0,0,-side));
      const hits=ray.intersectObject(scene,true);
      const top=hits[0], surface=hits.find(h=>h.object!==top.object);
      assert.match(top.object.name,/^custom-(rear|front)-plate$/);
      assert.ok(Math.abs(top.uv.x-.5-x)<.003);
      assert.ok(surface.distance-top.distance<.01);
    }
  }
  mounted.dispose();
  assert.ok(!scene.getObjectByName("custom-front-plate") && !scene.getObjectByName("custom-rear-plate"));
});
