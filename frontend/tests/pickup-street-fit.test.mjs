import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { factoryStreet, streetPackage, streetSlotsFor } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { fitStreetPickup, streetDrop } from "../src/vehicles/tools/streetPickup.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const tacoma="review-tacoma-single-cab", ford="review-cars3-ford-f-150-raptor";
const group=name=>Object.assign(new Group(),{name});
const mesh=(name,slot)=>Object.assign(new Mesh(undefined,new MeshStandardMaterial({name:slot})),{name});
const shell=id=>id===tacoma ? "Tacoma_TRD_SingleCab_LongBed" : "F150_Single_Cab";
const hardware="Street pickup hardware";
function bounds(node) { node.updateWorldMatrix(true,true); return new Box3().setFromObject(node,true); }

function fixture(id) {
  const root=group("Truck"), body=group(shell(id)), cherry=id===tacoma;
  root.add(body);
  body.add(cherry ? mesh("bumper_front_01","Deep Ocean Blue | Metallic flake + clearcoat")
    : mesh("F150_Body","Street_Paint"),group(cherry ? "exhaust" : "F150_Exhaust"));
  for (const axle of ["Front","Rear"]) for (const side of ["Left","Right"]) {
    const tag=axle+"_"+side, hub=group("Tire_Empty_"+tag), tire=group("Tire_"+tag);
    const rubber=mesh("rubber","Tire_Truck");
    rubber.geometry.setIndex(new BufferAttribute(new Uint16Array(cherry ? 13632 : 55698),1));
    tire.add(rubber,mesh("Wheel_"+tag,cherry ? "Satin graphite alloy wheels" : "Street_Alloy"));
    hub.add(tire,group("Wheel_"+tag+"_Brake"));
    root.add(hub);
  }
  return root;
}

test("Canyon Copper ignores incompatible Tacoma aero, even in a modified device save",()=>{
  const root=fixture(ford);
  assert.equal(fitStreetPickup(root,ford,{...factoryStreet.parts,aero:true}),undefined);
  const restore=fitStreetPickup(root,ford,{...streetPackage(ford).look.parts,aero:true});
  assert.equal(root.getObjectByName("Street · Street aero"),undefined);
  assert.equal(root.getObjectByName(shell(ford)).position.y,-streetDrop(ford));
  restore();
});

for (const id of [tacoma,ford]) {
  const look=streetPackage(id).look;
  test(id+" lowers the garage lamp overlay with the shell and leaves the driving rig in charge on the road",()=>{
    const truck=fixture(id), lamps=group("Preview lamps"), body=truck.getObjectByName(shell(id));
    const settings={...factoryStreet.parts,lowered:true};
    const display=new Group();
    display.add(truck,lamps);
    display.scale.setScalar(.6);
    lamps.position.y=.025;
    const gap=()=>lamps.getWorldPosition(new Vector3()).y-body.getWorldPosition(new Vector3()).y;
    const start=gap();
    for (let i=0;i<2;i++) {
      const undo=fitStreetPickup(truck,id,settings,undefined,lamps);
      assert.equal(body.position.y,-streetDrop(id));
      assert.ok(Math.abs(gap()-start)<1e-8);
      undo();
      assert.equal(lamps.position.y,.025);
      assert.equal(body.position.y,0);
    }
    const steering=new Group();
    for (const hub of [...truck.children]) if (hub!==body) steering.add(hub);
    const undo=fitStreetPickup(truck,id,settings,steering,lamps);
    assert.equal(truck.position.y,-streetDrop(id));
    assert.equal(body.position.y,0);
    assert.equal(lamps.position.y,.025);
    undo();
    assert.equal(truck.position.y,0);
  });

  test(id+" fits each option independently and restores the original assembly",()=>{
    const root=fixture(id), donor=root.clone(true);
    const body=root.getObjectByName(shell(id)), axis=id===tacoma ? "y" : "x";
    const exhaust=root.getObjectByName(id===tacoma ? "exhaust" : "F150_Exhaust");
    assert.equal(fitStreetPickup(root,id,factoryStreet.parts),undefined);
    for (const part of [...streetSlotsFor(id),"bronze","polished"]) {
      const rims=["bronze","polished"].includes(part);
      const choice={...factoryStreet.parts,...(rims ? {rims:part} : {[part]:true})};
      const restore=fitStreetPickup(root,id,choice);
      assert.equal(typeof restore,"function");
      assert.equal(fitStreetPickup(root,id,choice),undefined);
      assert.equal(exhaust.visible,part!=="exhaust");
      assert.equal(body.position.y,part==="lowered" ? -streetDrop(id) : 0);
      assert.equal(root.getObjectByName("Tire_Rear_Left").scale[axis],part==="wideRear" ? 1.1 : 1);
      assert.equal(root.getObjectByName("Tire_Front_Right").scale[axis],1);
      const rim=root.getObjectByName("Wheel_Rear_Right");
      const source=donor.getObjectByName(rim.name).material;
      assert.equal(rim.material===source,!rims);
      if (rims) assert.equal(rim.material.metalness,part==="bronze" ? .76 : .94);
      const kit=body.getObjectByName(hardware);
      assert.equal(!!kit.getObjectByName("Street · Street aero"),part==="aero");
      let disposed=0;
      for (const draw of kit.children) {
        assert.ok(draw.geometry.attributes.position.array.every(Number.isFinite));
        draw.geometry.addEventListener("dispose",()=>disposed++);
      }
      if (["cooler","turbos","exhaust","cover"].includes(part)) {
        const box=bounds(kit);
        if (part==="exhaust") assert.ok(box.max.x>.92 && box.min.x<-.92 && box.max.z<0);
        else if (part==="cover") assert.ok(box.min.y>1.26 && box.max.z<0);
        else assert.ok(box.max.z>2.62 && box.min.z>2.5);
      }
      restore(); restore();
      assert.equal(disposed,kit.children.length);
      assert.equal(root.getObjectByName(hardware),undefined);
      assert.equal(body.position.y,0);
      assert.ok(exhaust.visible && rim.material===source);
      assert.equal(root.getObjectByName("Tire_Rear_Left").scale[axis],1);
    }
  });

  test(id+" rejects missing or mismatched donors before modifying any parts",()=>{
    const root=fixture(id);
    for (const other of ["sierra","review-tacoma-baja-sprint",id===tacoma ? ford : tacoma])
      assert.equal(fitStreetPickup(root,other,look.parts),undefined);
    root.getObjectByName("Wheel_Rear_Left").removeFromParent();
    assert.equal(fitStreetPickup(root,id,look.parts),undefined);
    assert.equal(root.getObjectByName(hardware),undefined);
    assert.equal(root.getObjectByName(shell(id)).position.y,0);
  });

  const path=process.env[id===tacoma ? "AVENSKY_STREET_TACOMA_GLB" : "AVENSKY_STREET_F150_GLB"];
  if (path) test(id+" real donor keeps tires grounded on the turntable and split axles",async()=>{
    const {scene}=await loadVehicleGeometry(await readFile(path));
    const vehicle=stagingTestVehicle(id);
    for (const split of [false,true]) {
      const truck=scene.clone(true), steering=split ? new Group() : undefined;
      if (split) assert.equal(normalizedWheels(truck,vehicle,steering).length,4);
      const release=prepareTrialSurfaces(id,truck,...(split ? [steering] : []));
      assert.equal(!!truck.getObjectByName("Street grille"),id===ford);
      const repaint=applyTrialPaint(truck,id,look.paint);
      const original=truck.position.clone(), before=bounds(truck);
      const tires=[];
      (steering??truck).traverse(node=>{
        if (node.name.startsWith("Tire_Empty_")) tires.push([node,bounds(node)]);
      });
      assert.equal(tires.length,4);
      if (id===tacoma) {
        const aeroOnly=fitStreetPickup(truck,id,{...factoryStreet.parts,aero:true},steering);
        assert.ok(truck.getObjectByName("Street · Street aero"));
        assert.equal(truck.getObjectByName("fenders_02").visible,false);
        assert.equal(bounds(truck).max.y,before.max.y);
        aeroOnly();
        const stanceOnly=fitStreetPickup(truck,id,{...factoryStreet.parts,lowered:true},steering);
        assert.equal(truck.getObjectByName("Street · Street aero"),undefined);
        assert.equal(truck.getObjectByName("fenders_02").visible,true);
        stanceOnly();
      }
      const restore=fitStreetPickup(truck,id,{...look.parts,cover:true},steering);
      assert.equal(typeof restore,"function");
      const after=bounds(truck);
      assert.ok(Math.abs(before.max.y-after.max.y-streetDrop(id))<1e-5);
      assert.ok(Math.abs(truck.position.y-original.y+(split ? streetDrop(id) : 0))<1e-6);
      for (const [hub,stock] of tires) {
        const live=bounds(hub);
        assert.ok(Math.abs(live.min.y)<.003 && Math.abs(live.min.y-stock.min.y)<1e-5, [split,hub.name,live.min.y,stock.min.y].join(" "));
        const width=box=>box.getSize(new Vector3()).x;
        assert.ok(Math.abs(width(live)/width(stock)-(hub.name.includes("Rear")?1.1:1))<.002);
      }
      assert.ok(bounds(truck.getObjectByName(hardware)).min.y>.12);
      restore();
      assert.ok(truck.position.equals(original));
      assert.ok(bounds(truck).equals(before));
      repaint(); release();
      assert.equal(truck.getObjectByName("Street grille"),undefined);
    }
  });
}
