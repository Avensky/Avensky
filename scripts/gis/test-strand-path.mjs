import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {strandPathLayout} from '../../frontend/src/worldBuilder/generation/strandPathLayout.mjs';
import {layoutShapeCount,parseLayoutText} from '../../frontend/src/worldBuilder/document/layoutDocument.ts';
import {terrainIndices} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';
import {exportedSpawns} from '../../frontend/src/worldBuilder/document/spawnDocument.ts';

const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const R=require('@dimforge/rapier3d-compat');
await R.init();
const source=JSON.parse(readFileSync(process.argv[2]));
const data=JSON.stringify(strandPathLayout(source));
const layout=parseLayoutText(data,'binational_practice');
assert.deepEqual(JSON.parse(data),layout);
assert.throws(()=>strandPathLayout({...source,activation:'live'}));
const {red,blue}=exportedSpawns(layout);
assert.equal(red.length,1);assert.equal(blue.length,1);
const world=new R.World({x:0,y:-9.81,z:0});
for(const item of layout.objects){
  if(!item.solid)continue;
  const p=Float32Array.from(item.terrain.points.flatMap(point=>point.map((v,i)=>v*item.size[i])));
  const f=Uint32Array.from(terrainIndices(item.terrain));
  world.createCollider(R.ColliderDesc.trimesh(p,f).setTranslation(...item.position));
}
world.step();
let count=0,error=0;
function probe([x,y,z],allowed=.05){
  const hit=world.castRay(new R.Ray({x,y:y+.7,z},{x:0,y:-1,z:0}),2,true);
  assert(hit,'No support at '+[x,y,z]);
  const delta=Math.abs(.7-(hit.toi??hit.timeOfImpact));
  assert(delta<allowed,'Grade mismatch '+[x,y,z,delta]);
  count++;error=Math.max(error,delta);
}
const {road,link:{edges,height,covered,station,sprint,index,landing}}=source;
for(const spawn of layout.spawns)probe(spawn.position);
for(let i=1;i<road.length;i++){
  const [x,y,z]=road[i-1],[u,v,q]=road[i],l=Math.hypot(u-x,q-z);
  for(const offset of [-8.3,-5.425,-2.075,2.075,5.425,8.3,12.6])
    for(const t of [.125,.375,.625,.875])probe([x+(u-x)*t+offset*(q-z)/l,y+(v-y)*t,z+(q-z)*t-offset*(u-x)/l]);
}
for(let i=1;i<edges.length;i++){
  for(const t of [.08,.25,.5,.75,.92]){
    const at=j=>edges[j][0].map((v,k)=>v+(edges[j][1][k]-v)*t);
    const [x,z]=at(i-1).map((v,k)=>(v+at(i)[k])/2);
    const y=(height[i]+height[i-1])/2+landing[4]*(x-landing[0])*Math.max(0,1-(height.length-i-.5)/8);
    probe([x,y,z]);
    if(i>covered[0]&&i<=covered[1]){
      const roof=world.castRay(new R.Ray({x,y:y+1,z},{x:0,y:1,z:0}),5,true);
      assert(roof&&Math.abs((roof.toi??roof.timeOfImpact)-4.2)<.05);
    }
  }
}
const [x,y,z]=road[index],a=road[index-1],b=road[index+1],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz);
for(let d=8;d<=17.2;d+=.1)probe([x+dz*d/l,y,z-dx*d/l]);
assert(Math.abs(sprint[1]-sprint[0]-402.336)<1e-8);
for(const [i,s] of sprint.slice(0,2).entries()){
  const j=station.findIndex(v=>v>=s);
  const paint=layout.objects.filter(o=>!o.solid&&o.name==='Tunnel edge'&&Math.hypot(o.position[0]-(edges[j][0][0]+edges[j][1][0])/2,o.position[2]-(edges[j][0][1]+edges[j][1][1])/2)<6);
  assert(paint.length>=(i?40:1));
}
console.log({objects:layout.objects.length,shapes:layoutShapeCount(layout.objects),colliders:world.colliders.len(),count,error,bytes:data.length});
world.free();
if(process.argv[3])writeFileSync(process.argv[3],data,{flag:'wx'});
