import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { roadPartNames, fitRoadParts } from "../src/vehicles/damage/roadPartFits.ts";
import { pilotRoadParts } from "../src/vehicles/damage/pilotRoadParts.ts";
import { batchStaticVehicleMeshes } from "../src/vehicles/tools/staticVehicleBatches.ts";
import { panelMeshNames } from "../src/vehicles/cosmetics/fleetPanelFits.ts";

function triangles(root) {
  let n = 0;
  root.traverseVisible(mesh => {
    if (mesh.isMesh) n += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
  });
  return n;
}

const keys = ["left", "right", "front", "rear", "leftDoor", "rightDoor", "hood"];
const expected = {
  brz: [530,530,4591,3548],
  camaro: [704,532,5070,2636],
  ae86: [3025,3025,17083,5111],
};
for (const model of ["brz", "camaro", "ae86"]) {
  test(model + " binds all seven assemblies after batching and reverses every loss", async t => {
    const bytes = await readFile(new URL("../public" + vehicleModelUrl(model), import.meta.url));
    if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
      return t.skip("Hydrate " + model);
    const {scene: asset} = await loadVehicleGeometry(bytes);
    const root = new Group().add(asset.getObjectByName("VEHICLE_ROOT").clone(true));
    const world = new Scene().add(root);
    const protectedNames = panelMeshNames(model);
    const before = batchStaticVehicleMeshes(root,{protectedNames});
    const oldSaved = before.stats.savedDrawRanges;
    before.dispose();
    const batch = batchStaticVehicleMeshes(root,{protectedNames:[...protectedNames,...roadPartNames(model)]});
    const original = triangles(root);
    const saved = new Map();
    root.traverse(m=>{ if(m.isMesh) saved.set(m,[m.geometry,m.material,m.visible,m.parent]); });
    const fit = fitRoadParts(root,model);
    assert.deepEqual(Object.keys(fit.bindings).sort(),[...keys].sort());
    const all = Object.values(fit.bindings).flat();
    assert.equal(new Set(all).size,all.length);
    assert.equal(triangles(root),original);
    const counts = keys.map(k=>fit.bindings[k].reduce((n,m)=>n+triangles(m),0));
    t.diagnostic('base and pilot saved draws '+[oldSaved,batch.stats.savedDrawRanges]+' · triangles '+counts);
    expected[model].forEach((n,i)=>assert.equal(counts[i],n,keys[i]));
    assert.ok(oldSaved-batch.stats.savedDrawRanges <= (model==="brz" ? 6 : 0));
    fit.dispose();
    const parts = pilotRoadParts(model), tick = n => parts.update(root,world,n,.025);
    for(const [i,key] of keys.entries()) {
      const damage = 3<<(2*i);
      const missing = counts[i] + (i===4 ? counts[0] : i===5 ? counts[1] : 0);
      tick(0); tick(1<<(2*i)); tick(2<<(2*i)); tick(damage);
      const loose=world.getObjectByName("road-debris-"+key);
      assert.ok(loose,key);
      assert.equal(triangles(loose),missing,key);
      assert.equal(triangles(root),original-missing,key);
      tick(0); assert.equal(world.children.length,1); assert.equal(triangles(root),original);
      parts.reset(); tick(damage);
      assert.equal(world.children.length,1,"no replay on reconnect");
      assert.equal(triangles(root),original-missing);
      parts.reset();
    }
    for(const [mesh,[geometry,material,visible,parent]] of saved) {
      assert.equal(mesh.geometry,geometry); assert.equal(mesh.material,material);
      assert.equal(mesh.visible,visible); assert.equal(mesh.parent,parent);
    }
    if(model==='ae86'){
      const mesh=root.getObjectByName("Plane012_5"),source=mesh.geometry;
      mesh.geometry=source.clone();mesh.geometry.index.setX(0,1);
      const changed=fitRoadParts(root,model);
      assert.deepEqual(changed.bindings,{});
      assert.ok(mesh.visible);
      changed.dispose();mesh.geometry.dispose();mesh.geometry=source;
    }
    batch.dispose();
    if(model==='brz')await cockpit(t,world,root);
  });
}

async function cockpit(t,world,root) {
  const vite = await createServer({configFile:false,appType:"custom",logLevel:"error",
    server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>vite.close());
  const load=file=>vite.ssrLoadModule("/src/vehicles/"+file+".ts");
  const {prepareBrzDoors}=await load("cockpit/brzDoors");
  const {prepareBrzSideMirrors}=await load("cockpit/sideMirrors");
  const {pilotRoadParts}=await load("damage/pilotRoadParts");
  const {readSecondaryVehicleViews}=await load("drivers/secondaryVehicleViews");
  const {batchStaticVehicleMeshes}=await load("tools/staticVehicleBatches");
  const parts=pilotRoadParts("brz"), model=root.children[0];
  const sides=prepareBrzSideMirrors(model),doors=prepareBrzDoors(model);
  const batch=batchStaticVehicleMeshes(root,{protectedNames:[...panelMeshNames("brz"),...roadPartNames("brz")]});
  const eye=[.36,.988,-.105], view=new PerspectiveCamera(75,844/390,.05,2000);
  view.position.fromArray(eye);
  const active = () => {
    doors.update({signal:"live",speedKph:0},.1,true,true);
    world.updateMatrixWorld(true);
    view.lookAt(sides.left.mirror.getWorldPosition(new Vector3()));view.updateMatrixWorld(true);
    sides.update(view,{active:true,elapsedSeconds:1,compact:true,eye},{width:844,height:390});
  };
  const tick=n=>{parts.update(root,world,n,.025);active();};
  const control = name => doors.actions.find(a=>a.id===name);
  tick(0);
  assert.ok(sides.left.mirror.visible);
  control("window-left").activate();control("door-left").activate();active();
  assert.equal(doors.status,"open");
  tick(3<<8);
  assert.ok(!model.getObjectByName("brz-door-left"));
  assert.equal(control("door-left").enabled(),false);
  assert.equal(control("door-right").enabled(),true);
  assert.equal(sides.left.mirror.visible,false);assert.equal(sides.left.source.visible,false);
  assert.ok(!readSecondaryVehicleViews().some(v=>v.camera===sides.left.camera));
  control("door-right").activate();active();
  assert.equal(doors.status,"open");
  assert.ok(!model.getObjectByName("Mesh140_body_0").visible);
  tick(0);
  assert.ok(control("door-left").enabled());
  assert.ok(sides.left.mirror.visible);
  tick(3);assert.equal(triangles(world.getObjectByName("road-debris-left")),530);
  tick(0);
  parts.reset();batch.dispose();doors.dispose();sides.dispose();
}
