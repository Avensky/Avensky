import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/palmWalks.json" with {type:"json"};
import { buildPalmRainbow, rainbowPoint as at } from "../src/worldBuilder/roads/palmRainbow.ts";
import { onPalmRainbow, palmRainbow } from "../src/world/palmRainbow.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { bindPalmInstallation, palmRainbowInstallations } from "../src/world/regionalSurface.ts";

test("The two sidewalks have welded seams, drop at 7th and leave the Strand clear beyond the pull-in",()=>{
  assert.deepEqual(buildPalmRainbow(),plan);
  const {edge,beach}=plan;
  const seam=edge[0],old=walks.rows.find(r=>r[0][0]===seam[0])[0];
  assert.deepEqual(at(seam,0,seam[6]),[old[0],old[1],old[3]]);
  assert.deepEqual(at(seam,seam[7],seam[6]),[old[0],old[1],old[2]]);
  const [x,y,,z,w]=beach.at(-1);
  assert.deepEqual([x,y+.13,z,w],walks.rows.find(r=>r[0][0]===x)[0]);
  for(const r of edge) {
    const [u,,,,,bay,rise,width,bike]=r;
    if(u>=4177.635 && u<=4189.635) assert.equal(rise,0);
    if(u>3982) assert.equal(bike,-1.76);
    if(u<3908) assert.equal(width,0);
    if(u<=3938 && u>=3918) {
      assert.equal(bay,3.35);
      assert.ok(bike-1>=2 && bike+1<width,"boarding and bike clearance");
      const [a,,b]=at(r,bay/2);
      assert.ok(onPalmRainbow(a,b));
    }
  }
});

test("The dirt connector shares both stop vertices and an open T on the two-way bikeway",()=>{
  const {edge,path,lanes}=plan;
  const i=edge.findIndex(r=>r[0]===3916);
  assert.deepEqual(path[0],[edge[i],edge[i-1]].map(r=>at(r,r[5]+r[7],r[6])));
  const j=lanes.findIndex(r=>r[0][0]===4070);
  assert.deepEqual(path.at(-1),[lanes[j+1][0],lanes[j][0]]);
  for(const route of [path,lanes]) for(let k=1;k<route.length;k++) {
    const [a,b]=route[k],[p,q]=route[k-1];
    assert.ok(Math.hypot(a[0]-b[0],a[2]-b[2])>=3.19);
    for(const [v,w] of [[p,a],[q,b]]) assert.ok(Math.abs(v[1]-w[1])<.03*Math.hypot(v[0]-w[0],v[2]-w[2]));
    assert.ok(onPalmRainbow((a[0]+q[0])/2,(a[2]+q[2])/2));
  }
  assert.equal(onPalmRainbow(3980,14100),false);
});

test("The exact native triangles face up at float32 precision and the beach has working lamp sites",t=>{
  const layers=palmRainbow();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  assert.ok(palmLampSites(layers).length>=60);
  const key=face=>face.map(p=>p.map(Math.fround).join(",")).sort().join("/");
  const rendered=new Set();
  for(const {geometry} of layers) {
    const p=geometry.getAttribute("position");
    assert.ok(p.array.every(Number.isFinite));
    for(let i=0;i<p.count;i+=3)
      rendered.add(key([i,i+1,i+2].map(j=>[p.getX(j),p.getY(j),p.getZ(j)])));
  }
  for(const mesh of [plan.street,plan.deck,plan.soil]) for(const face of mesh) {
    const [a,b,c]=face.map(r=>r.map(Math.fround));
    assert.ok((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]),JSON.stringify(face));
    assert.ok(rendered.has(key(face)));
  }
});

test("A signed active street installation must explicitly admit the new profiles",()=>{
  const manifest={
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  };
  const native={...manifest,source:"regional_mixed",halted:false,exit_5a:true,palm_crossing:1,
    palm_avenue:2,palm_north:1,palm_west:1,palm_streets:1,palm_rainbow:1};
  const live=bindPalmInstallation(manifest,{native});
  assert.ok(palmRainbowInstallations.has(live));
  for(const override of [{palm_rainbow:0},{halted:true},{palm_west:0},{collision_sha256:""}])
    assert.ok(!palmRainbowInstallations.has(bindPalmInstallation(live,{native:{...native,...override}})));
});
