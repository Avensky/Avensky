import test from "node:test";
import assert from "node:assert/strict";
import mesh from "../../avenlab-server/src/world/ibEighth.json" with {type:"json"};
import ground from "../../avenlab-server/src/world/ibGround.json" with {type:"json"};
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const verts=mesh.vertices.map(p=>p.map(Math.fround));
const road=mesh.faces.filter(([l])=>l===2 || l===7).map(([,i,j,k])=>[verts[i],verts[j],verts[k]]);
const cross=(a,b,c)=>(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
function hit(x,z){
  const p=[x,0,z];
  for(const [a,b,c] of road){
    const u=cross(b,c,p),v=cross(c,a,p),w=cross(a,b,p);
    if(Math.min(u,v,w)>=-1e-6)return (a[1]*u+b[1]*v+c[1]*w)/(u+v+w);
  }
  throw Error("Missing surface at "+[x,z]);
}
function soil(x,z){
  const p=ground.patches[2],u=(x-p.x)/5,v=(z-p.z)/5;
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  const [nw,ne]=p.rows[j].slice(i,i+2),[sw,se]=p.rows[j+1].slice(i,i+2);
  return (a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+ne*(1-b)+sw*(1-a))/ground.unitsPerMetre;
}
test("Elm and 8th rebuild exactly and preserve native face winding",()=>{
  execFileSync(process.execPath,["scripts/gis/ib-eighth.mjs","--check"],{cwd:fileURLToPath(new URL("../../",import.meta.url))});
  assert.ok(road.every(f=>cross(...f)>1e-7));
  assert.equal(mesh.guides.length,3);
  assert.ok(mesh.lamps.length>10);
});
test("8th and both Elm arms support both wheel tracks in each lane",()=>{
  for(const line of mesh.guides)for(const offset of [-2.65,-1.05,1.05,2.65]){
    let prev;
    for(let i=1;i<line.length;i++){
      const [x,,z]=line[i-1],dx=line[i][0]-x,dz=line[i][2]-z;
      const len=Math.hypot(dx,dz),n=Math.ceil(len/.5);
      for(let k=0;k<n;k++){
        const u=x+dx*k/n-dz*offset/len,v=z+dz*k/n+dx*offset/len;
        const y=hit(u,v);
        if(i<line.length-7)assert.ok(y>soil(u,v), "ground above pavement "+[u,v,y,soil(u,v)]);
        if(prev!==undefined)assert.ok(Math.abs(prev-y)<.05,"abrupt height change "+[u,v,prev,y]);
        prev=y;
      }
    }
  }
});
test("Elm has a raised center, a continuous ring and three clear merges",()=>{
  const x=4339.06,z=15002.9,y=hit(x,z);
  for(let i=0;i<360;i++)for(const r of [4.8,5.6,6.4]){
    const angle=i*Math.PI/180;
    const h=hit(x+Math.cos(angle)*r,z+Math.sin(angle)*r);
    assert.ok(y-h>.15 && y-h<.2);
  }
  for(const [dx,dz] of [[1,0],[-1,0],[0,1]])
    for(let d=5;d<10;d+=.2)for(const o of [-2.65,-1.05,1.05,2.65])
      assert.ok(Number.isFinite(hit(x+dx*d-dz*o,z+dz*d+dx*o)));
});
