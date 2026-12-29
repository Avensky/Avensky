import {test} from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3} from "three";
import {bindCoastWheels, coastHubs} from "../src/vehicles/tools/coastWheels.ts";
import {coastTrials, isCoastTrial} from "../src/vehicles/coastTrials.ts";

import {applyTrialPaint} from "../src/vehicles/cosmetics/trialFinish.ts";

function car() {
  const body = new Group();
  function part(name, width, height, x, y, z) {
    const mesh=new Mesh(new BoxGeometry(width,height,height),new MeshStandardMaterial({name}));
    mesh.name=name;
    mesh.position.set(x,y,z);
    return mesh;
  }
  body.add(part("Body",2,1.4,0,.9,0));
  for(const corner of ["FL","FR","RL","RR"]) {
    const wheel=new Group(), x=corner.endsWith("L")?-.81:.81, z=corner.startsWith("F")?1.32:-1.28;
    wheel.name="Wheel"+corner;
    wheel.add(part("Tire",.24,.64,x,.32,z),part("Rim",.20,.51,x,.32,z),part("Disc",.03,.33,x,.32,z));
    body.add(wheel,part("Caliper"+corner,.07,.09,x,.32,z+.15));
  }
  return body;
}

test("Coast trials bind only explicitly named cars and keep the closed exterior rigid",()=>{
  assert.equal(coastTrials.length,2);
  for(const id of coastTrials)assert.ok(isCoastTrial(id));
  for(const id of ["brz","stage-supra-1998","stage-coast-86-v3",""])assert.equal(isCoastTrial(id),false);
  const source=car(), body=source.clone(true), steering=new Group();
  const panel=body.getObjectByName("Body");
  const geometry=panel.geometry, before=geometry.attributes.position.array.slice();
  const gears=bindCoastWheels(body,steering);
  assert.equal(gears.length,4);
  for(const {definition,pivot,spin} of gears) {
    const wheel=spin.children[0], caliper=pivot.children.find(x=>x!==spin);
    assert.equal(wheel.name,definition.name);
    assert.ok(caliper.name.startsWith("Caliper"));
    const pos=x=>x.getWorldPosition(new Vector3());
    assert.ok(pos(wheel.children[0]).distanceTo(pivot.position)<1e-6);
    assert.equal(definition.left,pivot.position.x<0);
    assert.equal(definition.steers,pivot.position.z>0);
    for(const a of [-.5,0,.5]) {
      pivot.rotation.y=definition.steers?a:0;
      const brake=pos(caliper);
      spin.rotation.x+=1.4;
      assert.ok(pos(caliper).distanceTo(brake)<1e-6);
      assert.ok(pos(wheel.children[0]).distanceTo(pivot.position)<1e-6);
    }
  }
  assert.equal(geometry,panel.geometry);
  assert.deepEqual(geometry.attributes.position.array,before);
  assert.equal(coastHubs(source).length,4);
});

test("a damaged final wheel does not leave the other three detached",()=>{
  for (const failure of ["missing","wrong side","wrong height"]) {
    const body=car(), steering=new Group(), wheel=body.getObjectByName("WheelRR");
    if(failure==="missing")wheel.removeFromParent();
    else if(failure==="wrong side")wheel.children[0].position.x=-.81;
    else wheel.children[0].position.y+=.1;
    const children=body.children.slice();
    assert.throws(()=>bindCoastWheels(body,steering),/Coast 86/);
    assert.equal(steering.children.length,0);
    assert.deepEqual(body.children,children);
  }
});

test("Coast paint isolates each trial and restores source materials",()=>{
  for (const id of coastTrials) {
    const source=car(), instance=source.clone(true);
    const paint=instance.getObjectByName("Body"), blue=paint.material;
    const glass=new Mesh(new BoxGeometry(),new MeshStandardMaterial({name:"Window",transparent:true,opacity:.25}));
    const lens=new Mesh(new BoxGeometry(),new MeshStandardMaterial({name:"HeadLens",transparent:true,opacity:.15}));
    const rim=instance.getObjectByName("Rim");
    instance.add(glass,lens);
    const original=[glass.material,lens.material,rim.material];
    const undo=applyTrialPaint(instance,id,{color:"#dec449",finish:"Metallic"});
    assert.notEqual(paint.material,blue);
    assert.equal(paint.material.color.getHexString(),"dec449");
    assert.equal(blue,source.getObjectByName("Body").material);
    for (const [i,object] of [glass,lens,rim].entries())assert.equal(object.material,original[i]);
    undo();
    assert.equal(paint.material,blue);
  }
});
