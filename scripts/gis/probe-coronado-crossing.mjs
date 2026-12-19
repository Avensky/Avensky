import {createRequire} from 'node:module';
const RAPIER=createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
import {terrainIndices,validateTerrain} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
await RAPIER.init();
import {parseLayout,layoutShapeCount} from '../../frontend/src/worldBuilder/document/layoutDocument.ts';
const doc=JSON.parse(readFileSync(process.argv[2]));
parseLayout(doc.authored_layout);
const shapes=layoutShapeCount(doc.authored_layout.objects)+3;
assert(shapes<=30720);
const changes=new Set(doc.changed);
const road=new RAPIER.World({x:0,y:-9.81,z:0}),rest=new RAPIER.World({x:0,y:-9.81,z:0});
const tags=new Map();
const xyz=([x,y,z])=>({x,y,z});
let triangles=0;
for(const o of doc.authored_layout.objects){
 if(!o.solid)continue;
 const [x,y,z]=o.position,[w,h,d]=o.size, angle=o.yaw*Math.PI/180;
 const c=Math.cos(angle),s=Math.sin(angle);
 if(x+w+d< -155||x-w-d>265||z+w+d<150||z-w-d>440)continue;
 const target=changes.has(o.id)&&o.terrain?.traffic?road:rest;
 function add(shape){
  const collider=target.createCollider(shape);
  if(target===rest)tags.set(collider.handle,o.id);
 }
 if(o.terrain){
  const g=o.terrain;
  if(target===road)triangles+=validateTerrain(g);
  const vertices=g.points.flatMap(([a,b,f])=>[a*w,b*h,f*d]);
  add(RAPIER.ColliderDesc.trimesh(Float32Array.from(vertices),Uint32Array.from(terrainIndices(g))).setTranslation(x,y,z).setRotation({x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)}));
 }else for(const p of o.parts){
  if(!p.solid||p.shape!=='box'||p.rise)continue;
  const [a,b,f]=p.position;
  add(RAPIER.ColliderDesc.cuboid(...p.size.map((v,k)=>v*o.size[k]/2))
   .setTranslation(x+c*a*w+s*f*d,y+b*h,z-s*a*w+c*f*d)
   .setRotation({x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)}));
 }
}
road.step();rest.step();
const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
let samples=0,maxError=0,misses=0,worstGrade=0,minTrack=Infinity;
const conflicts={},gaps={};
function probe(p){
 const ray=new RAPIER.Ray(xyz([p[0],p[1]+2,p[2]]),{x:0,y:-1,z:0});
 const hit=road.castRay(ray,4,true);
 samples++;
 if(!hit){console.log('miss',p);misses++;return}
 maxError=Math.max(maxError,Math.abs((hit.timeOfImpact??hit.toi)-2));
 const y=p[1]+2-(hit.timeOfImpact??hit.toi);
 rest.intersectionsWithRay(new RAPIER.Ray(xyz([p[0],y+3,p[2]]),{x:0,y:-1,z:0}),30,true,h=>{
  const id=tags.get(h.collider.handle);
  if(id.startsWith('bay-pier-')||id==='bay-park-0'||id==='bay-village-0')return true;
  const clearance=(h.timeOfImpact??h.toi)-3;
  if(id.startsWith('mts-track'))minTrack=Math.min(minTrack,clearance);
  if(id.startsWith('south-bay-i5-'))gaps[id]=Math.min(gaps[id]??Infinity,clearance);
  if(clearance<.02)conflicts[id]=Math.min(conflicts[id]??Infinity,clearance);
  return true;
 });
}
for(const [name,rows] of Object.entries(doc.paths)){
 for(let j=1;j<rows.length;j++){
  const a=rows[j-1],b=rows[j];
  for(const f of [.045,.15,.25,.4,.5,.6,.75,.85,.955]){
   const u=mix(...a,f),v=mix(...b,f),L=Math.hypot(v[0]-u[0],v[2]-u[2]);
   worstGrade=Math.max(worstGrade,Math.abs(u[1]-v[1])/L);
   const n=Math.ceil(L/.45);
   for(let i=0;i<n;i++)probe(mix(u,v,(i+.5)/n));
  }
 }
}
for(const lane of doc.lanes)for(const p of lane.points.slice(1,-1))probe(p);
let wheels=0,maxWheelStep=0;
function wheelTrace(points){
 const last=[];
 for(let j=1;j<points.length;j++){
  const a=points[j-1],b=points[j],L=Math.hypot(b[0]-a[0],b[2]-a[2]);
  if(L<.001)continue;
  const steps=Math.ceil(L/.25);
  for(let i=0;i<steps;i++){
   const [x,y,z]=mix(a,b,(i+.5)/steps);
   for(const [index,offset] of [-.84,.84].entries()){
    const origin={x:x+offset*(b[2]-a[2])/L,y:y+1,z:z-offset*(b[0]-a[0])/L};
    const ray=new RAPIER.Ray(origin,{x:0,y:-1,z:0});
    const hit=road.castRay(ray,2,true);
    assert(hit,'unsupported wheel '+JSON.stringify(origin));
    const barrier=rest.castRay(ray,2,true,undefined,undefined,undefined,undefined,c=>{
      const id=tags.get(c.handle);
      return id.includes('parapet')||id.startsWith('bay-guard-');
    });
    assert(!barrier,'wheel through guard '+JSON.stringify(origin));
    const h=origin.y-(hit.timeOfImpact??hit.toi);
    if(last[index]!==undefined)maxWheelStep=Math.max(maxWheelStep,Math.abs(h-last[index]));
    last[index]=h;wheels++;
   }
  }
 }
}
const {west,deck,barrio,cap}=doc.paths;
const center=r=>mix(...r,.5);
for(const lane of doc.lanes)wheelTrace(lane.points);
wheelTrace(west.map(center));
wheelTrace(barrio.map(center));
// Two continuous wheel paths through the local junction. One route turns
// from Barrio onto the island-bound deck, one exits the mainland-bound deck.
for(const [f,k] of [[.21,.73],[.79,.27]]){
 const approach=barrio.map(r=>mix(...r,f));
 const exit=deck.slice(-5).reverse().map(r=>mix(...r,k));
 const corner=mix(...cap[0],k),other=mix(...cap[1],k);
 const pivot=mix(corner,other,1-f);
 const bend=Array.from({length:25},(_,i)=>{
  const t=i/24;
  return mix(mix(approach.at(-1),pivot,t),mix(pivot,exit[0],t),t);
 });
 wheelTrace([...approach,...bend,...exit]);
}
assert.equal(doc.routes.length,5);
for(const route of doc.routes)wheelTrace(route.points);
// Sweep a representative 4.6 x 1.9 m passenger vehicle envelope along
// the route guides. Follow a wheelbase-length chord at sharp bends.
let bodySamples=0;
const bodyHits=new Map();
const chassis=new RAPIER.Cuboid(.95,.68,2.30);
for(const route of doc.routes){
 const points=route.points;
 const s=[0];
 for(let i=1;i<points.length;i++)s.push(s[i-1]+Math.hypot(...points[i].map((x,k)=>x-points[i-1][k])));
 function at(d){
  let j=s.findIndex(v=>v>=d);
  if(j<=0)return j===0?points[0]:points.at(-1);
  return mix(points[j-1],points[j],(d-s[j-1])/(s[j]-s[j-1]));
 }
 for(let d=1.35;d<s.at(-1)-1.35;d+=.25){
  const a=at(d-1.35),b=at(d+1.35);
  const [x,y,z]=mix(a,b,.5),ang=Math.atan2(b[0]-a[0],b[2]-a[2])/2;
  rest.intersectionsWithShape({x,y:y+.92,z},{x:0,y:Math.sin(ang),z:0,w:Math.cos(ang)},chassis,c=>{
   const id=tags.get(c.handle);
   if(id.startsWith('bay-guard-')||id.includes('parapet'))bodyHits.set(id,(bodyHits.get(id)??0)+1);
   return true;
  });
  bodySamples++;
 }
}
console.log({bodySamples,bodyHits});
assert.equal(bodyHits.size,0);
const pierBeds=[];
for(const o of doc.authored_layout.objects.filter(o=>/^bay-pier-/.test(o.id))){
 const [x,y,z]=o.position;
 let bed=-Infinity;
 rest.intersectionsWithRay(new RAPIER.Ray({x,y:25,z},{x:0,y:-1,z:0}),100,true,h=>{
  if(/^(binational-land-|south-bay-coast-)/.test(tags.get(h.collider.handle)))bed=Math.max(bed,25-(h.timeOfImpact??h.toi));
  return true;
 });
 assert(Number.isFinite(bed)&&bed>=y,'disconnected pier foot');
 const hit=road.castRay(new RAPIER.Ray({x,y:30,z},{x:0,y:-1,z:0}),50,true);
 assert(hit&&Math.abs(30-(hit.timeOfImpact??hit.toi)-y-o.size[1])<.001,'pier top gap');
 pierBeds.push([o.id,y,bed]);
}
console.log({shapes,wheels,maxWheelStep,pierBeds,samples,triangles,maxError,misses,worstGrade,minTrack,conflicts,gaps});
assert.equal(pierBeds.length,9);
assert.equal(misses,0);
assert(worstGrade<=.10);
assert(maxError<.05);
assert.deepEqual(conflicts,{});
assert(Number.isFinite(minTrack)&&minTrack>=5);
assert(Object.keys(gaps).length>0);
assert(maxWheelStep<.08);
assert(Object.values(gaps).every(v=>v>=4.5));
road.free();rest.free();
