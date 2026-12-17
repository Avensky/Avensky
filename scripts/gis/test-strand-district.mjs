import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {landscapeParts,contactHeight,depthTint,geometryData,installSector,buildVisual,addRoadDetails} from '../../frontend/src/worldBuilder/generation/strandDistrict.mjs';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const R=require('@dimforge/rapier3d-compat'),T=require('three');
await R.init();
const d=JSON.parse(readFileSync(process.argv[2])),w=new R.World({x:0,y:-9.81,z:0});
const lamps=d.lamps.map(([x,z])=>[x,contactHeight(d,x,z),z]);
assert(lamps.every(p=>p[1]>0));
const {solids}=landscapeParts(d);
assert.equal(d.version,2);
for(const k of ['park','villa','towns'])assert(d.sites.some(site=>site[0]===k));
for(const k of ['reed','rock','tree','palm','bush'])assert(d.nature.some(item=>item[0]===k));
assert(d.metrics.shoreMarginM>.7&&d.metrics.bikeMarginM>.7);
assert(solids.every(row=>row.every(Number.isFinite)));
let dispose=d.tiles.map(t=>installSector(R,w,t,lamps,solids));w.step();
assert.equal(w.colliders.len(),d.tiles.length+lamps.length+solids.length);
console.log({solidProxies:solids.length});
const visual=buildVisual(T,d);addRoadDetails(T,d,visual);
let probes=0,miss=0,error=0,edgeError=0,seams=0;
const border=new Map();
for(const t of d.tiles){
 const {positions:p,indices:f}=geometryData(t);
 let area=0;
 for(let i=0;i<f.length;i+=3){
  const [a,b,c]=[f[i]*3,f[i+1]*3,f[i+2]*3];
  const twice=(p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]);
  assert(twice>0);area+=twice/2;
  const avg=(p[a+1]+p[b+1]+p[c+1])/3;
  assert(d.tiles.length&& (t.classes[i/3]===1?avg<0:avg>0));
 }
 assert(Math.abs(area-15625)<.002);
 for(const [x,y,z] of t.positions)if(x===0||z===0||x===125||z===125){
  const key=(x+t.origin[0]).toFixed(5)+','+(z+t.origin[1]).toFixed(5);
  if(border.has(key)){seams++;edgeError=Math.max(edgeError,Math.abs(border.get(key)-y))}
  border.set(key,y);
 }
}
function probe(x,z,y){
 const ray=new R.Ray({x,y:12,z},{x:0,y:-1,z:0});
 const hit=w.castRay(ray,35,true);probes++;
 if(!hit){miss++;return}
 const observed=12-(hit.toi??hit.timeOfImpact);
 error=Math.max(error,Math.abs(observed-y));
}
for(let j=1;j<d.road.length;j++){
 const [x,y,z]=d.road[j-1],[u,v,q]=d.road[j],l=Math.hypot(u-x,q-z);
 const n=Math.ceil(l/.5);
 for(let i=0;i<n;i++)for(const side of [-9.3,-8.3,-5.425,-2.075,0,2.075,5.425,8.3,9.3,11.3,12.6,13.9]){
  const t=(i+.5)/n;
  probe(x+t*(u-x)+side*(q-z)/l,z+t*(q-z)-side*(u-x)/l,y+t*(v-y));
 }
}
console.log({probes,miss,error,seams,edgeError,lamps:lamps.length,meshes:visual.children.length});
assert.equal(miss,0);assert(error<.035);assert(edgeError<.0001);
for(let i=0;i<40;i++)assert(depthTint(-i/10).every((v,j)=>v>depthTint(-(i+1)/10)[j]));
const districtRoadError=error;
error=0;
// Isolate terrain contacts for the grid survey under scenery.
dispose.forEach(f=>f());w.step();assert.equal(w.colliders.len(),0);
dispose=d.tiles.map(t=>installSector(R,w,t,[]));w.step();
let wet=0,land=0;
for(const tile of d.tiles){
 for(let i=0;i<tile.faces.length;i+=9){
  const [a,b,c]=tile.faces[i].map(k=>tile.positions[k]);
  const area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
  if(area<1)continue;
  const [x,y,z]=a.map((v,k)=>(v+b[k]+c[k])/3);
  probe(x+tile.origin[0],z+tile.origin[1],y);
  if(tile.classes[i]===1)wet++;else land++;
 }
}
const crossing=JSON.parse(readFileSync(process.argv[3]));
const piers=crossing.authored_layout.objects.filter(o=>/^bay-pier-/.test(o.id));
assert.equal(piers.length,9);
for(const o of piers){
 const [x,y,z]=o.position;
 assert(contactHeight(d,x,z)>=y);
}
let minBridgeGap=Infinity;
for(const [a,b] of crossing.paths.deck){
 for(const t of [0,.25,.5,.75,1]){
  const [x,y,z]=a.map((v,i)=>v+(b[i]-v)*t);
  minBridgeGap=Math.min(minBridgeGap,y-contactHeight(d,x,z));
 }
}
console.log({districtRoadError,wet,land,miss,error,minBridgeGap});
assert(minBridgeGap>0);assert.equal(miss,0);assert(error<.01);
dispose.forEach(f=>f());w.step();assert.equal(w.colliders.len(),0);w.free();
