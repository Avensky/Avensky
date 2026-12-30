import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { createPalmVegetation } from "../src/world/palmVegetation.ts";
import catalogs from "../scripts/staging-private-asset-catalogs.json" with {type:"json"};
import catalog from "../scripts/staging-palm-gardens.json" with {type:"json"};

const paths = Object.fromEntries(catalog.map(row=>[row.url,true]));
globalThis.__STAGING_ASSET_RELEASE__ = {id:"garden-test", paths};
const { loadPlantModels } = await import("../src/world/palmPlantModels.ts");
delete globalThis.__STAGING_ASSET_RELEASE__;

test("Only the verified private garden URLs are requested, and changed bytes cannot become roadside meshes", async t=>{
  assert.equal(catalogs.filter(p=>p==="frontend/scripts/staging-palm-gardens.json").length,1);
  assert.equal(new Set(catalog.map(r=>r.sha256)).size,catalog.length);
  for (const {id,url,sha256,size} of catalog) {
    assert.equal(url,"/models/staging-detail/palm-gardens/"+id+".glb");
    assert.match(sha256,/^[a-f0-9]{64}$/);
    assert.ok(size>10000 && size<2000000);
  }
  const life = new AbortController(), seen = [], added = [];
  t.after(()=>life.abort());
  let finish;
  const all = new Promise(resolve=>{finish=resolve;});
  t.mock.method(TextureLoader.prototype,"loadAsync",async()=>new Texture());
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    seen.push(url);
    assert.equal(opts.signal,life.signal);
    if (seen.length===catalog.length) finish();
    return new Response(new Uint8Array([0,1]));
  });
  const decode=t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>{throw Error("Invalid model");});
  loadPlantModels(life.signal,id=>added.push(id));
  await all;
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen.sort(),catalog.map(r=>"/__staging-assets/garden-test"+r.url).sort());
  assert.equal(decode.mock.callCount(),0);
  assert.deepEqual(added,["agave"]);
  assert.ok(!added.some(id=>catalog.some(row=>row.id===id)));
});

test("A checked model keeps its pivot and leaf motion, while a missing mask cannot display the wrong plant", async t=>{
  const bytes = new Uint8Array([3,8,7]);
  const old=catalog.map(row=>({...row}));
  for (const row of catalog) {
    row.sha256=createHash("sha256").update(bytes).digest("hex");
    row.size=bytes.length;
  }
  t.after(()=>catalog.splice(0,catalog.length,...old));
  t.mock.method(TextureLoader.prototype,"loadAsync",async()=>new Texture());
  t.mock.method(globalThis,"fetch",async()=>new Response(bytes));
  let mask=true;
  t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>{
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(1,3,1).translate(.2,1.5,0),
      new MeshStandardMaterial({map:mask?new Texture():null,alphaTest:.4})));
    return {scene};
  });
  const life=new AbortController();
  t.after(()=>life.abort());
  const ids=new Map();
  const done=Promise.withResolvers();
  loadPlantModels(life.signal,(id,model)=>{
    ids.set(id,model);
    if(catalog.every(row=>ids.has(row.id))) done.resolve();
  });
  await done.promise;
  const g=ids.get("helios").parts[0].geometry;
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.min.x+.3)<1e-5);
  assert.ok(g.getAttribute("leafFlex").array.some(x=>x>0));
  const root = new Group(), b = gardenBrush(77);
  b.palm([2,0,0],11);
  b.palm([5,0,2],5);
  for(let i=0;i<14;++i)b.bush([i,0,2],1,true);
  const layers=b.finish();
  const planting=createPalmVegetation(root,life.signal,(_,install)=>{
    for(const [id,model] of ids) install(id,model);
  });
  planting.replace("palm-crossing",layers);
  planting.tick(0,0,0);
  const count = id=>root.getObjectByName("palm-avenue-"+id).count;
  assert.equal(count("helios"),1);
  assert.equal(count("datePalm"),1);
  for(const id of ["palm","palmFar","flower"]) assert.equal(root.getObjectByName("palm-avenue-"+id),undefined);
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:""};
  ids.get("helios").parts[0].material.onBeforeCompile(shader);
  ids.get("helios").updateTime(7);
  assert.equal(shader.uniforms.canopyTime.value,7);
  assert.match(shader.vertexShader,/leafFlex/);
  assert.ok(count("rose")>0 && count("oleander")>0);
  assert.equal(count("rose")+count("oleander"),14);
  planting.tick(80,0,80);
  assert.equal(count("helios"),1);
  assert.equal(count("datePalm"),1);
  assert.equal(count("rose")+count("oleander"),14);
  life.abort();
  layers.forEach(l=>l.geometry.dispose());

  mask=false;
  const missing=new AbortController(), fallback=[];
  const before=GLTFLoader.prototype.parseAsync.mock.callCount();
  loadPlantModels(missing.signal,id=>fallback.push(id));
  for(let i=0;i<60 && GLTFLoader.prototype.parseAsync.mock.callCount()<before+catalog.length;i++)
    await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(GLTFLoader.prototype.parseAsync.mock.callCount(),before+catalog.length);
  assert.deepEqual(fallback,["agave"]);
  missing.abort();
});
