import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Box3, Group, Raycaster, Triangle, Vector3 } from "three";
import { cargoEquipment, equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { mountCentennialBed } from "../src/vehicles/tools/centennialBed.ts";
import { supportsWorkEquipment } from "../src/vehicles/tools/workVehicles.ts";
import { crewFits, crewMounts } from "../src/vehicles/cosmetics/crewPatrolFit.ts";
import { centennialPatrolId as id, fullPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { worldWorkEquipment } from "../src/vehicles/tools/worldWorkEquipment.ts";
import { PlayerFlags } from "../src/store/input/protocol/inputMasks.ts";
import { removeCentennialCamper } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { factoryStreet, parseStreetLook } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

test("only the Centennial accepts open bed saves, without changing older copies", () => {
  const save = openBed => JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,openBed}});
  assert.deepEqual(parseStreetLook(save(undefined),id),factoryStreet);
  assert.equal(parseStreetLook(save(true),id).parts.openBed,true);
  for (const value of [1,false,null,"true",{}]) assert.equal(parseStreetLook(save(value),id),undefined);
  for (const vehicle of [undefined,"review-colorado-z71","stage-medium-truck","brz"])
    assert.equal(parseStreetLook(save(true),vehicle),undefined);
  assert.equal(supportsWorkEquipment(id),false);
});

test("camper glass clears the tailgate first, reverses and resets without drift", () => {
  const root = new Group();
  assert.equal(mountCentennialBed(root),undefined);
  assert.equal(cargoEquipment(id,root),undefined);
  function add(parent,name) {
    const group = new Group();
    group.name = name;
    parent.add(group);
    return group;
  }
  const bed = add(root,"CEN_Bed"), camper = add(bed,"CEN_Camper");
  const hatch = add(camper,"CEN_Hatch"), gate = add(bed,"CEN_Tailgate");
  const rig = cargoEquipment(id,root);
  const [closed,lifted,lowered] = rig.stops;
  rig.set(lifted.at);
  assert.ok(hatch.rotation.x > 1);
  assert.equal(Math.abs(gate.rotation.x),0);
  rig.set(lowered.at);
  assert.ok(Math.abs(gate.rotation.x+Math.PI/2)<1e-7);
  for (let i = 0; i < 10; i++) {
    rig.set(.65);
    rig.set(.29);
    assert.ok(Math.abs(gate.rotation.x)<1e-7 && hatch.rotation.x>0);
    rig.reset();
    assert.equal(hatch.quaternion.w,1);
  }
  camper.visible=false;
  rig.set(.2);
  assert.ok(gate.rotation.x < 0);
  rig.set(closed.at);
  assert.equal(gate.quaternion.w,1);
  const bounds=new Box3(new Vector3(-1,0,-3),new Vector3(1,2,3));
  const frame=equipmentBounds(bounds,id);
  assert.ok(frame.min.z<=-3.42 && bounds.min.z===-3);
  assert.ok(equipmentBounds(frame,id).equals(frame));
});

test("parked pickup keeps shell, rack and motion isolated across driver and observer copies",()=>{
  const root=new Group(), work=worldWorkEquipment(root,id,"driver");
  const sample=Object.freeze({id:"driver",vehicle_id:id,work_pose:80});
  const bare={...sample,player_mask:PlayerFlags.OPEN_BED};
  work.update(sample,25,0,false); // The first network sample can precede the model.
  function add(parent,name) {
    const part=new Group();
    part.name="CEN_"+name;
    parent.add(part);
    return part;
  }
  const bed=add(root,"Bed"), camper=add(bed,"Camper"), rack=add(root,"ExpeditionRack");
  const hatch=add(camper,"Hatch"), gate=add(bed,"Tailgate");
  work.update(sample,25,0,false);
  assert.ok(hatch.rotation.x>0 && gate.rotation.x===0 && camper.visible);
  work.update(bare,25,0,false);
  assert.ok(!camper.visible && !rack.visible && gate.rotation.x<0);
  work.update(sample,25,0,false);
  assert.ok(camper.visible && rack.visible && gate.rotation.x===0);
  work.update({...bare,work_pose:255},25,0,false);
  assert.ok(Math.abs(gate.rotation.x+Math.PI/2)<1e-7);
  work.update(bare,10000,0,false);
  assert.ok(!camper.visible && !rack.visible && gate.rotation.x===0);
  work.update({...bare,id:"other"},25,0,false);
  assert.ok(camper.visible && rack.visible && gate.rotation.x===0 && hatch.rotation.x===0);
  work.update({...bare,work_pose:0},25,0,false);
  assert.ok(!camper.visible && !rack.visible);
  work.update({...bare,work_pose:undefined},25,0,false);
  assert.ok(camper.visible && rack.visible);
  rack.visible=false;
  const refit=removeCentennialCamper(root);
  work.update(sample,25,0,true);
  assert.ok(!camper.visible && !rack.visible && gate.rotation.x<0);
  work.reset();
  assert.ok(!camper.visible && !rack.visible && gate.rotation.x===0);
  refit();
  assert.ok(camper.visible && !rack.visible);
});

const path=process.env.AVENSKY_CENTENNIAL_GLB;
test("loaded Silverado exposes a lined bed and clear panes on one copy", {skip: !path}, async () => {
  const {loadVehicleGeometry}=await import("../scripts/load-vehicle-geometry.mjs");
  const {scene}=await loadVehicleGeometry(await readFile(path));
  const root=scene.clone(), node=name=>root.getObjectByName("CEN_"+name);
  const source=node("Body").geometry;
  const restore=mountCentennialBed(root);
  assert.ok(restore);
  assert.equal(mountCentennialBed(root),undefined);
  assert.equal(scene.getObjectByName("CEN_Body").geometry,source);
  assert.equal(scene.getObjectByName("CEN_Camper"),undefined);
  const rig=cargoEquipment(id,root);
  function hits(origin,direction) {
    root.updateMatrixWorld(true);
    const visible=[];
    root.traverseVisible(n=>{ if (n.isMesh) visible.push(n); });
    return new Raycaster(new Vector3(...origin),new Vector3(...direction)).intersectObjects(visible,false);
  }
  for (const z of [-1.55,-2.33]) {
    const side=hits([-2,1.8,z],[1,0,0]);
    assert.deepEqual(side.map(h=>h.object.name),["CEN_SideGlass","CEN_SideGlass"]);
  }
  const rear=hits([.25,1.8,-4],[0,0,1]);
  assert.deepEqual(rear.map(h=>h.object.name),["CEN_HatchGlass","CEN_FrontGlass","CEN_Backlight","CEN_Glass"]);
  for (const part of ["SideGlass","HatchGlass","FrontGlass","Backlight"]) {
    const m=node(part).material;
    assert.ok(m.transparent && m.opacity>0 && m.opacity<.5 && !m.depthWrite && m.userData.cabinWindow);
  }
  const undo=applyTrialPaint(root,id,{color:"#206840",finish:"Satin"});
  for (const part of ["CamperPaint","GatePaint"]) assert.equal(node(part).material,node("Body").material);
  assert.notEqual(node("HatchGlass").material,node("Body").material);
  undo();
  const bumper=new Box3().setFromObject(node("RearBumper"),true);
  for (let i=0;i<=100;i++) {
    rig.set(i/100);
    root.updateMatrixWorld(true);
    const box=new Box3().setFromObject(node("Tailgate"),true);
    assert.ok(box.min.y>bumper.max.y && box.min.z>=-3.46);
  }
  assert.equal(hits([.27,1.3,-4],[0,0,1])[0].object,node("BedLiner"));
  // Sweep a 1.10 × 1.60 × .80 m test box straight in from behind, just above
  // the ribs. Check actual triangles, since the shell's bounds enclose the bed.
  const swept = new Box3(new Vector3(-.55,1.085,-5.1),new Vector3(.55,1.885,-1.09));
  const face = new Triangle();
  function checkLoad() {
    root.updateMatrixWorld(true);
    root.traverseVisible(mesh=>{
      if (!mesh.isMesh || !swept.intersectsBox(new Box3().setFromObject(mesh,true))) return;
      const {attributes:{position},index}=mesh.geometry;
      const point=(v,i)=>v.fromBufferAttribute(position,index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      for (let i=0;i<(index?.count ?? position.count);i+=3) {
        point(face.a,i);
        point(face.b,i+1);
        point(face.c,i+2);
        assert.ok(!swept.intersectsTriangle(face),mesh.name+" obstructs bed loading");
      }
    });
  }
  checkLoad();
  const show=removeCentennialCamper(root);
  checkLoad();
  const fit=crewFits.get(id);
  assert.deepEqual(crewMounts(root,fit,fullPatrol).roof,fit.roof);
  assert.equal(hits([-2,1.8,-1.55],[1,0,0]).length,0);
  for (const z of [-1.15,-1.84,-2.6,-3.15]) {
    const h=hits([.176,3,z],[0,-1,0])[0];
    assert.equal(h.object,z < -2.8 ? node("GateLiner") : node("BedLiner"));
    assert.ok(Math.abs(h.point.y-1.084)<.001);
  }
  show();
  assert.deepEqual(crewMounts(root,fit,fullPatrol).roof,fit.rack.bar);
  rig.reset();
  const observe=worldWorkEquipment(root,id,"other");
  const remote={id:"other",vehicle_id:id,work_pose:255};
  for (const player_mask of [0,PlayerFlags.OPEN_BED]) {
    observe.update({...remote,player_mask},16,0,false);
    assert.equal(node("Camper").visible,!player_mask);
    assert.equal(node("ExpeditionRack").visible,!player_mask);
    assert.ok(Math.abs(node("Tailgate").rotation.x+Math.PI/2)<1e-7);
    checkLoad();
  }
  observe.reset();
  assert.ok(node("Camper").visible && node("ExpeditionRack").visible);
  assert.equal(node("Tailgate").quaternion.w,1);
  restore();
  restore();
  assert.equal(node("Body").geometry,source);
  assert.equal(node("Bed"),undefined);
  const changed=source.clone();
  changed.index.setX(0,changed.index.getX(0)+1);
  node("Body").geometry=changed;
  assert.equal(mountCentennialBed(root),undefined);
  assert.equal(node("Body").geometry,changed);
  changed.dispose();
});
