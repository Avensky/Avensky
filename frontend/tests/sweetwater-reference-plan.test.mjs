import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSweetwaterReferencePlan,buildSweetwaterReferenceEarthworks,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
const plan=buildSweetwaterReferencePlan(),road=Object.fromEntries(plan.roads.map(r=>[r.id,r]));
const low=road['ramp-i5-sr54-2'],high=road['ramp-i5-sr54-4'];
const north=road['ramp-i5-sr54-3'],south=road['ramp-i5-sr54-1-after-e-merge'];
const lane=plan.laneWidth;
const point=(p,d=0)=>[p[0]+d*p[3],p[1],p[2]+d*p[4]];
const near=(a,b,t=.04)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<t,`${a} != ${b}`);
const turn=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a[3]*b[3]+a[4]*b[4])));
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function faces(r,travel=true){
 const h=r.lanes.forward*lane/2;
 const rows=r.rows.map(p=>[point(p,-(travel?h:p[6])),point(p,travel?h:p[7])]);
 return rows.slice(1).flatMap(([c,d],i)=>{const [a,b]=rows[i];return [[a,c,b],[b,c,d]].map(t=>{if(cross(...t)<0)t.reverse();return {t,box:[Math.min(...t.map(p=>p[0])),Math.min(...t.map(p=>p[2])),Math.max(...t.map(p=>p[0])),Math.max(...t.map(p=>p[2]))]}})});
}
function overlap(a,b){
 let area=0,min=Infinity,max=-Infinity;
 for(const {t,box} of a)for(const {t:u,box:v} of b){
  if(v[0]>=box[2]||v[1]>=box[3]||box[0]>=v[2]||box[1]>=v[3])continue;
  let poly=t.slice();
  for(let i=0;i<3&&poly.length;i++){const p=u[i],q=u[(i+1)%3];let w=poly.at(-1),dw=cross(p,q,w),out=[];for(const z of poly){const dz=cross(p,q,z);if((dw>=0)!==(dz>=0))out.push(mix(w,z,dw/(dw-dz)));if(dz>=0)out.push(z);w=z;dw=dz;}poly=out;}
  if(poly.length<3)continue;
  const pa=Math.abs(poly.reduce((s,p,i)=>s+p[0]*poly[(i+1)%poly.length][2]-p[2]*poly[(i+1)%poly.length][0],0))/2;
  if(pa<1e-7)continue;area+=pa;const det=cross(...u),[p,q,r]=u;
  for(const x of poly){const y=p[1]+((q[1]-p[1])*cross(p,x,r)+(r[1]-p[1])*cross(p,q,x))/det;min=Math.min(min,x[1]-y);max=Math.max(max,x[1]-y);}
 }
 return {area,min,max};
}
test('I-5 straight datum, reflected central flyovers and staggered terminals',()=>{
 const a=road['i5-south-core'],b=road['i5-north-core'];
 assert.ok(a.rows.every(p=>p[0]===-12));assert.ok(b.rows.every(p=>p[0]===12));
 assert.equal(a.lanes.forward,4);assert.equal(b.lanes.forward,4);
 // The shared eased crossing arcs reflect exactly in elevation-independent
 // local plan, with a small westward offset and a gradual 15 m east-tail
 // adjustment. The southbound terminal is deliberately extended.
 const rev=high.rows.slice().reverse(),loArc=low.rows.filter(p=>p[2]>=-92 && p[0]<=135.1);
 const hiArc=rev.filter(p=>p[2]<=92.01&&p[0]<=135.1);
 for(const p of loArc){
  const q=hiArc.reduce((a,b)=>Math.hypot(b[0]-p[0],b[2]+p[2])<Math.hypot(a[0]-p[0],a[2]+p[2])?b:a,hiArc[0]);
  assert.ok(Math.hypot(q[0]-p[0],q[2]+p[2])<=7.3);
 }
 assert.ok(high.length>low.length+100);
 // The direct south curve is not a translated north curve: its
 // E Street-side approach is correctly farther inland and longer.
 const p=south.rows.find(p=>p[2]<200),q=north.rows.find(p=>p[2]>-200);
 assert.ok(south.rows[0][0]>50);
 assert.ok(p[0]>70);

});
test('continuous gradual curvature, complete travel lane widths and grades',()=>{
 for(const r of plan.roads){
  for(const p of r.rows){assert.ok(p[6]>=r.lanes.forward*lane/2-1e-7);assert.ok(p[7]>=r.lanes.forward*lane/2-1e-7)}
  for(let i=1;i<r.rows.length;i++){const [a,b]=r.rows.slice(i-1,i+1),ds=b[5]-a[5];assert.ok(ds>0);
    assert.ok(Math.abs(b[1]-a[1])/ds<.0801,r.id+' grade');
    assert.ok(turn(a,b)/ds<1/85,r.id+' curvature');
  }
 }
 for(const r of [low,high,north,south]){
  assert.equal(r.lanes.forward,2);
  assert.ok(r.rows.some(p=>Math.abs(p[6]-6.65)<1e-6&&Math.abs(p[7]-6.65)<1e-6),r.id+' needs shoulders on both sides');
 }
});
test('lane-to-lane E Street merge and two-pair SR-54 joins are coincident',()=>{
 const f=road['ramp-i5-sr54-1'],e=road['e-street-to-sr54-east'],q=south.rows[0];
 assert.equal(f.lanes.forward,1);assert.equal(e.lanes.forward,1);
 near(f.rows.at(-1).slice(0,3),point(q,-lane/2),.03);
 near(e.rows.at(-1).slice(0,3),point(q,lane/2),.03);
 const east=road['sr54-east-receiver'].rows[0],west=road['sr54-west-approach'].rows.at(-1);
 near(low.rows.at(-1).slice(0,3),point(east,-lane),.01);
 near(south.rows.at(-1).slice(0,3),point(east,lane),.01);
 near(high.rows[0].slice(0,3),point(west,-lane),.01);
 near(north.rows[0].slice(0,3),point(west,lane),.01);
});
test('full travel widths have only the intended vertical crossings and tiny shared seams',()=>{
 const ff=new Map(plan.roads.map(r=>[r.id,faces(r)]));
 const expected=new Set(['i5-south-core|ramp-i5-sr54-2','i5-south-core|ramp-i5-sr54-4','i5-north-core|ramp-i5-sr54-2','i5-north-core|ramp-i5-sr54-4','ramp-i5-sr54-2|ramp-i5-sr54-4']);
 for(let i=0;i<plan.roads.length;i++)for(let j=i+1;j<plan.roads.length;j++){
  const a=plan.roads[i],b=plan.roads[j],hit=overlap(ff.get(a.id),ff.get(b.id)),id=a.id+'|'+b.id;
  if(expected.has(id)){assert.ok(hit.area>20,id+' missing crossing');assert.ok(-hit.max-.75>5.2,id+' insufficient underside');}
  else assert.ok(hit.area<.1,id+' unintended travel lane overlay '+hit.area);
 }
});
test('only dry terminals support long flyovers; direct ramps use short rail bridges',()=>{
 const supports=buildSweetwaterReferenceEarthworks(plan);
 for(const r of [low,high,north,south]){
  const br=r.structure.filter(g=>g.kind==='bridge');assert.equal(br.length,1);
  const s=supports.filter(g=>g.roadId===r.id);assert.equal(s.length,2);
  assert.ok(s[0].range.to<=br[0].from+1e-6&&s[1].range.from>=br[0].to-1e-6);
 }
 const span=r=>r.structure.find(g=>g.kind==='bridge').to-r.structure.find(g=>g.kind==='bridge').from;
 assert.ok(span(high)>span(low)+80);assert.ok(span(north)<38&&span(south)<38);
 for(const z of plan.bike.z){
  const bike={lanes:{forward:1},rows:[[-110,plan.bike.elevation,z,0,1,0,plan.bike.width/2,plan.bike.width/2],[550,plan.bike.elevation,z,0,1,660,plan.bike.width/2,plan.bike.width/2]]};
  for(const r of plan.roads){const hit=overlap(faces(r,false),faces(bike,false));if(hit.area>.1)assert.ok(hit.min-.75>=3.2,r.id+' bike headroom '+(hit.min-.75));}
 }
});

test('world projection is rigid and preserves all game-scale lane widths',()=>{
 const projected=projectSweetwaterReferencePlan(plan);
 for(let i=0;i<projected.length;i++)for(let j=0;j<projected[i].rows.length;j++){
   const p=projected[i].rows[j],q=plan.roads[i].rows[j];
   assert.ok(Math.abs(Math.hypot(p[3],p[4])-1)<1e-7);
   assert.deepEqual(p.slice(5),q.slice(5));
   if(j){const a=projected[i].rows[j-1],b=plan.roads[i].rows[j-1];assert.ok(Math.abs(Math.hypot(p[0]-a[0],p[2]-a[2])-Math.hypot(q[0]-b[0],q[2]-b[2]))<1e-7);}
 }
});
