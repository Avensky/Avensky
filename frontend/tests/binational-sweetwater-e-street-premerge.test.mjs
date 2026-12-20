import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterEStreetPremerge} from '../src/worldBuilder/generation/sweetwaterEStreetPremerge.mjs';
import {ribbonPort,fitSweetwaterPort} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {physicalRibbonRows,longitudinalProfile} from '../src/worldBuilder/generation/sweetwaterVerticalSupport.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterEStreetPremerge(native,plan),w=3.65,h=w/2;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const get=id=>native.find(r=>r.id===id);
test('new premerge comes from the real E Street signal; the alternative NB socket is a genuine offset of a native row, not an invented existing lane',()=>{
 assert.equal(c.activation,false);
 assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 assert.deepEqual(c.signal,ribbonPort(get('e-street-north-approach'),1));
 assert.deepEqual(c.nbPort,ribbonPort(get('e-street-to-i5-north'),c.nbCut));
 assert.deepEqual(c.retainedNBRows,get('e-street-to-i5-north').rows.slice(c.nbCut));
 close(c.common.rows[0].slice(0,3),c.signal.point);
 close(c.upper.at(-1).rows.at(-1).slice(0,3),c.nbPort.point);
 assert.deepEqual(c.mainPort,ribbonPort(get('i5-north-3'),c.nativeCut));
 close(c.exitPort.point,at(get('i5-north-3').rows[c.nativeCut],3.5*w));
 assert.equal(c.mainPort.lanes,4);
 assert.ok(c.pendingNode.startsWith('swr-i5-north-3-compound:'));
 assert.ok(c.pending.some(x=>x.includes('H Street weave')));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});
test('native E Street single lane opens a second full-width branch and both one-lane feeders meet the unchanged two-lane core',()=>{
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 const f=c.common.rows.at(-1);near(f[6]+f[7],2*w+6);
 near(c.common.rows[0][6],c.signal.left);near(c.common.rows[0][7],c.signal.right);
 for(const p of c.localGuides)near(p.width,w);
 for(const fit of c.receipt.fits){assert.ok(fit.minRadius>=45&&fit.maxGrade<=.08&&fit.minForward>.05);}
 assert.ok(c.receipt.taper.length>55&&c.receipt.taper.minRadius>65);
 const r=c.core.rows[c.cut];
 close(c.localGuides[3].points.at(-1).point,at(r,h));
 close(c.localGuides[4].points.at(-1).point,at(r,-h));
 assert.deepEqual(c.coreParts.flatMap((p,i)=>p.rows.slice(i?1:0)),c.core.rows.slice(c.cut,c.end+1));
});
test('source E Street forks reach the retained NB tail and the prior eastbound graph including I805 NB exit; no fake path from a native four-lane mainline',()=>{
 const nodes=new Map(),edges=new Map(),ids=new Set();
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p);else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{let seen=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;};
 const e=reach(c.localGuides[0].from),n=reach(c.pendingNode);
 for(const seen of [e,n]){
   assert.ok([...seen].some(k=>k.startsWith('sr54-east-4:lane-')));
   assert.ok([...seen].some(k=>k.startsWith('ramp-i805-sr54-6:lane-')));
 }
 assert.ok(e.has(c.retainedNB.to));assert.ok(!n.has(c.retainedNB.to));
 assert.ok(!c.allGuides.some(g=>g.to===c.pendingNode));
});
test('packed owned surfaces support both branches and all lane guides without changing the short rail bridge',()=>{
 assert.equal(c.receipt.triangles,c.parts.reduce((sum,p)=>sum+validateTerrain(p.pavement.object.terrain),0));
 for(const r of c.receipt.contacts){assert.equal(r.missing,0);assert.ok(r.maxHeightError<.01);}
 assert.ok(c.receipt.contacts.reduce((n,r)=>n+r.probes,0)>2200);
 for(const p of c.parts){assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);}
 for(const s of [c.raw,c.fitted]){
   assert.deepEqual(s.coreHits,[]);
   assert.equal(s.railHits.length,1);assert.equal(c.coreParts.find(p=>p.id===s.railHits[0].part).structure,'bridge');assert.ok(s.railHits[0].minSigned>7.5&&s.railHits[0].conflictArea===0);
   for(const d of s.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.trailAreas,[0,0]);}
   assert.equal(s.signalHits.length,2);assert.ok(s.signalHits.every(x=>x.area<x.oldArea));
   assert.equal(s.hits.length,1);assert.equal(s.hits[0].road,'i5-north-4');assert.equal(s.hits[0].conflictArea,0);
   const crossing=s.partHits.find(x=>x.a==='swr-e-street-nb-open'&&x.b===c.i5.id);
   assert.ok(crossing.minGap>6.8&&crossing.conflictArea===0);
 }
 // The microscopic packed fork seam is explicitly visible, not hidden.
 assert.ok(c.fitted.partHits.filter(x=>x.conflictArea>0).every(x=>x.conflictArea<.001));
});
test('upper E Street crossing stays open through the retained NB continuation rather than reinstating fill over either lower road',()=>{
 assert.equal(c.open.fillAllowed,false);assert.equal(c.open.continuation,true);
 assert.deepEqual(c.open.wallAreas,[0]);
 assert.ok(c.open.to-c.open.from>50);
 assert.equal(c.upper.at(-1).id,'swr-e-street-nb-open');
 for(const hit of c.fitted.hits)assert.equal(hit.part,c.upper.at(-1).id);
 // Only physical edge guides are derived; no claim that piers, fills
 // or a native authority collider for the thick bridge are installed.
 for(const e of c.exteriorEdges){const p=c.parts.find(p=>p.id===e.part);
   for(const [i,r] of p.pavement.rows.entries())close(e.points[i],at(r,e.side<0?-r[6]:r[7]));}
});

test('NB to EB feeder relief preserves plan and width, pins ports, and passes serialized centre and both shoulder row-grade screens',()=>{
 const local=ribbonPort(c.core,c.cut),d=-h,n=[-local.tangent[1],local.tangent[0]],factor=1-local.curvature*d;
 const target={...local,point:[local.point[0]+n[0]*d,local.point[1],local.point[2]+n[1]*d],curvature:local.curvature/factor,grade:local.grade/factor,lanes:1,left:local.left-h,right:h};
 const original=fitSweetwaterPort(c.exitPort,target,{minRadius:45,maxGrade:.08});
 assert.equal(original.accepted,true);assert.equal(c.i5.rows.length,original.rows.length);
 for(const [i,r] of c.i5.rows.entries())for(const k of [0,2,3,4,5,6,7])assert.equal(r[k],original.rows[i][k]);
 assert.equal(c.i5.rows[0][1],original.rows[0][1]);assert.equal(c.i5.rows.at(-1)[1],original.rows.at(-1)[1]);
 assert.ok(c.receipt.verticalRelief.maxCorrection>0&&c.receipt.verticalRelief.maxCorrection<.3);
 const physical=longitudinalProfile(physicalRibbonRows(c.i5.pavement.object));
 for(const v of Object.values(physical)){assert.ok(v.maxAbsGrade<.08);assert.ok(v.maxStep<=.01);assert.ok(v.maxRate<=.003);}
});
