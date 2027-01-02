import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {createServer} from "vite";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {carSource} from "./fixtures/hubTransitionCar.mjs";
import assert from "node:assert/strict";
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3} from "three";
import {bindCoastWheels, coastHubs, followCoastSpin, followGarageWheels} from "../src/vehicles/tools/coastWheels.ts";
import {assembleCoast,coastVariant,coastDriverView,followCoastDoors} from "../src/vehicles/tools/coastBody.ts";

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

test("Coast wheels rotate independently of the closed exterior and calipers",()=>{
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

function fixture(){
  const core=car(),panels=new Group();
  const extra=(name,mask)=>{
    const m=new Mesh(new BoxGeometry(.2,.2,.2),new MeshStandardMaterial({name:"Body",color:"#204080"}));
    m.userData={coastPart:name,coastMask:mask};
    m.name=name+"_"+mask;
    return m;
  };
  for(const side of [-1,1]){
    const hinge=new Group();
    hinge.name=side<0?"DoorL":"DoorR";
    hinge.position.set(side*.8,0,.6);
    hinge.userData.coastHinge=[.012,.6,.3,10];
    const leaf=extra("Door",15);
    leaf.position.set(-side*.8,0,-.6);
    hinge.add(leaf);
    core.add(hinge);
  }
  core.traverse(mesh=>{
    if(mesh.isMesh)mesh.userData={coastPart:"Fixed",coastMask:15};
  });
  for(const variant of [1,2,4,8]){
    for(const part of ["Fender","Frontbumper","Rearfender","Rearbumper","Sideskirt","Trunk"])
      panels.add(extra(part,variant));
  }
  return {core,panels};
}

test("Coast track follows the fitted arches immediately and returns to stock without drift",()=>{
  const {core,panels}=fixture(),rig=assembleCoast(core,panels);
  const original=coastHubs(core).map(({center})=>center.toArray());
  for(const {spin,pivot,definition} of rig.wheels) {
    spin.rotation.x=.37;
    pivot.rotation.y=definition.steers ? .22 : 0;
  }
  const tracks={1:[1.520,1.518],2:[1.520,1.518],4:[1.594,1.676],8:[1.604,1.672]};
  for (const variant of [1,4,8,2,8,4,1]) {
    rig.choose(variant,0,{trailKit:"rally"});
    rig.choose(variant,3<<6,{trailKit:"rally",spoiler:"sport"});
    for (const {pivot,spin,definition} of rig.wheels) {
      const half=tracks[variant][definition.steers?0:1]/2;
      assert.ok(Math.abs(pivot.position.x-(definition.left?-half:half))<1e-6);
      assert.equal(definition.center[0],pivot.position.x);
      assert.equal(pivot.rotation.y,definition.steers ? .22 : 0);
      assert.equal(spin.rotation.x,.37);
      const tire=spin.getObjectByName("Tire");
      assert.ok(tire.getWorldPosition(new Vector3()).distanceTo(pivot.position)<1e-6);
      const caliper=pivot.getObjectByName(definition.name.replace("Wheel","Caliper"));
      assert.equal(caliper.parent,pivot);
      assert.ok(Math.abs(caliper.position.x)<1e-6);
    }
  }
  assert.deepEqual(coastHubs(core).map(({center})=>center.toArray()),original);
  rig.dispose();
});

test("FR-S trail lights follow the panel and four guards remain on the body through damage and swaps",()=>{
  const {core,panels}=fixture();
  const hood=new Mesh(new BoxGeometry(1.3,.04,1.08),new MeshStandardMaterial({name:"Body"}));
  hood.userData={coastPart:"Hood",coastMask:15};
  hood.position.set(0,.72,1.3);
  panels.add(hood);
  const rig=assembleCoast(core,panels);
  const style={coast_base:"frs",trailKit:"baja"};
  for(const variant of [2,4,8,1]) {
    rig.choose(variant,0,style);
    const rail=rig.hood.getObjectByName("Rally optic");
    assert.ok(rail?.visible && rail.parent.visible);
    assert.equal(rig.root.children.filter(item=>item.name==="Avensky Rally hardware").length,1);
    const flap=rig.root.getObjectByName("Rally rubber");
    flap.geometry.computeBoundingBox();
    const {min,max}=flap.geometry.boundingBox;
    assert.ok(min.x<-.75 && max.x>.75 && min.z<-1.5 && max.z>.75 && min.y>.08);
    rig.choose(variant,3<<12,style);
    assert.equal(rail.parent.visible,false);
  }
  rig.choose(1,0,{trailKit:"factory"});
  assert.equal(rig.root.getObjectByName("Avensky Rally hardware"),undefined);
  assert.equal(panels.children.includes(hood),true);
  rig.dispose();
});

test("four fits share one chassis, revert by base, and never include a second set of body panels",()=>{
  const {core,panels}=fixture(), fit=assembleCoast(core,panels);
  const same=fit.root.getObjectByName("DoorR");
  assert.equal(coastVariant({}),0);
  assert.equal(coastVariant({coast_base:"brz",coast_kit:"stock"}),0);
  for (const [base,v] of [["gt86",1],["frs",2]]) {
    for(const [kit,mask] of [["stock",v],["v1",4],["v2",8],["stock",v]]){
      const index=coastVariant({coast_base:base,coast_kit:kit});
      assert.equal(index,mask);
      fit.choose(index,0);
      for(const source of panels.children)assert.equal(fit.root.getObjectByName(source.name).visible,source.userData.coastMask===mask);
      assert.equal(fit.root.getObjectByName("DoorR"),same);
      assert.equal(fit.wheels.length,4);
    }
  }
  fit.choose(4,3<<8);
  assert.equal(same.visible,false);
  fit.choose(4,0);
  assert.equal(same.visible,true);
  fit.paint({body:"#ff0088",rimColor:"#303030"},"clear");
  assert.equal(fit.root.getObjectByName("Fender_4").material.color.getHexString(),"ff0088");
  assert.equal(panels.getObjectByName("Fender_4").material.color.getHexString(),"204080");
  assert.ok(panels.children.every(x=>x.visible));
  fit.dispose();
});

test("door travel uses the measured release path, stays rigid and never drifts across repeated openings",()=>{
  const {core,panels}=fixture(), fit=assembleCoast(core,panels);
  const rest=fit.doors.map(d=>d.pivot.position.clone());
  for (const variant of [1,2,4,8]) {
    fit.choose(variant,0);
    for (let n=0;n<20;n++) for(const deg of [0,.025,.25,.6,1,3,10,35,60,25,3,1,.6,.25,.025,0]){
      for (const [k,d] of fit.doors.entries()){
        d.move(deg*Math.PI/180);
        assert.equal(d.pivot.rotation.y,-d.side*(deg===60?Math.PI/3:deg*Math.PI/180));
        const diff=d.pivot.position.clone().sub(rest[k]);
        if(!deg || deg>=10) assert.ok(diff.length()<1e-9);
        else assert.ok(d.side*diff.x>0 && Math.abs(diff.z-.3*d.side*diff.x)<1e-9);
        if(deg===.6)assert.ok(Math.abs(Math.abs(diff.x)-.012)<1e-9);
        assert.ok(d.pivot.scale.equals(new Vector3(1,1,1)));
        assert.deepEqual(d.pivot.children[0].position.toArray(),[-d.side*.8,0,-.6]);
      }
    }
  }
  fit.dispose();
});

test("partial downloads and missing hinge calibration leave the cached car alone",()=>{
  const {core,panels}=fixture();
  panels.remove(panels.getObjectByName("Fender_8"));
  assert.throws(()=>assembleCoast(core,panels),/Incomplete/);
  assert.equal(coastHubs(core).length,4);
  core.getObjectByName("DoorR").userData.coastHinge=undefined;
  assert.throws(()=>assembleCoast(core,panels),/hinge/);
});

test("the garage and driving rig copy motion from each physical corner",()=>{
  const {core,panels}=fixture(), fit=assembleCoast(core,panels);
  try {
    assert.deepEqual(fit.wheels.map(w=>w.sourceIndex),[1,0,3,2]);
    const sources=Array.from({length:4},(_,i)=>{
      const carrier=new Group();
      carrier.position.x=i%2===0 ? .81 : -.81;
      carrier.rotation.y=.08*(i+1);
      return {carrier,front:i<2,angle:i+2,radius:fit.radius*.95};
    });
    followGarageWheels(fit,[...sources].reverse());
    for(const {sourceIndex,pivot,spin} of fit.wheels){
      const source=sources[sourceIndex];
      assert.equal(pivot.rotation.y,source.front?source.carrier.rotation.y:0);
      assert.ok(Math.abs(spin.rotation.x-source.angle*.95)<1e-6);
    }
  } finally {fit.dispose();}
});

test("on foot the chosen body stays visible and its door follows the physical hinge",()=>{
  assert.equal(coastDriverView("FIRST_PERSON",true,false,false),true);
  for(const flags of [[true,true,false],[false,false,false],[true,false,true]])
    assert.equal(coastDriverView("FIRST_PERSON",...flags),false);
  assert.equal(coastDriverView("CHASE",true,false,false),false);
  const {core,panels}=fixture(), fit=assembleCoast(core,panels);
  try {
    const pivot=new Group();
    pivot.position.x=.8;
    for (const angle of [-.7,-.2,0]) {
      pivot.rotation.y=angle;
      followCoastDoors(fit.doors,core,[{part:"door-right",pivot}]);
      for(const door of fit.doors)
        assert.ok(door.pivot.rotation.y===(door.side>0?angle:0));
    }
  } finally {fit.dispose();}
});

test("replay exit and re-entry with both skeletons and each physical door",async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  try {
    const {createHubVehicleRig}=await server.ssrLoadModule("/src/game/hub/hubVehicleRig.ts");
    const {replayCoastMotion}=await server.ssrLoadModule("/src/assets/coastMotionReplay.ts");
    const {core,panels}=fixture(), fit=assembleCoast(core,panels);
    const rig=createHubVehicleRig(carSource("brz"),"brz");
    try {
      for(const [gender,variant] of [["female",4],["male",8]]) {
        fit.choose(variant,0);
        const skeleton=await readFile(new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url),"utf8");
        const {scene}=await new GLTFLoader().parseAsync(skeleton,"");
        for (const side of [1,-1]) for (const kind of ["exit","enter"]) {
          const count=replayCoastMotion(scene,rig,fit,side,kind,
            message=>assert.fail([gender,side,kind,message].join(" / ")));
          assert.equal(count,kind==="exit"?349:343);
          assert.ok(fit.doors.every(d=>d.pivot.rotation.y===0));
          assert.equal(scene.parent,null);
        }
      }
    } finally {rig.dispose();fit.dispose();}
  } finally {await server.close();}
});

test("the modular rim spins on its own axle even when the source disc is tilted",()=>{
  const source=new Group(), spin=new Group();
  const across=new Vector3(1,0,0), tilted=new Vector3(1,.025,-.013).normalize();
  for (const angle of [-5,-Math.PI,-.25,0,.25,Math.PI,5,2*Math.PI]) {
    source.quaternion.setFromAxisAngle(tilted,angle);
    followCoastSpin(spin,source);
    assert.ok(across.clone().applyQuaternion(spin.quaternion).distanceTo(across)<1e-9);
    const radial=new Vector3(0,1,0).applyQuaternion(spin.quaternion);
    assert.ok(radial.distanceTo(new Vector3(0,Math.cos(angle),Math.sin(angle)))<1e-9);
  }
});
