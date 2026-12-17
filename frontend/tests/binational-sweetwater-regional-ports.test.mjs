import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {auditSweetwaterRegionalPorts,ribbonPort,fitSweetwaterPort,portRibbonOverlap} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';

const roads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan();
const before=JSON.stringify(roads),referenceBefore=JSON.stringify(plan);
const audit=auditSweetwaterRegionalPorts(roads,plan);
const ref=new Map(projectSweetwaterReferencePlan(plan).map(r=>[r.id,r]));
const portPoint=(p)=>[...p.point,-p.tangent[1],p.tangent[0]];
function exactSeam(row,p){
 for(const [i,v] of portPoint(p).entries())assert.ok(Math.abs(row[i]-v)<1e-10);
 assert.equal(row[6],p.left);assert.equal(row[7],p.right);
}
test('north adapters are coordinated from real retained source row cuts, not guessed coordinates',()=>{
 const pair=audit.coordinatedNorth.selected;
 assert.ok(pair,'need a jointly fitted pair');
 const south=pair.south,north=pair.north;
 assert.ok(audit.coordinatedNorth.tried>0);
 for(const x of [south,north]){
   assert.ok(x.maxCurvature<=1/85);assert.ok(x.maxGrade<=.08);
   assert.ok(x.minForward>=.05);
   assert.ok(x.rows.every(r=>r[6]>=7.3-1e-9&&r[7]>=7.3-1e-9));
   assert.ok(x.rows.every(r=>Math.abs(Math.hypot(r[3],r[4])-1)<1e-9));
   for(let i=1;i<x.rows.length;i++)assert.ok(x.rows[i][5]>x.rows[i-1][5]);
   const actual=roads.find(r=>r.id===x.port.roadId);
   assert.deepEqual(x.port,ribbonPort(actual,x.port.index));
   assert.ok(x.port.index>0&&x.port.index<actual.rows.length-1);
 }
 exactSeam(south.rows[0],south.port);
 exactSeam(south.rows.at(-1),ribbonPort(ref.get('i5-south-core'),0));
 exactSeam(north.rows[0],ribbonPort(ref.get('i5-north-core'),ref.get('i5-north-core').rows.length-1));
 exactSeam(north.rows.at(-1),north.port);
 assert.equal(portRibbonOverlap(south.rows,north.rows).area,0);
 assert.deepEqual(audit.coordinatedNorth.retainedConflicts,[]);
 assert.deepEqual(audit.coordinatedNorth.coreConflicts,[]);
});
test('independent port fits cannot establish a safe pair',()=>{
 assert.equal(audit.transitionConflicts.length,1);
 assert.ok(audit.transitionConflicts[0].conflictArea>1000);
});
test('lane group mismatches, opposed headings and overlap on different levels are distinguished',()=>{
 const a={point:[0,0,0],tangent:[1,0],curvature:0,grade:0,lanes:4,left:10.3,right:10.3};
 const b={...a,point:[120,1,0]};
 assert.equal(fitSweetwaterPort(a,{...b,lanes:3}).reason,'lane-count mismatch');
 assert.equal(fitSweetwaterPort(a,{...b,tangent:[-1,0]}).reason,'opposing port heading');
 assert.ok(fitSweetwaterPort(a,b).accepted);
 const road=(x,y)=>[[x,y,-20,1,0,0,4,4],[x,y,20,1,0,40,4,4]];
 const hit=portRibbonOverlap(road(0,0),road(1,0));
 assert.ok(Math.abs(hit.conflictArea-280)<1e-7);
 assert.equal(portRibbonOverlap(road(0,10),road(1,0)).conflictArea,0);
});
test('outer port failures remain visible instead of deleting interchanges or warping travel widths',()=>{
 assert.equal(audit.candidates.length,7);
 assert.equal(audit.candidates.filter(p=>p.selected).length,2);
 for(const p of audit.candidates.filter(p=>!p.selected))assert.ok(p.nearest.reason);
 assert.deepEqual(audit.compoundPorts.map(x=>x.lanes),[6,6,6,5]);
 assert.ok(audit.compoundPorts.every(x=>Math.abs(x.travelEdgeGap)<.01));
 assert.ok(audit.compoundPorts.at(-1).along>39);
 assert.ok(audit.riverOffsets.at(-1).distance>190);
 assert.ok(Math.max(...audit.railOffsets.map(x=>Math.abs(x.offset)))>75);
 assert.deepEqual(audit.missingMovementRoads,['ramp-i5-e-street','ramp-sr54-e-street','ramp-e-street-signal','e-street-to-i5-north']);
 assert.equal(audit.activation,false);
 assert.equal(JSON.stringify(roads),before);
 assert.equal(JSON.stringify(plan),referenceBefore);
});
