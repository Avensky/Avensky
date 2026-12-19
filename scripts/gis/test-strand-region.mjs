import {regionalProfile} from '../../frontend/src/worldBuilder/generation/strandBudget.mjs';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {strandPathLayout} from '../../frontend/src/worldBuilder/generation/strandPathLayout.mjs';
import {layoutShapeCount,parseLayoutText} from '../../frontend/src/worldBuilder/document/layoutDocument.ts';
import {terrainIndices} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';
import {exportedSpawns} from '../../frontend/src/worldBuilder/document/spawnDocument.ts';

const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const R=require('@dimforge/rapier3d-compat');
await R.init();
const source=regionalProfile(JSON.parse(readFileSync(process.argv[2])));
const data=readFileSync(process.argv[3],'utf8');
const layout=parseLayoutText(data,'binational_practice');

assert.throws(()=>strandPathLayout({...source,activation:'live'}));
assert.equal(layout.objects.filter(o=>o.id.startsWith("bay-strand-")).length,0);
assert.equal(layout.objects.find(o=>o.id==="strand-budget-finish").parts.length,40);
assert.deepEqual(layout.groups.map(g=>g.id),["silver-strand","bay-link","horton-landing"]);
const path=strandPathLayout(source);
const {red,blue}=exportedSpawns(path);
assert.equal(red.length,1);assert.equal(blue.length,1);
const world=new R.World({x:0,y:-9.81,z:0});
const owners=new Map(),hits=new Map();
const record=id=>hits.set(id,(hits.get(id)||0)+1);
import {modelAsset,modelSolid} from '../../frontend/src/worldBuilder/models/modelCatalog.ts';
import {roadAsset,roleSolid} from '../../frontend/src/worldBuilder/roads/roadCatalog.ts';
import {railObjects} from '../../frontend/src/worldBuilder/fences/railRuns.ts';
import {withHighwayLamps} from '../../frontend/src/worldBuilder/generation/highwayLamps.ts';
import {basculeRailParts} from '../../frontend/src/worldBuilder/generation/harborPieces.ts';
for(const item of withHighwayLamps(railObjects(layout.objects))){
  const a=item.yaw*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
  if(!item.terrain){
   if(item.solid&&(item.model||item.road)){
    const asset=item.model?modelAsset(item.model.asset):roadAsset(item.road.asset);
    for(const mesh of asset.colliders){
     if(!(item.model?modelSolid(mesh.role,item.model):roleSolid(mesh.role,item.road)))continue;
     const vertices=Float32Array.from(mesh.vertices.flatMap(p=>p.map((x,k)=>x*item.size[k]/asset.size[k])));
     const desc=R.ColliderDesc.trimesh(vertices,Uint32Array.from(mesh.indices.flat()));
     const c=world.createCollider(desc.setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}).setTranslation(...item.position));
     owners.set(c.handle,item.id);
    }
   }
   for(const part of [...item.parts,...basculeRailParts(item)]){
    if(!item.solid||part.solid===false||part.shape!=='box')continue;
    const [x,y,z]=part.position.map((v,i)=>v*item.size[i]);
    const half=part.size.map((v,i)=>v*item.size[i]/2);
    const corners=[];
    for(const i of [-1,1])for(const j of [-1,1])for(const k of [-1,1])
     corners.push(i*half[0],j*half[1]+i*(part.rise||0)*item.size[1]/2,k*half[2]);
    const shape=part.rise?R.ColliderDesc.convexHull(Float32Array.from(corners)):R.ColliderDesc.cuboid(...half);
    assert(shape);
    const c=world.createCollider(shape.setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}).setTranslation(item.position[0]+cs*x+sn*z,item.position[1]+y,item.position[2]+cs*z-sn*x));
    owners.set(c.handle,item.id);
   }
   continue;
  }
  if(!item.solid)continue;
  const p=Float32Array.from(item.terrain.points.flatMap(point=>point.map((v,i)=>v*item.size[i])));
  const f=Uint32Array.from(terrainIndices(item.terrain));
  const c=world.createCollider(R.ColliderDesc.trimesh(p,f).setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}).setTranslation(...item.position));
  owners.set(c.handle,item.id);
}
world.step();
let count=0,error=0;
function probe([x,y,z],allowed=.05){
  const hit=world.castRay(new R.Ray({x,y:y+.7,z},{x:0,y:-1,z:0}),2,true);
  assert(hit,'No support at '+[x,y,z]);
  const delta=Math.abs(.7-(hit.toi??hit.timeOfImpact));
  if(delta>=allowed)record(owners.get(hit.collider.handle));
  const up=world.castRay(new R.Ray({x,y:y+.055,z},{x:0,y:1,z:0}),4.7,true);
  if(up)record(owners.get(up.collider.handle));
  count++;error=Math.max(error,delta);
}
const {road,link:{edges,height,covered,station,sprint,index,landing}}=source;
for(const spawn of path.spawns)probe(spawn.position);
for(let i=1;i<road.length;i++){
  const [x,y,z]=road[i-1],[u,v,q]=road[i],l=Math.hypot(u-x,q-z);
  for(const offset of [-9.25,-8.3,-7.1,-5.425,-3.75,-2.075,0,2.075,3.75,5.425,7.1,8.3,9.25,10.3,11.35,12.6,13.85])
    for(const t of [.125,.375,.625,.875])probe([x+(u-x)*t+offset*(q-z)/l,y+(v-y)*t,z+(q-z)*t-offset*(u-x)/l]);
}
for(let i=1;i<edges.length;i++){
  for(const t of [.03,.08,.25,.5,.75,.92,.97]){
    const at=j=>edges[j][0].map((v,k)=>v+(edges[j][1][k]-v)*t);
    const [x,z]=at(i-1).map((v,k)=>(v+at(i)[k])/2);
    const y=(height[i]+height[i-1])/2+landing[4]*(x-landing[0])*Math.max(0,1-(height.length-i-.5)/8);
    probe([x,y,z]);
    if(i>covered[0]&&i<=covered[1]){
      const roof=world.castRay(new R.Ray({x,y:y+1,z},{x:0,y:1,z:0}),5,true);
      if(!roof||Math.abs((roof.toi??roof.timeOfImpact)-4.2)>=.05)record('roof '+owners.get(roof?.collider.handle));
    }
  }
}
const [x,y,z]=road[index],a=road[index-1],b=road[index+1],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz);
for(const k of [-3,-1.5,0,1.5,3])for(let d=8;d<=17.2;d+=.1)probe([x+(dz*d+dx*k)/l,y,z+(-dx*d+dz*k)/l]);
assert(Math.abs(sprint[1]-sprint[0]-402.336)<1e-8);
console.log({count,error,hits,objects:layout.objects.length,shapes:layoutShapeCount(layout.objects),colliders:world.colliders.len()});world.free();assert.equal(hits.size,0);
