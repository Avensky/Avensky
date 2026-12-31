import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { deliveryModels } from "../src/game/hub/longbed.ts";
import { bed, carrierFit, longbedMotion } from "../src/world/longbedMotion.ts";
import { clearCargo, cargoView, showCargo } from "../src/world/longbedCargo.ts";
import { buildLongbed } from "../src/world/longbedCab.ts";

const ticket={vehicle:"brz",drop:[6400,9.7,14650.861],grade:.04,yaw:-Math.PI/2,elapsed_ms:0,duration_ms:10000};
const close=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+" vs "+expected);

test("the rollback stays inside the server lane and unloads each axle directly onto pavement",()=>{
  for (const vehicle of deliveryModels.keys()) {
    const trip={...ticket,vehicle}, fit=carrierFit(vehicle);
    let separate=false,reverse=false;
    for(let ms=0; ms<=trip.duration_ms; ms+=10) {
      const f=longbedMotion(trip,ms);
      assert.ok(f.tipZ>=-9 && f.cabZ+2.77<=17,"stay in reserved lane");
      const height=z=>z<f.tipZ ? 0 : f.centerY+(z-f.centerZ)*Math.tan(f.pitch);
      const front=f.carZ+Math.cos(f.carPitch)*fit.front;
      const rear=f.carZ+Math.cos(f.carPitch)*fit.rear;
      close(f.carY+Math.sin(f.carPitch)*fit.front,height(front),.019);
      close(f.carY+Math.sin(f.carPitch)*fit.rear,height(rear),.019);
      if(front>f.tipZ && rear<f.tipZ)separate=true;
      if(f.wheelSpeed<0)reverse=true;
      assert.ok(height(f.tipZ)>=.0179,"lip clears road");
      assert.ok(f.winchZ>=f.hookZ && f.winchY>0 && f.hookY>0);
      if(ms>=7450) {
        assert.equal(f.carZ,0);
        assert.equal(f.carY,0);
        assert.equal(f.carPitch,0);
        assert.ok(f.tipZ>fit.tow+.45);
      }
    }
    assert.ok(separate && reverse);
    close(longbedMotion(trip,0).carY,bed.height);
    close(longbedMotion(trip,4350).tipZ,bed.parked+bed.loweredTail);
    close(longbedMotion(trip,10000).lower,0);
  }
});

test("the retained exterior rolls in the road frame without mutating the simulation or a peer",()=>{
  const position=[3010,16,1245], rotation=[0,1,0,0];
  const wheels=[-1.299,1.313].flatMap(z=>[-.8,.8].map(x=>({
    position:[position[0]-x,15.65,position[2]-z],rotation, radius:.33,wheel_speed:0,
  })));
  const pose={position,rotation,vehicle_id:"brz",id:"driver",wheels,health:{road_parts:1},fuel_liters:25};
  const before=structuredClone(pose);
  assert.equal(cargoView(pose),pose);
  try {
    showCargo("driver",ticket,longbedMotion(ticket,5800));
    assert.equal(cargoView(null),null);
    for(const other of [{...pose,id:"guest"},{...pose,vehicle_id:"other"}]) assert.equal(cargoView(other),other);
    const shown=cargoView(pose);
    assert.notEqual(shown,pose);
    assert.equal(shown.health,pose.health);
    assert.equal(shown.fuel_liters,25);
    for(const w of shown.wheels)assert.ok(w.wheel_speed<0);
    showCargo("driver",ticket,longbedMotion(ticket,10000));
    const delivered=cargoView(pose);
    for(const wheel of delivered.wheels) {
      const [x,y]=new Vector3().fromArray(wheel.position).sub(new Vector3().fromArray(ticket.drop)).toArray();
      close((y+ticket.grade*x)/Math.hypot(1,ticket.grade),.33);
    }
    assert.deepEqual(pose,before);
  } finally { clearCargo("driver"); }
  assert.equal(cargoView(pose),pose,"a cancellation restores the network pose");
});

test("reuse only the fitted TRX cab and rigid tires without disturbing the shared source",()=>{
  const scene=new Group(), material=new MeshStandardMaterial(), geometry=new BoxGeometry(.23,.774,.774);
  const cab=new Group();cab.name="RAM09_Cab";scene.add(cab);
  const crane=new Group();crane.name="towtruck_LOD0";scene.add(crane);
  assert.throws(()=>buildLongbed(scene),/wheel/);
  for(const corner of ["FL","FR","RL","RR"]) {
    const assembly=new Group();
    assembly.name="AV08_"+corner+"_Wheel";
    assembly.add(new Mesh(geometry,material));
    scene.add(assembly);
  }
  const rig=buildLongbed(scene);
  assert.equal(rig.root.getObjectByName("towtruck_LOD0"),undefined);
  assert.equal(cab.parent,scene);
  assert.equal(cab.children.length,0);
  const deck=rig.root.getObjectByName("Hydraulic rollback deck");
  for(const ms of [0,3400,4500,7000,9200,10000]) {
    rig.update(longbedMotion(ticket,ms),ms/1000,false);
    rig.root.updateMatrixWorld(true);
    const box=new Box3().setFromObject(deck,true);
    assert.ok(box.min.y>=0 && box.min.z>=-9 && box.max.z<=17);
  }
  let freed=false;
  geometry.addEventListener("dispose",()=>freed=true);
  rig.dispose();
  assert.equal(freed,false);
  geometry.dispose();
  material.dispose();
});
