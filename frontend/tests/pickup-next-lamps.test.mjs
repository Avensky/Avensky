import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial} from "three";
import {parseGlb} from "../scripts/garage-parts.mjs";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {VehicleFlags} from "../src/store/input/protocol/inputMasks.ts";
import {bindLampFit, fittedBeamMounts} from "../src/vehicles/tools/completeRoadLamps.ts";
import {prepareReviewLampDraw} from "../src/vehicles/tools/reviewLampDraw.ts";
import {auditReviewLamps} from "../src/vehicles/tools/reviewLamps.ts";
import {SERVICE_BRAKE_LAMP} from "../src/vehicles/tools/roadLensData.ts";
import {prepareTrialSurfaces} from "../src/vehicles/tools/trialSurfaces.ts";

const colorado="review-colorado-z71", centennial="review-silverado-centennial", crew="review-f150-raptor-crew";

test("crew tint leaves both projector covers clear and restores shared materials",()=>{
  const root=new Group(), original=new MeshStandardMaterial({name:"Smoke_Glass"});
  const geometry=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(3087*3,3));
  geometry.attributes.position.setZ(1,2.6);
  geometry.setIndex(Array.from({length:11238},(_,i)=>Number(i>=468 && i<6318)));
  const part=new Mesh(geometry,original);
  part.name="F150_Smoke_Glass";
  root.add(part);
  const restore=prepareTrialSurfaces(crew,root);
  assert.deepEqual(part.geometry.groups.map(g=>g.count),[5388,5850]);
  const [window,lamp]=part.material;
  assert.ok(window.userData.cabinWindow && !lamp.userData.cabinWindow && lamp.userData.opticalCover);
  window.opacity=.95;
  assert.ok(lamp.opacity<.2 && !lamp.depthWrite && lamp.transparent);
  assert.equal(original.opacity,1);
  restore();
  assert.equal(part.geometry,geometry);
  assert.equal(part.material,original);
  assert.equal(geometry.groups.length,0);
});

function checkLights(root,id,[headlights,tail,stop,reverse]) {
  assert.deepEqual(auditReviewLamps(id,root),{ok:true,headlights,brakes:tail+stop});
  const draw=prepareReviewLampDraw(id,root);
  const {geometry,material}=draw.mesh;
  const {position,lensRole,lampState,turnEdge}=geometry.attributes;
  const sides={1:[0,0],4:[0,0],5:[0,0],11:[0,0]};
  if(id===crew) Object.assign(sides,{6:[0,0],7:[0,0]});
  for(const i of geometry.index.array) {
    const role=lensRole.getX(i);
    sides[role][Number(position.getX(i)>0)]++;
    if(id===crew && role===4) assert.equal(turnEdge.getX(i),0);
    if(id===crew && role===5) assert.ok(position.getY(i)>1.85 && position.getZ(i)<-.95);
    if(id===crew && (role===6 || role===7)) assert.ok(position.getZ(i)<-2.7);
    if(role===1) assert.ok(position.getZ(i)>2.2);
    if(role===4 || role===11) assert.ok(position.getZ(i)<-2.7);
    if(role===5 || role===11) assert.equal(turnEdge.getX(i),0);
  }
  for(const [role,n] of [[1,headlights],[4,tail],[11,reverse]]) {
    assert.deepEqual(sides[role],[n*1.5,n*1.5]);
  }
  assert.equal(sides[5][0]+sides[5][1],stop*3);
  if(id===crew) {
    assert.deepEqual(sides[6],[0,114]);
    assert.deepEqual(sides[7],[114,0]);
  }
  if(id===centennial)assert.deepEqual(sides[5],[66,66]);
  const unbind=bindLampFit("pickup",id,geometry);
  const mounts=fittedBeamMounts("pickup",id);
  assert.ok(mounts[0][0]<-.65 && mounts[1][0]>.65);
  assert.ok(mounts.every(([,y,z])=>y>1 && y<1.32 && z>2.59 && z<2.79));
  for(const beam of [0,1,2]) for(const brake of [0,1]) for(const backup of [true,false]) {
    draw.update(beam ? VehicleFlags.HEADLIGHTS : 0,(beam===2 ? 8 : 0) | (brake ? SERVICE_BRAKE_LAMP : 0),.2,backup);
    assert.equal(draw.mesh.visible,Boolean(beam || brake || backup));
    assert.deepEqual([...lampState.array],[beam,brake,0,0]);
    assert.equal(material.uniforms.reversePower.value,Number(backup));
  }
  unbind();
  draw.dispose();
}

// Synthetic indexed pairs keep the lamp circuit and strict fit checks active
// even on CI runs without private models.
test("Centennial separates brake-only bulbs from tail, reverse and tinted panes",()=>{
  const root=new Group(), cab=new Group();
  cab.name="Centennial_CrewCab";
  root.add(cab);
  function pair(name,slot,n,faces,[x,y,z,X,Y,Z]){
    const points=new Float32BufferAttribute(n*3,3),index=[];
    for(const sign of [-1,1]){
      const start=sign<0?0:3;
      points.setXYZ(start,sign*x,y,z);
      points.setXYZ(start+1,sign*X,Y,Z);
      points.setXYZ(start+2,sign*x,Y,Z);
      for(let j=0;j<faces;j++)index.push(start,start+1,start+2);
    }
    const geometry=new BufferGeometry().setAttribute("position",points).setIndex(index);
    const part=new Mesh(geometry,new MeshStandardMaterial({name:slot,transparent:true}));
    part.name=name;
    cab.add(part);
    return part;
  }
  const cover=pair("CEN_ClearLens","Headlamp lens",166,116,[.57932,1.14765,2.41866,.93006,1.43147,2.66368]);
  pair("CEN_Taillights","Taillamp",228,184,[.79023,1.14469,-2.91802,.96911,1.48222,-2.7098]);
  pair("CEN_BrakeBulbs","Brake",80,22,[.80648,1.35878,-2.90439,.88243,1.4497,-2.87229]);
  const bulb=pair("CEN_ReverseBulbs","Reverse",80,22,[.79986,1.15535,-2.90587,.88746,1.26716,-2.87163]);
  const glass=pair("CEN_Glass","Cabin glass",90,51,[.3,1.58,.1,.89,2.05,1.49]);
  const restore=prepareTrialSurfaces(centennial,root);
  assert.ok(glass.material.userData.cabinWindow);
  assert.ok(!cover.material.userData.cabinWindow && !cover.material.depthWrite);
  assert.equal(bulb.material.emissiveIntensity,0);
  checkLights(root,centennial,[232,368,44,44]);
  restore();
  assert.equal(bulb.material.emissiveIntensity,1);
  bulb.position.z+=.02;
  assert.equal(prepareReviewLampDraw(centennial,root),undefined);
  assert.equal(prepareReviewLampDraw(colorado,root),undefined);
  assert.equal(prepareReviewLampDraw(crew,root),undefined);
});

// The headless loader stubs images. Decode the exact embedded diffuse map,
// then sample triangle-centre UVs on each rolling rim, tire and cabin part.
async function checkMaps(bytes,root,cabin) {
  const doc=parseGlb(bytes), images=new Map();
  const wheels=["Front_Left","Front_Right","Rear_Left","Rear_Right"]
    .flatMap(k=>["Wheel_"+k,"Rubber_"+k]);
  for(const name of [...wheels,...cabin]){
    const {geometry,material}=root.getObjectByName(name);
    assert.ok(material.map && geometry.attributes.uv,name);
    const slot=doc.materials.find(m=>m.name===material.name);
    const tex=doc.textures[slot.pbrMetallicRoughness.baseColorTexture.index];
    const view=doc.bufferViews[doc.images[tex.source].bufferView];
    if(!images.has(view)){
      const start=28+bytes.readUInt32LE(12)+(view.byteOffset??0);
      images.set(view,await sharp(bytes.subarray(start,start+view.byteLength)).removeAlpha().raw().toBuffer({resolveWithObject:true}));
    }
    const {data,info:{width,height,channels}}=images.get(view);
    const uv=geometry.attributes.uv,index=geometry.index.array;
    const colors=new Set();
    for(let i=0;i<index.length;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2];
      const x=(uv.getX(a)+uv.getX(b)+uv.getX(c))/3;
      const y=(uv.getY(a)+uv.getY(b)+uv.getY(c))/3;
      const offset=(Math.floor((x-Math.floor(x))*width)+Math.floor((y-Math.floor(y))*height)*width)*channels;
      colors.add(data.readUIntBE(offset,channels));
    }
    assert.ok(colors.size>=4,name+" sampled "+colors.size+" colors");
  }
}

const crewCab=["F150_Dash","F150_Leather","F150_Gauges"];
for(const [id,env,counts,glazing,cabin,rear] of [
  [colorado,"AVENSKY_COLORADO_GLB",[458,534,80,18],3,["Seat_Driver","Steering_Wheel","Colorado_Dashboard","Colorado_Cluster"],"Colorado_Reverse"],
  [centennial,"AVENSKY_CENTENNIAL_GLB",[232,368,44,44],1,["CEN_Seats","CEN_Steering","CEN_Interior","CEN_InstrumentInsert"],"CEN_ReverseBulbs"],
  [crew,"AVENSKY_RAPTOR_CREW_GLB",[222,140,4,16],1,crewCab,"F150_Tail"],
  [crew,"AVENSKY_RAPTOR_CREW_DISTANCE_GLB",[222,140,4,16],1,crewCab,"F150_Tail"],
]){
  if(!process.env[env])continue;
  test(env+" maps real wheel and cabin textures and switches each fitted lamp circuit",async()=>{
    const bytes=await readFile(process.env[env]);
    const {scene}=await loadVehicleGeometry(bytes);
    const lamp=scene.getObjectByName(rear), source=lamp.material;
    const restore=prepareTrialSurfaces(id,scene);
    assert.equal(lamp.material.emissiveIntensity,0);
    assert.equal(lamp.material.emissiveMap,source.emissiveMap);
    let windows=0;
    scene.traverse(m=>{
      if(m instanceof Mesh) for(const material of [m.material].flat()){
        if(material.userData.cabinWindow)windows++;
        if(material.transparent)assert.equal(material.depthWrite,false,m.name);
      }
    });
    assert.equal(windows,glazing);
    await checkMaps(bytes,scene,cabin);
    checkLights(scene,id,counts);
    restore();
    assert.equal(lamp.material,source);
    checkLights(scene,id,counts);
    lamp.position.z+=.02;
    assert.equal(prepareReviewLampDraw(id,scene),undefined);
  });
}
