import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Group, Triangle } from "three";
import { centennialPatrolId as pickup } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { mountCentennialBed } from "../src/vehicles/tools/centennialBed.ts";
import { worldWorkEquipment } from "../src/vehicles/tools/worldWorkEquipment.ts";
import { PlayerFlags } from "../src/store/input/protocol/inputMasks.ts";
import { freightModel } from "../src/world/freightModel.ts";

function view(root, id="pilot") {
  const work = worldWorkEquipment(root,pickup,id);
  return {
    update(bed_load,work_pose=255,bare=false,distance=4) {
      work.update({ id, vehicle_id:pickup, work_pose, bed_load,
        player_mask:bare ? PlayerFlags.OPEN_BED : 0 }, distance**2, 0, false);
    },
    pumps:()=>root.getObjectByName("CEN_PumpPallet"),
    straps:()=>root.getObjectByName("CEN_TieDowns"),
    reset:work.reset,
  };
}

test("same full-size equipment rides a lower skid without changing paid freight",()=>{
  const normal=freightModel("pumps"), low=freightModel("pumps","low");
  for (const g of [normal,low]) g.computeBoundingBox();
  assert.deepEqual(normal.boundingBox.max,low.boundingBox.max);
  assert.ok(Math.abs(normal.boundingBox.min.y+.12)<1e-6);
  assert.ok(Math.abs(low.boundingBox.min.y+.02)<1e-6);
  normal.dispose();
  low.dispose();
});

test("secured cargo streams in with the gate closed and stays independent across trucks",()=>{
  const root=new Group(), bed=new Group();
  const a=view(root);
  a.update(255,0);
  assert.equal(a.pumps(),undefined);
  bed.name="CEN_Bed";
  root.add(bed);
  const b=view(root.clone(),"observer");
  a.update(255,0);
  b.update(100);
  assert.ok(a.straps().visible && !b.straps().visible);
  assert.notEqual(a.pumps(),b.pumps());
  assert.equal(a.pumps().geometry,b.pumps().geometry);
  assert.ok(a.pumps().position.z > b.pumps().position.z);
  let disposed=0;
  for (const part of [a.pumps().material,a.pumps().geometry,a.straps().geometry])
    part.addEventListener("dispose",()=>disposed++);
  a.update(255,0,false,85);
  assert.ok(a.pumps());
  a.update(255,0,false,92);
  assert.equal(a.pumps(),undefined);
  assert.equal(disposed,0);
  b.update(0);
  assert.equal(disposed,3);
  a.update(255,0);
  a.update(undefined,0);
  assert.equal(a.pumps(),undefined);
  a.update(120,0);
  assert.equal(a.pumps(),undefined);
  a.update(255,0);
  a.reset();
  b.reset();
  assert.equal(bed.children.length,0);
});

// Private model remains outside the repository. Test the entire swept box
// against rendered triangles, including the raised glass, liner and stays.
const file=process.env.AVENSKY_CENTENNIAL_GLB;
test("real pump pallet clears both bed configurations throughout loading and closure",{skip:!file},async()=>{
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene}=await loadVehicleGeometry(readFileSync(file));
  const root=scene.clone(), release=mountCentennialBed(root), work=view(root);
  const triangle=new Triangle();
  function contacts(box) {
    const hits=[];
    root.updateMatrixWorld(true);
    root.traverseVisible(node=>{
      if(!node.isMesh || node===work.pumps() || node===work.straps() ||
          !box.intersectsBox(new Box3().setFromObject(node,true))) return;
      const {attributes:{position},index}=node.geometry;
      const p=(v,i)=>v.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(node.matrixWorld);
      for(let i=0;i<(index?.count??position.count);i+=3) {
        p(triangle.a,i); p(triangle.b,i+1); p(triangle.c,i+2);
        if(box.intersectsTriangle(triangle)) { hits.push(node.name); break; }
      }
    });
    return hits;
  }
  for (const bare of [false,true]) {
    const sweep=new Box3();
    for(let load=1;load<=255;load++) {
      work.update(load,255,bare);
      assert.equal(work.straps().visible,load===255);
      sweep.union(new Box3().setFromObject(work.pumps(),true));
    }
    assert.equal(root.getObjectByName("CEN_Camper").visible,!bare);
    assert.ok(sweep.min.z < -3.4 && sweep.max.z > -1.34);
    assert.deepEqual(contacts(sweep),[]);
    const seat=new Box3().setFromObject(work.pumps(),true);
    assert.ok(Math.abs((seat.min.z+seat.max.z)/2+1.81)<.001);
    assert.ok(Math.abs(seat.min.y-1.085)<.0001);
    for(let pose=255;pose>=0;pose--) {
      work.update(255,pose,bare);
      assert.deepEqual(contacts(seat),[], "gate byte "+pose);
      assert.ok(work.straps().visible);
    }
    work.update(0,255,bare);
    assert.equal(work.pumps(),undefined);
  }
  work.reset();
  release();
});
