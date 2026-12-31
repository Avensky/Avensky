import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareRegisteredAlloys } from "../src/vehicles/tools/factoryAlloyFinish.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { finishBareRim } from "../src/vehicles/tools/fleetFinish.ts";
import { fitSupra98Surfaces } from "../src/vehicles/tools/supra98Surfaces.ts";
import { fitCharger70Surfaces } from "../src/vehicles/tools/charger70Surfaces.ts";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { extractWheelAssembly } from "../src/vehicles/tools/vehicleVisualRig.ts";

const models = [
  ["supra", "sports-cars", 4], ["ae86", "sports-cars", 4], ["camaro", "sports-cars", 4],
  ["mini", "compact-cars", 8], ["cx30", "suvs", 8], ["sierra", "pickups", 4],
  ["landcruiser", "suvs", 8], ["fortuner", "suvs", 4], ["skyline34", "sports-cars", 12],
];
const corners = ["fl", "fr", "rl", "rr"];
const alloy = m => m.customProgramCacheKey().includes("-turned-alloy");
function checkShader(material) {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  assert.equal((shader.vertexShader.match(/varying vec3 alloyPosition;/g) ?? []).length, 1);
  assert.equal((shader.fragmentShader.match(/float brushing=/g) ?? []).length, 1);
  return shader;
}
async function sceneFor(model, category, t) {
  const bytes = await readFile(new URL("../public/models/vehicles/land/"+category+"/"+model+"/model.glb", import.meta.url));
  if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") { t.skip("Install "+model); return; }
  return (await loadVehicleGeometry(bytes)).scene;
}
for (const [model, category, count] of models) test(model+" exact alloy slots in installed model and preview", async t => {
  const scene = await sceneFor(model, category, t);
  if (!scene) return;
  const originals = new Map();
  scene.traverse(node => { if (node.isMesh) originals.set(node, [node.material,node.geometry]); });
  const restore = prepareRegisteredAlloys(model,[scene]);
  assert.ok(restore, "complete fitted slot set");
  const changed = [...originals].filter(([n,[m]]) => n.material !== m);
  assert.equal(changed.length,count);
  for (const [n,[m,g]] of changed) {
    assert.ok(alloy(n.material));
    assert.equal(n.geometry,g);
    for (const key of ["map","normalMap","roughnessMap","metalnessMap","vertexColors"])
      assert.equal(n.material[key],m[key]);
    if (!(model === "sierra" || model === "landcruiser" && m.name === "roof_secondary"))
      assert.equal(n.material.color.getHex(),m.color.getHex());
    checkShader(n.material);
  }
  restore(); restore();
  for (const [node,[m,g]] of originals) { assert.equal(node.material,m); assert.equal(node.geometry,g); }
  const preview = prepareVehicleVisual(scene,model);
  let normalized = 0;
  preview.root.traverse(node=> { if (node.isMesh && alloy(node.material)) { normalized++; checkShader(node.material); } });
  assert.equal(normalized,count);
  preview.dispose();
  // The socket rig detaches wheel carriers; test actual topology after extraction.
  if (["mini","cx30","sierra","landcruiser","fortuner","skyline34"].includes(model)) {
    const rolling = scene.clone(true);
    const carriers = corners.map(corner => extractWheelAssembly(rolling,{
      model,corner,rootNames:["WHEEL_"+corner.toUpperCase()],isFixedPart: n=>n.name==="CALIPER_"+corner.toUpperCase()
    })?.carrier ?? null);
    const release = prepareRegisteredAlloys(model,[rolling,...carriers]);
    assert.ok(release);
    let detached = 0;
    for(const carrier of carriers) carrier?.traverse(n=>{if(n.isMesh && alloy(n.material))detached++;});
    assert.equal(detached,count);
    release();
  }
});

test("shared pickup slots never affect body/trim or incomplete wheels; legacy dark tint restores", () => {
  const source = new MeshStandardMaterial({name:"BlackPaint", color:0x121212, map:new Texture(), roughness:.8});
  const root = new Group(), geo = new BoxGeometry();
  const body = new Mesh(geo,source); body.name = "TRIM_GEO"; root.add(body);
  const wheels = corners.map(c=>{const wheel=new Mesh(geo,source);wheel.name="SPIN_"+c.toUpperCase()+"_GEO";return wheel;});
  root.add(...wheels.slice(0,3));
  assert.equal(prepareRegisteredAlloys("sierra",[root]),undefined);
  root.add(wheels[3]);
  const release = prepareRegisteredAlloys("sierra",[root]);
  assert.equal(body.material,source);
  assert.ok(wheels.every(n=>n.material===wheels[0].material && n.material!==source));
  const tint = applyGarageRims(root,"sierra","factory","#202226");
  assert.ok(wheels.every(n=>n.material.color.getHexString()==="202226" && n.material.roughness===.30));
  assert.ok(wheels.every(n=>alloy(n.material)));
  tint(); assert.ok(wheels.every(n=>n.material!==source));
  release(); assert.ok(wheels.every(n=>n.material===source));
  assert.equal(body.material,source);
  geo.dispose(); source.map.dispose(); source.dispose();
});

for (const [model, fit, expectedColor] of [
  ["supra-1998", fitSupra98Surfaces, 0xced6df], ["charger70", (scene)=>fitCharger70Surfaces("charger70",scene), 0xb8bfc5]
]) test(model+" retains model-specific wheel machining and shared alloy reflections", async t => {
  const scene = await sceneFor(model,"sports-cars",t);
  if (!scene) return;
  const rims = []; scene.traverse(node=>{if(node.isMesh && node.material.name===(model==="supra-1998"?"wheel.1":"rim")) rims.push(node);});
  assert.equal(rims.length,4);
  const originals = rims.map(n=>n.material);
  const release=fit(scene);
  for (const rim of rims) {
    assert.equal(rim.material.color.getHex(),expectedColor);
    assert.equal(rim.material.metalness,.78);
    assert.equal(rim.material.roughness,.32);
    const shader=checkShader(rim.material);
    assert.match(shader.fragmentShader,model==="supra-1998"?/float lip = smoothstep/:/float cut = max/);
    if(model==="supra-1998") assert.ok(rim.material.map && rim.material.normalMap);
  }
  release(); rims.forEach((n,i)=>assert.equal(n.material,originals[i]));
  const preview=prepareVehicleVisual(scene,model);
  let checked=0;
  preview.root.traverse(node=>{
    if(node.isMesh && node.material.name===(model==="supra-1998"?"wheel.1":"rim")) {
      assert.equal(node.material.color.getHex(),expectedColor);
      assert.equal(node.material.roughness,.32);
      checkShader(node.material); checked++;
    }
  });
  assert.equal(checked,4); preview.dispose();
  if(model==="supra-1998"){
    const restore=prepareTrialSurfaces("stage-supra-1998",scene);
    for(const rim of rims){assert.equal(rim.material.roughness,.32);checkShader(rim.material);}
    restore(); rims.forEach((n,i)=>assert.equal(n.material,originals[i]));
  }
});

test("generic bare alloy opt-in keeps neutral dark finish and does not touch mapped or non-rim slots", () => {
  const dark = new MeshStandardMaterial({name:"rim",color:0x25282b});
  const chrome = new MeshStandardMaterial({name:"rim_chrome",color:0x25282b,roughness:.08});
  const mapped = new MeshStandardMaterial({name:"rim",color:0x25282b,map:new Texture()});
  finishBareRim(dark); finishBareRim(chrome); finishBareRim(mapped);
  assert.equal(dark.color.getHex(),0x25282b); assert.equal(dark.roughness,.30);
  assert.equal(dark.metalness,.58); checkShader(dark);
  assert.equal(chrome.roughness,.08); assert.ok(!alloy(chrome));
  assert.ok(!alloy(mapped)); mapped.map.dispose();
  [dark,chrome,mapped].forEach(m=>m.dispose());
});
