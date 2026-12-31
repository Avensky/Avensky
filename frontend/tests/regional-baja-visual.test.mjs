import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import plan from "../../avenlab-server/src/world/bajaTrail.json" with {type:"json"};
import { bajaTrail, bajaMouths, onBajaTrail } from "../src/world/bajaTrail.ts";
import { bajaLayers, bayColors, isBajaGround } from "../src/world/bayColors.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { buildBackdrop, reliefSampler } from "../src/world/regionalBackdrop.ts";
import { drawRoadView } from "../src/world/RegionalRoadView.ts";

const dispose=parts=>parts.forEach(l=>l.geometry.dispose());

test("Baja draws every native face with its exact diagonal, clear of the coastal backdrop",t=>{
  const layers=bajaTrail();
  t.after(()=>dispose(layers));
  const key=(layer,points)=>[layer,...points.map(p=>p.map(Math.fround).join(",")).sort()].join("/");
  const faces=new Set();
  let count=0,flags=0,sign=false;
  for(const {layer,geometry} of layers) {
    assert.ok(bayColors[layer-7]!==undefined);
    const {position:p,normal:n}=geometry.attributes;
    assert.ok(p.array.every(Number.isFinite));
    count+=p.count/3;
    for(let i=0;i<p.count;i+=3) {
      if(layer===bajaLayers.orange) {
        if(p.getZ(i)<14700 && p.getY(i)>11 && p.getX(i)>5937) sign=true;
        if(p.getZ(i)>14862) flags++;
      }
      if(!isBajaGround(layer)) continue;
      assert.ok(n.getY(i)>0);
      faces.add(key(layer,[i,i+1,i+2].map(j=>[p.getX(j),p.getY(j),p.getZ(j)])));
    }
  }
  assert.ok(sign && flags>100 && count<25000);
  for(const face of plan.fill) assert.ok(faces.delete(key(bajaLayers.bank,face)));
  for(let i=0;i<plan.rows.length-1;i++) {
    const a=plan.rows[i],b=plan.rows[i+1];
    const sand=plan.sand.some(([l,r])=>i>=l && i<r);
    for(let j=0;j<8;j++) {
      const layer=[3,4].includes(j)?(sand?bajaLayers.sand:bajaLayers.dirt):
        [2,5].includes(j)?bajaLayers.shoulder:bajaLayers.bank;
      for(const tri of [[a[j],b[j],b[j+1]],[a[j],b[j+1],a[j+1]]])
        assert.ok(faces.delete(key(layer,tri)),String([i,j]));
    }
  }
  assert.equal(faces.size,0);
  for(const [x,,z] of plan.rows.flat()) assert.ok(onBajaTrail(x,z));
  for(const [index] of plan.markers) {
    const [x,,z]=plan.guide[index];
    const terrain=buildBackdrop(Math.round(x/64)*64,Math.round(z/64)*64,[layers],false);
    const at=reliefSampler(terrain[0].geometry);
    for(const [u,y,v] of plan.rows[index]) assert.ok(at(u,v)<y-.1);
    dispose(terrain);
  }
});

test("The two Baja mouths remove only the south sidewalk in an admitted room",t=>{
  for(const enabled of [false,true]) {
    const roads=palmStreets(enabled);
    t.after(()=>dispose(roads));
    const curb=roads.find(l=>l.layer===7).geometry.attributes.position;
    for(const [left,right] of bajaMouths) {
      let faces=0;
      for(let i=0;i<curb.count;i+=3) {
        const x=(curb.getX(i)+curb.getX(i+1)+curb.getX(i+2))/3;
        if(x>left && x<right && curb.getZ(i)>14852 && curb.getZ(i)<14857) faces++;
      }
      assert.equal(faces,enabled?0:6);
      for(const {x,z,radius=0} of [...palmLampSites(roads),...plantPlacements(roads)]) {
        if(z>14852 && z<14866) assert.ok(x+radius<left || x-radius>right);
      }
    }
  }
});

test("Mobile road view shades the dirt and sand differently and shows both wheel tracks",t=>{
  const layers=bajaTrail();
  t.after(()=>dispose(layers));
  function sample(x,y,z,yaw) {
    let image;
    const pixels={
      createImageData:(w,h)=>({width:w,data:new Uint8ClampedArray(4*w*h)}),
      putImageData(value) { image=value; },
    };
    const ctx=new Proxy({
      canvas:{width:600,height:450,ownerDocument:{createElement:()=>({getContext:()=>pixels})}},
    },{get:(obj,k)=>obj[k]??(()=>{})});
    drawRoadView(ctx,[layers],{x,y,z,yaw});
    const red=offset=>image.data[4*(297*image.width+300+offset)];
    for(const d of [-1,1]) assert.ok(Math.min(...[3,4,5,6].map(k=>red(k*d)))<red(0)-12);
    return red(0);
  }
  assert.ok(sample(6059.1584,6.4,15224,Math.PI)>sample(5932,6.4,14950,0)+25);
});

test("The versioned native receipt switches the cached stream, including eviction and abort",async t=>{
  const vite=await createServer({configFile:false,appType:"custom",logLevel:"error",
    server:{middlewareMode:true,hmr:false,watch:null,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>vite.close());
  const {bindPalmInstallation,bajaTrailInstallations}=await vite.ssrLoadModule("/src/world/regionalSurface.ts");
  const {streamRoadSectors}=await vite.ssrLoadModule("/src/world/roadViewSurface.ts");
  const manifest={version:1,sector_m:160,sectors:{},map_id:"binational_practice",
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"};
  const native={...manifest,source:"regional_mixed",exit_5a:true,halted:false,
    palm_crossing:1,palm_avenue:2,palm_north:1,palm_streets:1,palm_west:1,baja_trail:1};
  const live=bindPalmInstallation(manifest,{native});
  assert.ok(bajaTrailInstallations.has(live));
  assert.equal(bindPalmInstallation(live,{native}),live);
  for(const change of [{baja_trail:undefined},{baja_trail:true},{palm_west:0},{halted:true},{collision_sha256:""}]) {
    const prior=bindPalmInstallation(live,{native:{...native,...change}});
    assert.notEqual(prior,live);
    assert.ok(!bajaTrailInstallations.has(prior));
  }
  const controller=new AbortController(),shown=new Map();
  t.after(()=>controller.abort());
  const stream=streamRoadSectors(live,controller.signal,(k,l)=>shown.set(k,l));
  assert.equal(stream.ready(5932,15000),false);
  stream.update(5932,15300);
  assert.ok(shown.get("baja-trail").length);
  for(const [x,,z] of plan.guide) assert.ok(stream.ready(x,z));
  assert.ok(stream.ready(6000,15000));
  assert.equal(stream.ready(6000,14857),false);
  assert.equal(stream.ready(5840,15000),false);
  stream.update(0,0);
  assert.deepEqual(shown.get("baja-trail"),[]);
  assert.equal(stream.ready(5932,15000),false);
  stream.update(5932,15300);
  controller.abort();
  assert.deepEqual(shown.get("baja-trail"),[]);
  assert.equal(stream.ready(5932,15000),false);
});
