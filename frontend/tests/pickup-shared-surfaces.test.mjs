import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Texture,
} from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import distance from "../scripts/staging-pickup-distance.json" with {type:"json"};
import { workshopMetadata } from "../src/vehicles/stagingTestVehicles.ts";
import { fitCargoLiner } from "../src/vehicles/tools/cargoLiner.ts";
import { sharedLinerGrain } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { fitFleetSurfaces } from "../src/vehicles/tools/fleetSurfaceFits.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const fit = {vertices:7,indices:9,fingerprint:10156811,faces:[[0,2]],floor:.91,pitch:.08};
function mixedTrim() {
  return new BufferGeometry().setAttribute("position",new Float32BufferAttribute([
    -.7,.91,-1, .7,.91,-1, .7,.91,-2, -.7,.91,-2, .8,1,.4, .9,1,.5, .9,1,.6,
  ],3)).setIndex([0,1,2,0,2,3,4,5,6]);
}
function compile(material) {
  const shader = {uniforms:{},vertexShader:"#include <begin_vertex>",
    fragmentShader:"#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>"};
  material.onBeforeCompile(shader,{});
  assert.match(shader.vertexShader,/texelFetch\(bedRegion/);
  assert.match(shader.fragmentShader,/bedSlope/);
  return shader.uniforms;
}

test("liner isolates shared trim without splitting a draw or replacing its authored maps", () => {
  const source = new MeshStandardMaterial({map:new Texture()});
  source.onBeforeCompile = shader => { shader.uniforms.original = {value:42}; };
  const geometry = mixedTrim(), index = geometry.index, position = geometry.attributes.position;
  const a = fitCargoLiner(source,geometry,fit), b = fitCargoLiner(source,geometry,fit);
  const first = compile(a.material), second = compile(b.material);
  assert.equal(first.original.value,42);
  assert.notEqual(a.material,b.material);
  assert.equal(a.material.map,source.map);
  assert.equal(first.bedTile.value,sharedLinerGrain());
  assert.equal(first.bedTile.value.generateMipmaps,true);
  assert.equal(first.bedTile.value,second.bedTile.value);
  const mask = first.bedRegion.value;
  assert.equal(mask,second.bedRegion.value);
  assert.deepEqual([...mask.image.data.slice(0,7)],[255,255,255,255,0,0,0]);
  assert.equal(geometry.index,index);
  assert.equal(geometry.attributes.position,position);
  assert.deepEqual(Object.keys(geometry.attributes),["position"]);
  assert.equal(geometry.groups.length,0);
  let disposed = 0;
  mask.addEventListener("dispose",()=>disposed++);
  a.release();
  assert.equal(disposed,0);
  b.release();
  assert.equal(disposed,1);
});

test("a repainted pickup keeps its liner off the other panels sharing the factory paint", () => {
  const root = new Group(), paint = new MeshStandardMaterial();
  paint.name = "TRX_Paint";
  const body = new Mesh(mixedTrim(),paint), gate = new Mesh(new BufferGeometry(),paint);
  root.add(body,gate);
  const liner = fitCargoLiner(paint,body.geometry,fit);
  body.material = liner.material;
  const before = compile(body.material);
  const reset = applyTrialPaint(root,"review-cars3-2021-ram-1500-trx",{color:"#ba5323",finish:"Metallic"});
  for (const panel of [body,gate]) assert.equal(panel.material.color.getHexString(),"ba5323");
  const after = compile(body.material);
  assert.equal(after.bedRegion.value,before.bedRegion.value);
  assert.equal(after.bedTile.value,before.bedTile.value);
  assert.equal(gate.material.onBeforeCompile,paint.onBeforeCompile);
  assert.notEqual(body.material.onBeforeCompile,gate.material.onBeforeCompile);
  reset();
  assert.equal(body.material,liner.material);
  assert.equal(gate.material,paint);
  liner.release();
});

test("moved, reordered, partial and welded replacement geometry fails closed", () => {
  const source = new MeshStandardMaterial();
  for (const change of [
    g=>g.attributes.position.setX(1,.61),
    g=>g.setIndex([0,2,3,0,1,2,4,5,6]),
    g=>g.setDrawRange(0,6),
    g=>g.index.setX(6,2),
  ]) {
    const g = mixedTrim();
    change(g);
    assert.equal(fitCargoLiner(source,g,fit),undefined);
  }
});

test("Cyberpunk panels write depth through repaint and restore, with cutouts only on 1002", () => {
  const id = "review-kawasaki-ninja-cyberpunk";
  const root = new Group();
  const sources = ["1002","1003","Unrelated"].map(name=>new MeshPhysicalMaterial({
    name,map:new Texture(),normalMap:new Texture(),emissiveMap:new Texture(),alphaMap:new Texture(),
    transparent:true,opacity:.25,transmission:.3,depthWrite:false,
  }));
  for (const source of sources) root.add(new Mesh(new BufferGeometry(),source));
  const parked = root.clone();
  const check = () => {
    for (const [i,mesh] of root.children.entries()) {
      const m = mesh.material;
      if (i===2) { assert.equal(m,sources[i]); continue; }
      assert.notEqual(m,sources[i]);
      assert.equal(m.map,sources[i].map);
      assert.equal(m.normalMap,sources[i].normalMap);
      assert.equal(m.emissiveMap,sources[i].emissiveMap);
      assert.equal(m.alphaMap,null);
      assert.equal(m.alphaTest,i===0 ? .5 : 0);
      assert.equal(m.opacity,1);
      assert.equal(m.transparent,false);
      assert.equal(m.transmission,0);
      assert.ok(m.depthTest && m.depthWrite);
    }
  };
  const release = prepareTrialSurfaces(id,root);
  check();
  const unpaint = applyTrialPaint(root,id,{color:"#c42618",finish:"Metallic"});
  assert.equal(root.children[0].material.color.getHexString(),"c42618");
  check();
  unpaint();
  check();
  release();
  fitFleetSurfaces("review-kawasaki-ninja-zx-6r",[parked]);
  for (const [i,source] of sources.entries()) {
    assert.equal(root.children[i].material,source);
    assert.equal(parked.children[i].material,source);
    assert.equal(source.opacity,.25);
    assert.equal(source.transparent,true);
  }
});

// Both F-150 release pins and the distance mesh are also guarded by pickup-fleet-check.
test("a new bed export requires a new fit audit", () => {
  const trx = "review-cars3-2021-ram-1500-trx";
  assert.equal(workshopMetadata.get(trx).sha256,
    "4e192a510fdb50c0160d315cb7e488955ceafa7e0c1b2beac09b99843ce0be8f");
  assert.equal(distance.find(row=>row.id===trx).sha256,
    "eaba2acafc4a4fa481ca8e41c80bfadbfee28205a2b0645c4786f8249a81d459");
  assert.equal(workshopMetadata.get("review-f450-platinum").sha256,
    "d8a778984d4fd3bf886bc2df47c1d0b5f00ff75fe8b8d312d859a18a3686bc9c");
  assert.equal(workshopMetadata.get("review-colorado-z71").sha256,
    "4817c4d030f1a6e68ae22ba4f78cea346c6ba4e73bedac824d18db504d6c70e8");
  assert.equal(workshopMetadata.get("review-lightbody-85").sha256,
    "69f07e13d3da4405e322ad55f9950db6137557cce96d3e6be13bb8537852d841");
});

for (const [id,name,count,key] of [
  ["review-cars3-2021-ram-1500-trx","TRX_Body",1519,"AVENSKY_TRX_GLB"],
  ["review-cars3-2021-ram-1500-trx","TRX_Body",778,"AVENSKY_TRX_DISTANCE_GLB"],
  ["review-f450-platinum","F450_Trim",520,"AVENSKY_F450_GLB"],
  ["review-colorado-z71","Colorado_Trim",424,"AVENSKY_COLORADO_GLB"],
  ["review-lightbody-85","LB85_Cab_Trim",844,"AVENSKY_LIGHTBODY_GLB"],
  ["review-cars3-ford-f-150-raptor","F150_Graphite",2193,"AVENSKY_STREET_F150_GLB"],
  ["review-f150-raptor-crew","F150_Graphite",2193,"AVENSKY_RAPTOR_CREW_GLB"],
  ["review-f150-raptor-crew","F150_Graphite",1079,"AVENSKY_RAPTOR_CREW_DISTANCE_GLB"],
]) {
  test("installed cargo region · "+key,{skip:!process.env[key]},async () => {
    const {scene} = await loadVehicleGeometry(await readFile(process.env[key]));
    const mesh = scene.getObjectByName(name), source = mesh.material;
    const release = prepareTrialSurfaces(id,scene);
    const mask = compile(mesh.material).bedRegion.value;
    assert.equal(mask.image.data.filter(Boolean).length,count);
    release();
    assert.equal(mesh.material,source);
  });
}
