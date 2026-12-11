import assert from "node:assert/strict";
import test from "node:test";
import { compareConnector, connectorProfile, sharedRibbonProfile, twoTurnProfile } from "../scripts/ramp-end-seam.mjs";

// Synthetic unbanked two-column strips with a 16 m normalization box.
function ribbon(id,start,end,left,right) {
  return {id,solid:true,piece:"terrain-grid",position:[0,0,8],size:[4,4,16],yaw:0,
    terrain:{columns:2,surface:"firm",traffic:"two-way",
      points:[[start,left],[end,right]].flatMap(([z,y])=>[-.5,.5].map(x=>[x,y/4,(z-8)/16]))}};
}
const path=[{x:0,y:0,z:0},{x:0,y:0,z:16}];
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, `${a} differs from ${b}`);

test("fixed GPS plan over a synthetic crest retains travel grades and axle margins",()=>{
  const a=ribbon("in",0,8,0,1.6), b=ribbon("out",8,16,1.6,.8);
  const before=JSON.stringify([a,b,path]);
  const forward=connectorProfile([a,b],path);
  const reverse=connectorProfile([b,a],[...path].reverse());
  near(forward.lengthM,16);
  near(forward.spans[0].grade,.2);
  near(forward.spans.at(-1).grade,-.1);
  near(reverse.spans[0].grade,.1);
  near(reverse.spans.at(-1).grade,-.2);
  for (const {clearance} of [forward,reverse]) {
    const [car,truck]=clearance;
    near(car.stationM,8);
    near(car.intrusionM,.195);
    near(car.marginM,-.095);
    near(truck.intrusionM,.45);
    near(truck.marginM,-.15);
  }
  assert.equal(JSON.stringify([a,b,path]),before);
});

test("an interior owner switch between triangle cuts preserves the valley",()=>{
  const a=ribbon("fall",0,12,1.2,0), b=ribbon("rise",4,16,0,2.4);
  const {spans,clearance}=connectorProfile([a,b],path);
  const change=spans.findIndex(s=>s.owner==="rise");
  assert.ok(change>0);
  near(spans[change].fromM,20/3);
  near(spans[change-1].grade,-.1);
  near(spans[change].grade,.2);
  near(clearance[0].marginM,.1);
  near(clearance[1].marginM,.3);
});

test("a step, a narrow gap or an unbound surface cannot establish clearance",()=>{
  const a=ribbon("in",0,8,0,0), b=ribbon("out",8,16,0,0);
  assert.throws(()=>connectorProfile([a,ribbon("out",8,16,.05,.05)],path),/step/);
  assert.throws(()=>connectorProfile([a,ribbon("out",8.002,16,0,0)],path),/Unsupported/);
  assert.throws(()=>connectorProfile([a,b,ribbon("foreign",0,16,3,3)],path),/distinct/);
  assert.throws(()=>connectorProfile([b,a],path),/owner mismatch/);
  assert.throws(()=>connectorProfile([a,ribbon("upper",0,16,3,3)],path),/owner mismatch/);
  assert.throws(()=>connectorProfile([a,a],path),/distinct/);
  assert.throws(()=>connectorProfile([a,{...b,solid:false}],path),/distinct/);
  assert.throws(()=>connectorProfile([a,b],[path[0],path[0]]),/Collapsed/);
});

test("a vertical step blocks axle margins without polluting either signed face grade",()=>{
  const a=ribbon("in",0,8,0,.08), b=ribbon("out",8,16,.38,.54);
  for (const sign of [1,-1]) {
    const report=sign>0 ? compareConnector([a,b],path) : compareConnector([b,a],[...path].reverse());
    assert.equal(report.steps.length,1);
    const [step]=report.steps;
    near(step.stationM,8);
    near(step.riseM,sign*.3);
    near(report.projected.worstGrade,sign*.02);
    assert.equal(report.projected.clearance,null);
    near(report.gps.worstGrade,0);
    near(report.gps.clearance[0].marginM,.1);
  }
  const continuous=compareConnector([a,ribbon("out",8,16,.08,.16)],path);
  assert.deepEqual(continuous.steps,[]);
  near(continuous.projected.clearance[1].marginM,.3);
});

test("projected GPS retains plan breaks and distinguishes one shared surface from a pair",()=>{
  const shared=ribbon("shared",0,16,0,1.6);
  const bend={x:1,y:9,z:5};
  const route=[path[0],bend,path[1]];
  assert.throws(()=>connectorProfile([shared],route),/distinct/);
  const {points}=sharedRibbonProfile(shared,route);
  assert.ok(points.some(p=>p.x===1 && p.z===5));
  for (const p of points) near(p.y,p.z*.1);
  assert.equal(bend.y,9);
  assert.throws(()=>sharedRibbonProfile(ribbon("short",0,12,0,1),route),/Unsupported/);
  const {points:valley}=connectorProfile([ribbon("fall",0,12,1.2,0),ribbon("rise",4,16,0,2.4)],path);
  assert.ok(valley.some(p=>Math.abs(p.z-20/3)<1e-8 && Math.abs(p.y-8/15)<1e-8));
});

test("a synthetic crest spans the middle ribbon without borrowing height from a GPS vertex",()=>{
  const strips=[ribbon("in",0,7,0,1.4),ribbon("middle",7,9,1.4,1.4),ribbon("out",9,16,1.4,0)];
  const plan=[{x:0,z:0},{x:0,y:90,z:8},{x:0,z:16}];
  const {points,spans,clearance}=twoTurnProfile(strips,plan);
  assert.deepEqual([...new Set(spans.map(s=>s.owner))],["in","middle","out"]);
  assert.ok(points.some(p=>p.z===8 && Math.abs(p.y-1.4)<1e-6));
  near(spans[0].grade,.2);
  near(spans.at(-1).grade,-.2);
  assert.ok(clearance[1].marginM<0);
  assert.equal(plan[1].y,90);
});

test("three owners must contribute and ambiguous overlaps cannot hide a gap or a step",()=>{
  const a=ribbon("a",0,6,0,0), b=ribbon("b",6,10,0,0), c=ribbon("c",10,16,0,0);
  assert.throws(()=>twoTurnProfile([a,a,c],path),/distinct/);
  assert.throws(()=>twoTurnProfile([a,ribbon("b",6.002,10,0,0),c],path),/Unsupported/);
  assert.throws(()=>twoTurnProfile([a,ribbon("b",6,10,0,.1),c],path),/step/);
  assert.throws(()=>twoTurnProfile([a,b,ribbon("c",5,16,.2,.2)],path),/Unused middle/);
  assert.throws(()=>twoTurnProfile([a,ribbon("b",1,3,0,0),ribbon("c",6,16,0,0)],path),/Unused middle/);
  assert.throws(()=>twoTurnProfile([a,ribbon("b",4,10,0,0),ribbon("c",5,16,0,0)],path),/triple/);
});
