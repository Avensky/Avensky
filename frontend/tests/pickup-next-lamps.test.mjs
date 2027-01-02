import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3} from "three";
import {parseGlb} from "../scripts/garage-parts.mjs";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {VehicleFlags} from "../src/store/input/protocol/inputMasks.ts";
import {bindLampFit, fittedBeamMounts} from "../src/vehicles/tools/completeRoadLamps.ts";
import {prepareReviewLampDraw} from "../src/vehicles/tools/reviewLampDraw.ts";
import {auditReviewLamps} from "../src/vehicles/tools/reviewLamps.ts";
import {addFordRearLamps} from "../src/vehicles/tools/fordRearLamps.ts";
import {fitTurnEdges} from "../src/vehicles/tools/roadLampSurface.ts";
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

test("both F-150 cabs share four signal panes and fall back to both headlight edges",()=>{
  const root=new Group(), cab=new Group(), tail=new Mesh();
  cab.name="F150_Crew_Cab";
  root.add(cab);
  cab.add(tail);
  const points=new Float32BufferAttribute(528*3,3), index=Array(1341).fill(0);
  function pane(first,end,j,x,X,y,Y,z,Z) {
    points.setXYZ(j,x,y,z);
    points.setXYZ(j+1,X,Y,Z);
    points.setXYZ(j+2,x,Y,z);
    for(let i=first;i<end;i++) index[i]=j+i%3;
  }
  pane(171,189,0,.7785,.8475,1,1.0803,2.596,2.6613);
  pane(756,774,3,-.8589,-.7903,1.0015,1.0815,2.5919,2.6575);
  pane(444,756,6,1.0026,1.0279,.9159,.9353,2.5246,2.554);
  pane(1029,1341,9,-1.039,-1.0139,.9173,.9367,2.5198,2.5493);
  const lens=new Mesh(new BufferGeometry().setAttribute("position",points).setIndex(index),
    new MeshStandardMaterial({name:"Lens"}));
  lens.name="F150_Lens";
  cab.add(lens);
  function check(fitted,crewCab=true,offset=0,rightOffset=0) {
    root.updateMatrixWorld(true);
    const xyz=[.6,1,2.7, .8,1,2.7, .8,1.1,2.7, -.6,1,2.7, -.8,1,2.7, -.8,1.1,2.7];
    const faces=[0,1,2,3,4,5], roles=faces.map(()=>1);
    addFordRearLamps(root,root.matrixWorld.clone().invert(),tail,crewCab,xyz,roles,faces);
    assert.equal(faces.length,fitted?666:6);
    assert.equal(xyz.length,roles.length*3);
    for (const role of [6,7]) assert.equal(faces.filter(i=>roles[i]===role).length,fitted?330:0);
    if (fitted) {
      const shift=crewCab ? 0 : -.39;
      const corner=roles.findIndex((role,i)=>role===6 && xyz[i*3]>1);
      assert.ok(Math.abs(xyz[corner*3]-1.0026-offset)<1e-5);
      assert.ok(Math.abs(xyz[corner*3+2]-2.5246-shift-offset)<1e-5);
      const right=roles.findIndex((role,i)=>role===7 && xyz[i*3]<-1);
      assert.ok(Math.abs(xyz[right*3]+1.039+rightOffset)<1e-5);
      assert.ok(Math.abs(xyz[right*3+2]-2.5198-shift-rightOffset)<1e-5);
      assert.ok(Math.abs(xyz[roles.indexOf(7)*3]+.8589)<1e-5);
      assert.ok(Math.abs(points.getX(6)-1.0026)<1e-5);
    }
    const g=new BufferGeometry().setIndex(faces);
    g.setAttribute("position",new Float32BufferAttribute(xyz,3));
    g.setAttribute("lensRole",new Float32BufferAttribute(roles,1));
    const edges=fitTurnEdges(g);
    for (const i of [1,4]) assert.equal(edges.getX(i),Number(!fitted));
  }
  check(true);
  const trim=new Mesh();
  trim.name="F150_Graphite";
  trim.geometry.setAttribute("position",new Float32BufferAttribute(39671*3,3));
  trim.geometry.setIndex(Array(79227).fill(0));
  cab.add(trim);
  check(true,true,.0025,.001);
  trim.removeFromParent();
  check(true);
  check(false,false);
  cab.name="F150_Single_Cab";
  check(false,false); // Crew lens in a shorter cab.
  lens.position.z=-.39;
  check(true,false);
  check(false,true);
  const duplicate=lens.clone();
  cab.add(duplicate);
  check(false,false);
  duplicate.removeFromParent();
  lens.geometry.setDrawRange(0,1340);
  check(false,false);
  lens.geometry.setDrawRange(0,Infinity);
  lens.material.visible=false;
  check(false,false);
  lens.material.visible=true;
  check(true,false);
  lens.position.z=0;
  cab.name="F150_Crew_Cab";
  points.setZ(10,2.61); // Invalid last pane must roll back the first three.
  check(false);
  points.setZ(10,2.5493);
  lens.position.z=.02;
  check(false);
  lens.position.z=0;
  lens.visible=false;
  check(false);
  lens.visible=true;
  check(true);
  lens.removeFromParent();
  check(false);
});

function checkLights(root,id,[headlights,tail,stop,reverse]) {
  assert.deepEqual(auditReviewLamps(id,root),{ok:true,headlights,brakes:tail+stop});
  const draw=prepareReviewLampDraw(id,root);
  const {geometry,material}=draw.mesh;
  const {position,lensRole,lampState,turnEdge}=geometry.attributes;
  const sides={1:[0,0],4:[0,0],5:[0,0],11:[0,0]};
  const turns={6:[0,0,0],7:[0,0,0]};
  if(id===crew) Object.assign(sides,{6:[0,0],7:[0,0]});
  for(const i of geometry.index.array) {
    const role=lensRole.getX(i);
    sides[role][Number(position.getX(i)>0)]++;
    if(id===crew && (role===1 || role===4)) assert.equal(turnEdge.getX(i),0);
    if(id===crew && role===5) assert.ok(position.getY(i)>1.85 && position.getZ(i)<-.95);
    if(id===crew && (role===6 || role===7)) {
      const x=Math.abs(position.getX(i)), z=position.getZ(i);
      assert.ok(z< -2.7 || (z>2.5 && z<2.67));
      turns[role][z<0 ? 0 : x<1 ? 1 : 2]++;
    }
    if(role===1) assert.ok(position.getZ(i)>2.2);
    if(role===4 || role===11) assert.ok(position.getZ(i)<-2.7);
    if(role===5 || role===11) assert.equal(turnEdge.getX(i),0);
  }
  for(const [role,n] of [[1,headlights],[4,tail],[11,reverse]]) {
    assert.deepEqual(sides[role],[n*1.5,n*1.5]);
  }
  assert.equal(sides[5][0]+sides[5][1],stop*3);
  if(id===crew) {
    assert.deepEqual(sides[6],[0,444]);
    assert.deepEqual(sides[7],[444,0]);
    for (const side of [6,7]) assert.deepEqual(turns[side],[114,18,312]);
    // Check the view through each fender corner against its actual trim.
    const trim=root.getObjectByName("F150_Graphite"), ids=geometry.index.array;
    for(let j=0;j<ids.length;j+=3) {
      const i=ids[j];
      if(![6,7].includes(lensRole.getX(i)) || Math.abs(position.getX(i))<=1) continue;
      const center=new Vector3();
      for(let k=0;k<3;k++) center.add(new Vector3().fromBufferAttribute(position,ids[j+k]));
      center.divideScalar(3);
      const outward=new Vector3(Math.sign(center.x),0,1).normalize();
      const ray=new Raycaster(center.addScaledVector(outward,.04),outward.negate(),0,.03995);
      assert.equal(ray.intersectObject(trim,false).length,0,"trim hides a crew repeater");
    }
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
