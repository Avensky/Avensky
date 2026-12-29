import test from "node:test";
import assert from "node:assert/strict";
import { inspectCabin } from "../src/game/preview/cabinVisibility.ts";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture, Vector3 } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { opticRole } from "../src/vehicles/tools/vehicleOptics.ts";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { exteriorReport } from "../scripts/fleet-textures.mjs";
import { queue,referenceProps } from "../scripts/garage-exterior.mjs";

test("prop sources produce only role IDs and cannot donate a body or an atlas",()=>{
  const names=["body","rally_lamp_L","auxiliary_light_R","rear_wing","exhaust","window","mirror_glass","wiper","roll_cage"];
  const report=referenceProps({nodes:names.map((name,mesh)=>({name,mesh})),images:[{uri:"ignore"}]});
  assert.deepEqual(report.auxiliary,[1,2]);assert.deepEqual(report.spoiler,[3]);
  assert.deepEqual(report.exhaust,[4]);assert.deepEqual(report.wiper,[7]);
  assert.deepEqual(report.cage,[8]);
  assert.ok(!Object.hasOwn(report,"body")&&!Object.hasOwn(report,"images"));
});

test("glass and masks retain separate roles within the same hood assembly",()=>{
  const make=(name,params={})=>new MeshStandardMaterial({name,...params});
  const parts=[make("Tail_Light_Lens",{color:0xa20b04}),make("headlamp_glass"),
    make("right_side_window"),make("mirror_face"),make("mirror_housing"),
    make("hood_vent",{map:new Texture(),alphaTest:.35,transparent:true}),
    make("bumper_air_duct",{alphaMap:new Texture(),transparent:true}),
    make("headlight_reflector"),make("side_reflector",{color:0xe40800}),
    make("brake_light",{emissive:0xff0000}),make("rear_light_lens",{alphaTest:.4})];
  const car=new Mesh(new BoxGeometry(),parts);
  const reset=prepareTrialSurfaces("review-fixture",car);
  const m=car.material;
  for(const idx of [0,1,2]){
    assert.ok(m[idx].transparent && !m[idx].depthWrite && m[idx].opacity>0 && m[idx].opacity<.5);
    assert.equal(parts[idx].opacity,1);
  }
  assert.equal(m[0].color.getHex(),parts[0].color.getHex());
  assert.equal(m[2].userData.cabinWindow,true);
  assert.ok(m[3].metalness>.9 && m[3].roughness<.1 && m[3].depthWrite && !m[3].transparent);
  for(const idx of [4,5,6,7,9,10])assert.equal(m[idx],parts[idx]);
  assert.equal(m[8].userData.passiveReflector,true);
  assert.equal(m[8].emissive.getHex(),0);
  const shader={fragmentShader:ShaderLib.standard.fragmentShader};
  m[8].onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes("dot(geometryViewDir, directLight.direction)"));
  assert.ok(shader.fragmentShader.indexOf("getSpotLightInfo")<shader.fragmentShader.indexOf("dot(geometryViewDir, directLight.direction)"));
  reset();reset();assert.equal(car.material,parts);
});

test("a shared reflector slot cannot light the housing or another car",()=>{
  const source=new MeshStandardMaterial({name:"plain"});
  const root=new Group(), panel=new Mesh(new BoxGeometry(),source), lens=panel.clone();
  lens.name="rear_reflector"; panel.name="front_fender";
  root.add(panel,lens);
  const release=prepareLampLenses(root);
  assert.notEqual(lens.material,source);
  assert.equal(panel.material,source);
  assert.equal(source.userData.passiveReflector,undefined);
  assert.equal(opticRole("headlight_reflector"),undefined);
  assert.equal(opticRole("tail_light_bulb"),undefined);
  assert.equal(opticRole("mirror.001"),undefined);
  release();assert.equal(lens.material,source);
});

test("queue covers registered vehicles and keeps alias-level overrides",()=>{
  const list=queue();
  assert.ok(list.some(r=>r.id==="stage-supra-1998" && r.tier==="full"));
  assert.ok(list.some(r=>r.id==="review-tacoma-baja" && r.tier==="full"));
  assert.ok(list.some(r=>r.id==="brz" && r.tier==="near"));
  assert.ok(list.some(r=>r.id==="brz" && r.nitrous==="seat or model-specific"));
  assert.ok(list.some(r=>r.motion==="boat") && list.some(r=>r.motion==="plane"));
  assert.ok(list.every(r=>r.url.endsWith(".glb")));
  assert.ok(!list.some(r=>r.id==="review-wrx-sti-spec-c"));
  assert.equal(list.filter(r=>r.id==="review-wrx-sti-sti").length,1);
  assert.equal(new Set(list.map(r=>r.id+"/"+r.tier)).size,list.length);
});

test("labels open review items and never certify a missing or unnamed part",()=>{
  const names=["hood_vent_opening","bumper_intake_alpha","rear_light_lens","mirror_glass",
    "trunk_N2O_bottle","rear_window","exhaust_pipe","side_reflector","roll_cage"];
  const raw={nodes:[{mesh:0}],meshes:[{primitives:names.map((_,material)=>({material}))}],
    materials:names.map(name=>({name}))};
  const a=exteriorReport(raw);
  assert.ok(a.review.some(v=>v.startsWith("hood opening")));
  assert.ok(a.review.some(v=>v.startsWith("possibly filled")));
  assert.ok(a.review.some(v=>v.startsWith("opaque optical")));
  assert.equal(a.parts.nitrous.length,1);
  assert.ok(a.unclassified.includes("head"));
  assert.equal(a.status,"needs visual inspection");
  raw.materials[1].alphaMode="MASK";
  raw.materials.push({name:"hood_louver"});
  raw.meshes[0].primitives.push({material:names.length});
  assert.ok(!exteriorReport(raw).review.some(v=>/hood opening|possibly filled/.test(v)));
});

test("cabin checks flag a pipe across glass and a bottle blocking the driver",()=>{
  const car=new Group();
  const part=(name,x,z)=>{
    const mesh=new Mesh(new BoxGeometry(1,1,.2),new MeshStandardMaterial());
    mesh.name=name;mesh.position.set(x,0,z);car.add(mesh);return mesh;
  };
  part("rear_window",0,-2);
  const pipe=part("exhaust_pipe",0,-2);
  const tank=part("nitrous_bottle",0,-1);
  const original=inspectCabin(car);
  assert.equal(original.eyeAvailable,false);
  assert.equal(original.rays,0);
  assert.deepEqual(original.possibleExhaustConflicts,[[1,0]]);
  assert.equal(original.bottleCandidates.length,1);
  assert.ok(inspectCabin(car,new Vector3()).possibleSightlineBlocks.length);
  tank.position.x=2;pipe.position.y=-1.5;
  const clear=inspectCabin(car,new Vector3());
  assert.equal(clear.rays,9);
  assert.equal(clear.possibleSightlineBlocks.length,0);
  assert.equal(clear.possibleExhaustConflicts.length,0);
});

test("the Palomar R keeps opaque trim under its badge corrections and transparent grilles",()=>{
  const root=new Group(), raw=new Map();
  for(const [slot, name] of [[1,"MAT_Details_MAT"],[2,"MAT_Details_EXT"],[3,"MAT_Carpaint"],[4,"m:MAT_Glass_013"],
    [5,"Tire_Brake"],[6,"MAT_Details_Disk"],[7,"MAT_Details_Grid"],[8,"MAT_Details_Grid"],[12,"MAT_Details_INT"]]){
    const material=new MeshStandardMaterial({name,transparent:true,opacity:.4,depthWrite:false,map:new Texture()});
    material.userData.avenlab={id:"material_"+slot};
    const mesh=new Mesh(new BoxGeometry(),material);
    raw.set(slot,{mesh,material});root.add(mesh);
  }
  const release=prepareTrialSurfaces("review-bmw-m3-e46-gtr-2005",root);
  for(const [slot,{mesh,material}] of raw){
    const transparent=[4,7,8].includes(slot);
    assert.equal(mesh.material.transparent,transparent,"slot "+slot);
    assert.equal(mesh.material.depthWrite,!transparent);
    if(!transparent)assert.equal(mesh.material.opacity,1);
    if(slot===2||slot===12)assert.equal(mesh.material.map,material.map);
  }
  release();
  for(const {mesh,material} of raw.values())assert.equal(mesh.material,material);
});

test("unpainted rolling parts, transparent panels, plate and badge candidates surface for review",()=>{
  const names=["tire","alloy_rim","tire_whitewall","brake_disc","rim_badge","registration_plate","body_paint","rim_face"];
  const raw={nodes:[{mesh:0}],meshes:[{primitives:names.map((_,material)=>({material,attributes:material===7?{COLOR_0:2}:{}}))}],
    materials:names.map(name=>({name,alphaMode:name==="body_paint"?"BLEND":"OPAQUE"}))};
  const r=exteriorReport(raw);
  assert.equal(r.review.filter(v=>v.startsWith("uncolored")).length,2);
  assert.equal(r.review.filter(v=>v.startsWith("possible see-through")).length,1);
  assert.equal(r.parts.plate.length,1);
  assert.equal(r.parts.badge.length,1);
});

test("an unnamed pipe merged into cabin trim still triggers glass contact without changing the indices",()=>{
  const car=new Group();
  car.position.set(20,2,1);
  car.rotation.y=.59;
  const glass=new Mesh(new BoxGeometry(1,.6,.01),new MeshStandardMaterial({name:"rear_window"}));
  glass.position.z=-1;
  const part=new Mesh(new BoxGeometry(.1,.1,1),new MeshStandardMaterial());
  part.name="SM_Interior";
  part.position.z=-1;
  car.add(glass,part);
  const original=[...glass.geometry.index.array];
  const report=inspectCabin(car);
  assert.equal(report.exhaustParts.length,0);
  assert.deepEqual(report.glazingContacts,[[1,0]]);
  assert.deepEqual([...glass.geometry.index.array],original);
  part.position.x=2;
  assert.deepEqual(inspectCabin(car).glazingContacts,[]);
});

test("default tires and rims get separate finishes without painting whitewalls or custom wheels",()=>{
  const materials=["TireMaterial.002","RimMaterial.002","tyre_whitewall","Rim","Rim.1","Tire","steering_wheel"].map(name=>new MeshStandardMaterial({name}));
  materials[3].map=new Texture();
  materials[4].vertexColors=true;
  materials[5].color.set("#403040");
  const mesh=new Mesh(new BoxGeometry(),materials);
  const undo=prepareTrialSurfaces("review-fixture",mesh);
  assert.ok(mesh.material[0].color.r<.05 && mesh.material[0].metalness===0);
  assert.ok(mesh.material[1].color.r>.1 && mesh.material[1].metalness>.7);
  for(let i=2;i<materials.length;i++)assert.equal(mesh.material[i].color.getHex(),materials[i].color.getHex());
  undo();
  assert.equal(mesh.material,materials);
  const source=[0,1,2,3].map(i=>new MeshStandardMaterial({name:"wheel."+i}));
  for(const m of source)m.color.setRGB(.8,.8,.8);
  const wheels=new Mesh(new BoxGeometry(),source);
  const release=prepareTrialSurfaces("stage-supra-1998",wheels);
  assert.equal(new Set(wheels.material.map(m=>m.color.getHex())).size,4);
  assert.ok(wheels.material[0].color.r<.05);
  assert.ok(wheels.material[1].metalness>.7);
  release();
  assert.equal(wheels.material,source);
});
