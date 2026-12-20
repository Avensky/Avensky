import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterNorthernAuxiliaries} from '../src/worldBuilder/generation/sweetwaterNorthernAuxiliaries.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const roads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan();
const before=JSON.stringify(roads),beforePlan=JSON.stringify(plan);
const ref=new Map(projectSweetwaterReferencePlan(plan).map(r=>[r.id,r]));
const candidate=buildSweetwaterNorthernAuxiliaries(roads,plan);
const w=3.65,half=2*w;
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const close=(a,b,tolerance=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,tolerance);
const offset=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));

test('native four-lane end and local six-lane seam retain the actual source cross sections',()=>{
 for(const dir of [candidate.south,candidate.north]){
   const {source,receipt,seam}=dir,isSouth=dir.direction==='south';
   const native=roads.find(r=>r.id===receipt.nativeRoadId).rows[receipt.nativeRow];
   const end=source.rows.at(isSouth?0:-1),local=source.rows.at(isSouth?-1:0);
   close(end.slice(0,5),native.slice(0,5));close(end.slice(6),native.slice(6));
   close(local.slice(0,5),seam.core.slice(0,5));near(local[6],10.3);near(local[7],17.6);
   near(local[6]+local[7],6*w+6);
   assert.ok(seam.innerEdgeResidual<.0004&&seam.outerEdgeResidual<.0004);
   assert.ok(source.rows.every(r=>r[6]>=half));
   for(const r of source.rows){
     const q=source.opening(r[5]);
     const lanes=source.tapers.map(t=>ease((q-t.from)/(t.to-t.from)));
     const shoulder=native[7]-half+(seam.outer-native[7]+half)*ease(q/source.length);
     near(r[7],half+w*(lanes[0]+lanes[1])+shoulder);
     assert.ok(shoulder>=1.64-1e-8);
     assert.ok(lanes[0]===1||lanes[1]===0,'two lanes must never open simultaneously');
   }
   const [first,second]=source.tapers;
   assert.ok(first.to-first.from>75&&second.to-second.from>75);
   assert.ok(second.from-first.to>22);
 }
 assert.equal(JSON.stringify(roads),before);assert.equal(JSON.stringify(plan),beforePlan);
 assert.equal(candidate.activation,false);
});

test('per-lane guides join real graph nodes with coincident points and legal travel order',()=>{
 const allNodes=new Map();
 for(const dir of [candidate.south,candidate.north]){
   const nodes=new Map(),out=new Map(),incoming=new Map(),ids=new Set(),source=dir.source;
   for(const g of dir.laneGuides){
     assert.ok(!ids.has(g.id));ids.add(g.id);near(g.width,w);
     for(const [key,point] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
       if(nodes.has(key))close(nodes.get(key),point);
       else {assert.ok(!allNodes.has(key),'opposing directions share a node');nodes.set(key,point);}
     }
     if(!out.has(g.from))out.set(g.from,[]);out.get(g.from).push(g.to);
     incoming.set(g.to,(incoming.get(g.to)??0)+1);
     for(let i=1;i<g.points.length;i++)assert.ok(g.points[i].station>g.points[i-1].station);
     for(const {station,point} of g.points){
       const r=source.rows.find(r=>Math.abs(r[5]-station)<1e-7);
       const d=(point[0]-r[0])*r[3]+(point[2]-r[2])*r[4];
       assert.ok(d-w/2>=-r[6]-1e-8&&d+w/2<=r[7]+1e-8);
       if(g.kind==='travel')near((d+half-w/2)/w,Math.round((d+half-w/2)/w));
     }
   }
   for(const [key,p] of nodes){
     if(key.includes(':station-'))assert.ok(out.has(key)&&incoming.has(key),'internal guide node is disconnected');
     allNodes.set(key,p);
   }
   const isSouth=dir.direction==='south',native=dir.receipt.nativeRoadId,
     core=isSouth?'i5-south-core':'i5-north-core',branch=isSouth?'ramp-i5-sr54-2':'ramp-i5-sr54-3';
   const reachable=start=>{
     const seen=new Set([start]),queue=[start];
     while(queue.length)for(const next of out.get(queue.shift())??[])if(!seen.has(next)){seen.add(next);queue.push(next);}
     return seen;
   };
   for(let i=0;i<4;i++){
     const a=native+':'+i,b=core+':'+i;
     assert.ok(reachable(isSouth?a:b).has(isSouth?b:a));
     assert.ok(!reachable(isSouth?b:a).has(isSouth?a:b));
   }
   for(let i=0;i<2;i++){
     const a=native+':3',b=branch+':'+i;
     assert.ok(reachable(isSouth?a:b).has(isSouth?b:a));
     assert.ok(!reachable(isSouth?b:a).has(isSouth?a:b));
     close(nodes.get(b),offset(ref.get(branch).rows.at(isSouth?0:-1),(i-.5)*w),.0004);
   }
   assert.equal(dir.laneGuides.filter(g=>g.kind==='taper').length,2);
 }
});

test('packed pavement pins the taper stations and supports the guide footprint from the same rows',()=>{
 for(const dir of [candidate.south,candidate.north]){
   const {receipt,pavement,source}=dir;
   assert.equal(validateTerrain(pavement.object.terrain),receipt.triangles);
   assert.equal(pavement.object.terrain.traffic,'one-way');assert.equal(pavement.object.solid,true);
   assert.ok(receipt.fittedRows<receipt.rawRows/2);
   assert.ok(receipt.maxPlanError<=.035&&receipt.maxSurfaceError<=.01);
   assert.ok(receipt.guideContactSamples>5000);
   assert.equal(receipt.missingGuideContact,0);
   assert.ok(receipt.boundaryInsetSamples<=24); // explicit external sub-mm probes
   assert.ok(receipt.maxGuideHeightError<.005);
   for(const k of source.knots)assert.ok(pavement.retainedRows.some(i=>Math.abs(source.rows[i][5]-k)<1e-7));
   assert.equal(dir.barrier.length,receipt.fittedRows);
   for(const [i,row] of pavement.retainedRows.entries())close(dir.barrier[i],offset(source.rows[row],source.rows[row][7]));
 }
});

test('both full paved envelopes are screened before and after fitting; residual compound seam is not hidden',()=>{
 for(const screen of [candidate.raw,candidate.fittedScreen]){
   assert.equal(screen.mutual.area,0);
   // The known north compound seam has a sub-mm normal discrepancy.
   // Do not treat this as clearance from an unrelated road.
   for(const hit of screen.conflicts){
     assert.equal(hit.direction,'north');
     assert.equal(hit.roadId,'ramp-i5-sr54-3');
     assert.ok(hit.conflictArea<.002);
   }
 }
});
