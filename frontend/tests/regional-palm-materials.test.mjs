import test from "node:test";
import assert from "node:assert/strict";
import {
  MeshStandardMaterial, ShaderLib, RepeatWrapping, LinearMipmapLinearFilter, NoColorSpace,
} from "three";
import { detailPalmMaterials } from "../src/world/palmMaterials.ts";

function shaders() {
  const mats=Array.from({length:24},()=>new MeshStandardMaterial());
  const hooks=mats.map(m=>m.onBeforeCompile);
  const release=detailPalmMaterials(mats);
  function compile(mat) {
    const {vertexShader, fragmentShader}=ShaderLib.standard;
    const shader={vertexShader, fragmentShader, uniforms:{}};
    mat.onBeforeCompile(shader,{});
    return shader;
  }
  const road=compile(mats[1]), cement=compile(mats[6]);
  return { mats, hooks, road, cement, soil: [compile(mats[4]), compile(mats[9])], release, tile:road.uniforms.palmGrain.value };
}

test("Palm textures follow transformed road, concrete and soil surfaces, preserving paint and other layers",()=>{
  const {mats,hooks,road,cement,release,tile}=shaders();
  mats.forEach((mat,i)=>{
    if (![1,4,6,9].includes(i)) assert.equal(mat.onBeforeCompile,hooks[i]);
  });
  assert.notEqual(mats[1].customProgramCacheKey(),mats[6].customProgramCacheKey());
  for (const shader of [road,cement]) {
    assert.equal(shader.uniforms.palmGrain.value,tile);
    for (const transform of ["batchingMatrix","instanceMatrix","modelMatrix"])
      assert.ok(shader.vertexShader.includes(transform+"*palmVertex"));
    for (const term of ["edgePalm","length(vViewPosition)","palmWeight*palmRoughness","dFdx(palmHeight)"])
      assert.ok(shader.fragmentShader.includes(term));
  }
  assert.ok(road.fragmentShader.includes("float chip="));
  assert.ok(!road.fragmentShader.includes("float pore="));
  for (const plane of ["xy","xz","zy"])
    assert.ok(cement.fragmentShader.includes("texture2D(palmGrain,p."+plane+").g"));
  let disposals=0;
  tile.addEventListener("dispose",()=>++disposals);
  release();
  assert.equal(disposals,1);
});

test("Independent views generate the same bounded, mipmapped aggregate and cement pores",()=>{
  const a=shaders(), b=shaders();
  const {tile}=a, {data,width,height}=tile.image;
  assert.notEqual(tile,b.tile);
  assert.deepEqual(data,b.tile.image.data);
  assert.equal(data.byteLength,256*256*4);
  assert.equal(width,256);
  assert.equal(height,256);
  assert.equal(tile.wrapS,RepeatWrapping);
  assert.equal(tile.wrapT,RepeatWrapping);
  assert.equal(tile.colorSpace,NoColorSpace);
  assert.equal(tile.generateMipmaps,true);
  assert.equal(tile.minFilter,LinearMipmapLinearFilter);
  let pores=0,dark=0,light=0;
  for(let i=0;i<data.length;i+=4) {
    if(data[i+1]<85) ++pores;
    if(data[i]<85) ++dark;
    if(data[i]>170) ++light;
  }
  assert.ok(pores>500 && pores<6000);
  assert.ok(dark>pores && light>pores);
  a.release();
  b.release();
});

test("The two planted banks share a local gravel treatment without texturing the paint",()=>{
  const {soil,mats,tile,release}=shaders();
  assert.equal(mats[4].customProgramCacheKey(),mats[9].customProgramCacheKey());
  assert.notEqual(mats[4].customProgramCacheKey(),mats[6].customProgramCacheKey());
  assert.equal(soil[0].fragmentShader,soil[1].fragmentShader);
  for (const shader of soil) {
    assert.equal(shader.uniforms.palmGrain.value,tile);
    assert.match(shader.fragmentShader,/vec2 gravel=texture2D/);
    assert.match(shader.fragmentShader,/palmWeight\*=[^;]*bank/);
    assert.ok(shader.fragmentShader.includes("length(vViewPosition)"));
  }
  release();
});

test("Approaching Palm keeps lane lines, green crossings and bicycle stencils visible",t=>{
  const mats=Array.from({length:24},()=>new MeshStandardMaterial());
  // The two views initially pull the asphalt and lane lines forward by slope.
  for (const [layer,bias] of [[2,-1],[3,-2],[4,-2]]) {
    Object.assign(mats[layer-1],{polygonOffset:true,polygonOffsetFactor:bias,polygonOffsetUnits:bias});
  }
  const release=detailPalmMaterials(mats);
  t.after(()=>{release(); mats.forEach(m=>m.dispose());});
  for (const layer of [1,2,3,4,5,17,18]) {
    const m=mats[layer-1];
    assert.ok(m.depthTest && m.depthWrite && !m.transparent);
    assert.ok(!m.polygonOffset || m.polygonOffsetFactor===0);
  }

  // Along one camera ray, a raised marking intersects closer than the road.
  // Quantize to 24-bit device depth at both camera near planes.
  for(const near of [.1,.18]) for(const distance of [19,44,110]) {
    function depth(layer,lift=0) {
      const m=mats[layer-1], z=distance*(1-lift/2.4);
      const d=3800/(3800-near)*(1-near/z);
      return Math.round(d*0xffffff)+(m.polygonOffset ? m.polygonOffsetUnits : 0);
    }
    const asphalt=depth(2);
    assert.ok(asphalt<depth(1) && asphalt<depth(5));
    assert.ok(depth(3)<asphalt && depth(4)<asphalt);
    assert.ok(depth(18,.032)<asphalt); // signal crossing
    assert.ok(depth(17,.062)<depth(18,.054) && depth(18,.054)<asphalt);
    assert.ok(depth(7,1)<depth(3,.032)); // a raised concrete barrier still occludes paint
  }
});
