import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {ribbonPort} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {fitSweetwaterEStreetNorthSource} from '../src/worldBuilder/generation/sweetwaterEStreetNorthMerge.mjs';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const tail=native.find(r=>r.id==='e-street-to-i5-north'),source=ribbonPort(tail,40);
const c=fitSweetwaterEStreetNorthSource(source,plan),w=3.65,h=w/2;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];

test('the exact existing E Street premerge socket reaches the north-bank core without moving the straight four-lane datum',()=>{
 assert.equal(c.activation,false);assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 const core=projectSweetwaterReferencePlan(plan).find(r=>r.id==='i5-north-core');
 assert.deepEqual(c.source,source);assert.deepEqual(c.merge,ribbonPort(core,680));
 close(c.rampRows[0][0].slice(0,3),source.point);
 close(c.rampRows.at(-1).at(-1).slice(0,3),at(core.rows[680],2.5*w));
 assert.deepEqual(c.core,core);
 c.before.forEach((r,i)=>assert.deepEqual(r.slice(0,7),core.rows[c.coreCut+i].slice(0,7)));
 c.after.forEach((r,i)=>assert.deepEqual(r.slice(0,7),core.rows[c.mergeIndex+i].slice(0,7)));
 assert.deepEqual(core.structure,[{kind:'embankment',from:0,to:446},{kind:'bridge',from:446,to:578},{kind:'embankment',from:578,to:885}]);
 for(const f of c.fits)assert.ok(f.minRadius>45&&f.maxGrade<=.08&&f.minForward>.05);
});

test('one full-width E Street lane joins the four NB lanes at one cross section and recovers before the neighboring inner ramp',()=>{
 const a=c.before.at(-1),b=c.after[0],r=c.rampRows.at(-1).at(-1);
 near(a[7],2*w);near(r[6],h);near(r[7],h+3);near(b[7],3*w+3);
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 near(c.rampRows[0][0][6],source.left);near(c.rampRows[0][0][7],source.right);
 assert.ok(c.rampRows.flat().every(p=>p[6]>=h-1e-8&&p[7]>=h-1e-8));
 assert.equal(c.dropStart-c.mergeIndex,15);assert.equal(c.dropEnd-c.dropStart,60);
 near(c.after.at(-1)[7],c.core.rows.at(-1)[7]);
 for(const r of c.after.filter(r=>r[5]>=c.dropEnd))near(r[7],c.core.rows[Math.round(r[5])][7]);
});

test('the raw branch passes above the lower flyover and below the high flyover, not through either, and avoids the adjacent inner curve',()=>{
 assert.equal(c.rawReferenceClear,true);
 assert.ok(c.hits.every(r=>r.conflictArea===0&&r.minGap>6.3));
 assert.ok(c.crossingOrder.overLower.area>90&&c.crossingOrder.overLower.minSigned>6.3);
 assert.ok(c.crossingOrder.underHigh.area>90&&c.crossingOrder.underHigh.maxSigned< -6.3);
 assert.ok(c.mergeIndex>578);assert.ok(c.rampReservations.every(r=>r.kind==='bridge-reservation'&&!r.fillAllowed));
 assert.ok(c.pending.some(s=>s.includes('Screen packed pavement')));
 assert.ok(c.pending.some(s=>s.includes('northern port graph')));
 assert.equal(c.activation,false);
});
