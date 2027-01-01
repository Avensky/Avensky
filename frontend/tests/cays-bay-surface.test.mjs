import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { caysBaySurface, trimCaysBayLayers, onCaysBay } from "../src/world/caysBaySurface.ts";
import { bindPalmInstallation, caysBayInstallations } from "../src/world/regionalSurface.ts";
import repair from "../../avenlab-server/src/world/caysBayRepair.json" with {type:"json"};

const rows=repair.rows, r=rows[Math.floor(rows.length/2)];
const point=(r,i)=>[r[i],r[i+1],r[0]];
function triGeometry(points, indexed=true) {
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(points.flat(),3));
  if(indexed)geo.setIndex(points.map((_,i)=>i));
  geo.computeVertexNormals();geo.computeBoundingSphere();
  return geo;
}
function covers(geometry,x,z) {
  const idx=geometry.getIndex(),p=geometry.getAttribute("position");
  const n=idx?.count??p.count;
  for(let i=0;i<n;i+=3) {
    const a=[0,1,2].map(k=>idx?idx.getX(i+k):i+k);
    const signs=a.map((v,j)=>{const w=a[(j+1)%3];return (p.getX(w)-p.getX(v))*(z-p.getZ(v))-(p.getZ(w)-p.getZ(v))*(x-p.getX(v));});
    if(signs.every(v=>v>=-1e-6)||signs.every(v=>v<=1e-6))return true;
  }
  return false;
}
test("cross-section vertices and native diagonals survive in concrete, asphalt and paint",()=>{
  const layers=caysBaySurface();
  const concrete=layers.find(l=>l.layer===7).geometry;
  const asphalt=layers.find(l=>l.layer===2).geometry;
  const col=concrete.getAttribute("position");
  const first=[point(rows[0],1),point(rows[0],3),point(rows[1],1),point(rows[0],3),point(rows[1],3),point(rows[1],1)];
  for(let i=0;i<6;i++)assert.deepEqual([col.getX(i),col.getY(i),col.getZ(i)],first[i].map(Math.fround));
  for(const row of rows.slice(1,-1)){
    assert.ok(onCaysBay(row[3],row[0])&&covers(concrete,row[3],row[0]));
    assert.ok(onCaysBay((row[5]+row[7])/2,row[0])&&covers(asphalt,(row[5]+row[7])/2,row[0]));
    assert.equal(onCaysBay(row[7]+.1,row[0]),false);
  }
  assert.ok(layers.find(l=>l.layer===3).geometry.getAttribute("position").count>0);
});
test("repair removes only overlapping same-level ground, pavement or paint across an oblique boundary",()=>{
  for(const layer of [1,2,3,4]){
    for(const y of [r[4],r[4]-4,r[4]+4]){
      const [x,z]=[r[3],r[0]];
      const points=[[x-55,y,z-90],[x+55,y,z-90],[x,y,z+120]];
      const geo=triGeometry(points,layer!==3);
      trimCaysBayLayers([{layer,geometry:geo}]);
      assert.equal(covers(geo,x+.27,z+.29),y!==r[4]);
      assert.ok(covers(geo,r[1]-6,z) && covers(geo,r[7]+6,z));
      assert.ok(covers(geo,x,z+50));
      geo.dispose();
    }
  }
});
test("repair follows the signed normal installation across receipt refreshes",()=>{
  const m={version:1,map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",manifest_sha256:repair.source.normalManifestSha256,collision_sha256:repair.source.collisionSha256};
  const native={source:"regional_mixed",halted:false,exit_5a:true,manifest_sha256:m.manifest_sha256,collision_sha256:m.collision_sha256,cays_bay_repair:1};
  const bound=bindPalmInstallation(m,{native});
  assert.ok(caysBayInstallations.has(bound));
  assert.equal(bindPalmInstallation(bound,{native}),bound);
  for(const change of [{halted:true},{cays_bay_repair:0},{collision_sha256:"0".repeat(64)}]){
    assert.ok(!caysBayInstallations.has(bindPalmInstallation(bound,{native:{...native,...change}})));
  }
});
