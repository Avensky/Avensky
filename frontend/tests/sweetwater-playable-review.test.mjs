import RAPIER from '@dimforge/rapier3d-compat';
import assert from 'node:assert/strict';
import {parseLayout,layoutShapeCount} from '../src/worldBuilder/document/layoutDocument.ts';
import {terrainIndices} from '../src/worldBuilder/document/terrainGrid.ts';
import {buildSweetwaterPlayableReview} from '../src/worldBuilder/generation/sweetwaterPlayableReview.mjs';
await RAPIER.init();
const {layout,plan,receipt}=buildSweetwaterPlayableReview();
const validated=parseLayout(layout,layout.map_id);console.log('Actual editor parse:',validated.objects.length,layoutShapeCount(validated.objects));
const w=new RAPIER.World({x:0,y:-9.81,z:0}),ids=new Map();
for(const o of validated.objects){
 if(!o.solid)continue;
 if(o.terrain){
  const p=o.terrain.points.flatMap(q=>q.map((n,i)=>o.position[i]+n*o.size[i]));
  const c=w.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p),new Uint32Array(terrainIndices(o.terrain))));ids.set(c.handle,o.id);
 }else{
  // The review supports and rail walls are simple solids. Sloped boxes
  // are checked conservatively with cuboid bounds; not a Rust replay.
  const a=o.yaw*Math.PI/180;
  for(const p of o.parts.filter(p=>p.solid!==false)){
   const sz=p.size.map((v,i)=>v*o.size[i]),[px,py,pz]=p.position.map((v,i)=>v*o.size[i]);
   const c=w.createCollider(RAPIER.ColliderDesc.cuboid(...sz.map(v=>v/2)).setTranslation(o.position[0]+px*Math.cos(a)+pz*Math.sin(a),o.position[1]+py,o.position[2]-px*Math.sin(a)+pz*Math.cos(a)).setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}));ids.set(c.handle,o.id);
  }
 }
}
w.step();
const bad=[],summary={road:0,bike:0,maxError:0,exactRayMisses:0,neighbourContactVerified:0};
function ray(label,x,y,z,expected){
 const cast=(dx,dz)=>w.castRay(new RAPIER.Ray({x:x+dx,y:y+.55,z:z+dz},{x:0,y:-1,z:0}),1,true);
 let hit=cast(0,0);
 if(!hit){
  summary.exactRayMisses++;
  // Rapier triangle-edge ray roundoff: require support at all four
  // nearby points, not merely a hit on either side of the potential seam.
  const around=[[.025,0],[-.025,0],[0,.025],[0,-.025]].map(([dx,dz])=>cast(dx,dz));
  if(around.every(h=>h&&expected(ids.get(h.collider.handle)??'')&&Math.abs(.55-h.toi)<=.055)){summary.neighbourContactVerified++;hit=around[0]}
  else{bad.push({label,x,y,z,error:'no contact in neighbourhood'});return}
 }
 const actual=ids.get(hit.collider.handle),e=Math.abs(.55-hit.toi);
 summary.maxError=Math.max(summary.maxError,e);
 if(e>.055||!expected(actual??''))bad.push({label,x,y,z,actual,e});
}
for(const r of plan.roads){
 const lanes=r.lanes.forward;
 for(let i=1;i<r.rows.length-1;i+=2){
  const p=r.rows[i];
  for(let j=0;j<lanes;j++){
   const d=(j+.5-lanes/2)*plan.laneWidth;
   ray(r.id,p[0]+p[3]*d,p[1],p[2]+p[4]*d,id=>id.startsWith('swr-road-'));
   summary.road++;
  }
 }
}
for(let b=0;b<2;b++)for(let xx=-109;xx<550;xx+=2)for(let d of [-1.3,0,1.3]){
 ray('bike-'+b,xx,plan.bike.elevation,plan.bike.z[b]+d,id=>id.startsWith('swr-bike-')||id.startsWith('swr-bay-bike-'));summary.bike++;
}
console.log(JSON.stringify({receipt,summary,badCount:bad.length,firstFailures:bad.slice(0,10)},null,2));w.free();
assert.equal(bad.length,0,JSON.stringify(bad.slice(0,10)));assert.ok(summary.road>7000&&summary.bike>1900);assert.ok(summary.maxError<.055);assert.ok(receipt.shapes<=20480);assert.equal(validated.map_id,'sweetwater_reference_review');
