import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from "three";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";
import { applyShowroomPaint, applyShowroomHighlights } from "../src/game/preview/garageVehiclePaint.ts";
import { vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { workshopOrder, workshopResults } from "../src/game/heroes/workshopGroups.ts";
import { bindLampFit, completeRoadLamps, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";

function draw(slot, v, i, name = "") {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(3*v), 3));
  if (i) g.setIndex(new BufferAttribute(new Uint16Array(i),1));
  const m = new Mesh(g, new MeshStandardMaterial({name: slot}));
  m.name = name;
  return m;
}

test("only the two printed headrest patches disappear from the BRZ", () => {
  const root = new Group();
  for (const index of [132,134]) root.add(draw("material_43",6,6,"Mesh"+index+"__9_0"));
  root.add(draw("material_43",6,6,"OTHER"), draw("red1",9054,9174,"Mesh132_red1_0"));
  const copy = root.clone();
  const undo = cleanRoadMarks(copy,"brz");
  assert.deepEqual(copy.children.map(m=>m.visible),[false,false,true,true]);
  assert.ok(root.children.every(m=>m.visible));
  undo();
  assert.ok(copy.children.every(m=>m.visible));
});

test("AE86 removes only the measured grille letters", () => {
  const root = new Group();
  root.add(draw("Trueno.002",353,501,"Plane012_6"),draw("Trueno.002",353,501,"Headlights"),draw("Trim1.002",45499,231324,"Plane012_5"));
  const undo=cleanRoadMarks(root,"ae86");
  assert.deepEqual(root.children.map(m=>m.visible),[false,true,true]);
  undo();
  assert.ok(root.children.every(m=>m.visible));
});

test("A90 and Skyline remove badge sheets, keep optics and preserve changed exports", () => {
  for (const [id, slot, v, i] of [["supra","t:Toyota_GRSupraTNR6_2020BadgeG_Material1",118,342],
    ["skyline34","rNissan_SkylineGTRR34F2_1999BadgeA_Material1",93,135]]) {
    const root=new Group();
    root.add(draw(slot,v,i),draw(slot,v+1,i),draw("red_glass",596,2274),draw("grille",v,i));
    cleanRoadMarks(root,id);
    assert.deepEqual(root.children.map(m=>m.visible),[false,true,true,true]);
  }
});

test("Skyline gets a new silver coat, reversible stripes and plain rubber on detached wheels", () => {
  const body = new MeshPhysicalMaterial({name:"rNissan_SkylineGTRR34F2_1999Paint_Material1", map:new Texture()});
  const root = new Group(), wheel = new Group();
  const m = body.clone();
  root.add(new Mesh(new BufferGeometry(),m));
  const side = draw("brack",112,408), disc=draw("brack",343,1254);
  const tread = draw("TireRubber_rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.003",453,1536);
  wheel.add(side,disc,tread);
  const stock = side.material, cleanup = cleanRoadMarks(root,"skyline34",[wheel]);
  assert.equal(side.material.name,stock.name);
  assert.notEqual(side.material,stock);
  assert.equal(tread.material.name,"TireRubber_rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.003");
  assert.equal(tread.material.normalMap,null);
  assert.equal(tread.material.roughnessMap,side.material.roughnessMap);
  assert.equal(disc.material.name,"brack");
  applyShowroomPaint(root,"skyline34","factory");
  applyShowroomHighlights(root,.45,"factory",.42,"skyline34");
  assert.ok(body.map);
  assert.equal(m.map,null);
  assert.ok(m.roughness >= .4);
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <map_fragment>"};
  m.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/avKeyline/);
  assert.equal(shader.uniforms.avSkylineStock.value,1);
  applyShowroomPaint(root,"skyline34","factory","#b00060");
  assert.equal(shader.uniforms.avSkylineStock.value,0);
  assert.equal(m.color.getHexString(),"b00060");
  applyShowroomPaint(root,"skyline34","factory");
  assert.equal(m.color.getHexString(),"929fae");
  assert.equal(shader.uniforms.avSkylineStock.value,1);
  cleanup();
  assert.equal(side.material,stock);
});

test("workshop order is independent of asset arrival, without granting previews", () => {
  const entries = vehicleDirectory(["camaro","ae86","skyline34","brz","supra","charger70"].map(id=>({id,vehicle:id,name:id,role:"dps"})),
    ["Truck 10","Truck 2","Truck 1"].map(label=>({id:label,label,motion:"ground",fleetGroup:"truck"})),new Set(["Truck 10","Truck 2"]));
  const order = list=>workshopResults(list.sort(workshopOrder),"all",{mode:"Class",group:"",access:"",query:""}).results.map(e=>e.id);
  const expected = ["brz","supra","skyline34","ae86","camaro","charger70","Truck 2","Truck 10","Truck 1"];
  assert.deepEqual(order([...entries]),expected);
  assert.deepEqual(order([...entries].reverse()),expected);
  assert.equal(entries.at(-1).access,"preview");
});

test("only paired real lamp faces fill gaps, and a car swap releases its own beams", () => {
  const id="review-gr-supra-a91-cf", scene=new Group();
  function lens(slot,x,z) {
    const m=draw(slot,4,0);
    m.geometry.attributes.position.array.set([x-.06,.61,z, x+.06,.61,z, x+.06,.69,z, x-.06,.69,z]);
    m.geometry.setIndex([0,1,2,0,2,3]);
    return m;
  }
  scene.add(lens("Light_Glass",.6,2),lens("Window",-.6,2),lens("Red_glass",-.6,-2));
  assert.equal(completeRoadLamps(id,scene),undefined);
  scene.add(lens("Light_Glass",-.6,2),lens("Red_glass",.6,-2));
  const result=completeRoadLamps(id,scene);
  assert.equal(result.headlights,4);
  assert.equal(result.brakes,4);
  for (const mesh of scene.children) mesh.geometry = mesh.geometry.toNonIndexed();
  const unindexed = completeRoadLamps(id,scene);
  assert.equal(unindexed.geometry.attributes.position.count,16);
  unindexed.geometry.dispose();
  const undo=bindLampFit("driver",id,result.geometry);
  const pair=fittedBeamMounts("driver",id);
  assert.equal(pair.length,2);
  assert.equal(pair[0][2],2.01);
  assert.equal(fittedBeamMounts("passenger",id),undefined);
  const latest=bindLampFit("driver","next",result.geometry);
  undo();
  assert.equal(fittedBeamMounts("driver",id),undefined);
  assert.ok(fittedBeamMounts("driver","next"));
  latest();
  assert.equal(fittedBeamMounts("driver","next"),undefined);
  result.geometry.dispose();
});
