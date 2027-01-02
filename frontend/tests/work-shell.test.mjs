import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { mountWorkShell, workShellSource } from "../src/vehicles/tools/workShell.ts";
import { mirrorFits } from "../src/vehicles/tools/mirrorFits.ts";
import { fitVehicleMirrors } from "../src/vehicles/tools/vehicleMirrors.ts";

const models = ["stage-heavy-truck-02","stage-van","stage-heavy-truck-03","stage-garbage-truck"];
for (const id of models) {
  test(id + " mirror cleanup releases its work shell only, even with another active instance", () => {
    const fit = mirrorFits[id][0], stock = new BufferGeometry();
    const p = new Float32BufferAttribute(new Float32Array(fit.vertices * 3),3);
    p.setXYZ(fit.vertex,...fit.point);
    stock.setAttribute("position",p);
    stock.setIndex(Array(fit.count).fill(0));
    stock.index.setX(3*fit.ranges[0][0],fit.vertex);
    const cab = new Mesh(stock,new MeshStandardMaterial({name:fit.material}));
    cab.name = fit.mesh;
    const twin = cab.clone();
    const close = fitVehicleMirrors(new Group().add(cab),id);
    const release = fitVehicleMirrors(new Group().add(twin),id);
    const pane = cab.geometry, shell = pane.clone(), unrelated = pane.clone();
    assert.equal(twin.geometry,pane);
    assert.ok(pane.hasAttribute("mirrorPane"));
    mountWorkShell(cab,shell);
    assert.equal(workShellSource(shell),pane);
    close();
    assert.equal(cab.geometry,stock);
    assert.equal(twin.geometry,pane);
    twin.geometry = unrelated;
    release();
    assert.equal(twin.geometry,unrelated);
  });
}

const directory = process.env.AVENSKY_WORK_MODEL_DIR;
test("garage and world teardown restore all four original body draws in either order",
  {skip: !directory && "Set AVENSKY_WORK_MODEL_DIR for the licensed fleet checks"}, async () => {
    const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
    const {prepareTrialSurfaces} = await import("../src/vehicles/tools/trialSurfaces.ts");
    const {cargoEquipment} = await import("../src/vehicles/tools/cargoEquipment.ts");
    const {serviceEquipment} = await import("../src/vehicles/tools/serviceEquipment.ts");
    const {worldWorkEquipment} = await import("../src/vehicles/tools/worldWorkEquipment.ts");
    for (const id of models) {
      const path = id === "stage-heavy-truck-02" && process.env.AVENSKY_AUTO_TRANSPORTER_GLB ||
        join(directory,id.slice(6)+".glb");
      const {scene} = await loadVehicleGeometry(await readFile(path));
      for (const garage of [true,false]) for (const surfacesFirst of [true,false]) {
        const root = scene.clone(true), saved = new Map();
        root.updateMatrixWorld(true);
        root.traverse(o => { if (o.isMesh) saved.set(o,[o.geometry,o.material]); });
        const restore = prepareTrialSurfaces(id,root);
        const body = root.getObjectByName(mirrorFits[id][0].mesh);
        const pane = body.geometry;
        const rig = garage ? cargoEquipment(id,root) ?? serviceEquipment(id,root) : worldWorkEquipment(root,id,"one");
        if (garage) rig.set(1);
        else rig.update({id:"one",vehicle_id:id,work_pose:255},0,1/60);
        assert.notEqual(body.geometry,pane,id);
        if (surfacesFirst) restore();
        rig.reset();
        if (!surfacesFirst) restore();
        for (const [o,[geometry,material]] of saved) {
          assert.equal(o.geometry,geometry,id + " " + o.name);
          assert.equal(o.material,material,id + " " + o.name);
        }
      }
    }
  });
