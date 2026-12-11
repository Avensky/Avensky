import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {measureRailTraces} from "../scripts/905-driven-rails.mjs";
const box=(id,x)=>({id,solid:true,yaw:0,size:[1,1,1],position:[x,0,0],
  parts:[{shape:"box",position:[0,0,0],size:[1,1,1]}]});
test("server collider poses preserve rotation and elevation when measuring signed rail separation",async()=>{
  await RAPIER.init();
  const objects=[box("remote",12),box("near",0)];
  const measure=(poses)=>measureRailTraces(objects,[{half:[.5,.5,1.5],poses}])[0];
  const poses=[[1.75,0,0,0,0,0,1],[1.75,0,0,0,Math.SQRT1_2,0,Math.SQRT1_2]];
  const clear=measure([poses[0]]);
  assert.equal(clear.contactTicks,0);
  assert.ok(Math.abs(clear.minimum.distanceM-.75)<.001);
  const rotated=measure(poses);
  assert.deepEqual([rotated.contactTicks,rotated.minimum.id,rotated.minimum.tick],[1,"near",2]);
  assert.ok(Math.abs(rotated.minimum.distanceM+.25)<.001);
  const high=measure([[0,5,0,0,0,0,1]]);
  assert.ok(Math.abs(high.minimum.distanceM-4)<.001);
  assert.throws(()=>measure([[1,0,0,0,0,0,0]]));
});

test("between-tick translation and rotation can cross a rail with both endpoint poses clear",async()=>{
  await RAPIER.init();
  const run=(objects,poses)=>measureRailTraces(objects,[{half:[.15,.2,2],poses}])[0];
  const left=[-3,0,0,0,0,0,1],right=[3,0,0,0,0,0,1];
  const crossing=run([box("median",0)],[left,right]);
  assert.equal(crossing.contactTicks,0);
  assert.deepEqual(crossing.intervals.firstConcern,{fromTick:1,toTick:2,kind:"overlap",rail:"median",fraction:.5});
  // The wide crossing hits at a quarter tick and clears again before halfway.
  const early=run([box("early",-3)],[[-6,0,0,0,0,0,1],[6,0,0,0,0,0,1]]);
  assert.equal(early.contactTicks,0);
  assert.equal(early.intervals.firstConcern.fraction,.25);
  const alongside=run([box("parallel",1.5)],[[0,0,-4,0,0,0,1],[0,0,4,0,0,0,1]]);
  assert.equal(alongside.intervals.clear,1);
  assert.ok(alongside.intervals.minCertifiedM>0 && alongside.intervals.minCertifiedM<.85);
  const s=Math.sin(Math.PI/8),c=Math.cos(Math.PI/8);
  const rotation=run([box("end",1.9)],[[0,0,0,0,s,0,c],[0,0,0,0,c,0,s]]);
  assert.equal(rotation.contactTicks,0);
  assert.equal(rotation.intervals.overlap,1);
  const equivalent=run([box("median",0)],[right,[3,0,0,0,0,0,-1]]);
  assert.equal(equivalent.intervals.clear,1);
  assert.equal(equivalent.intervals.firstConcern,null);
  assert.ok(Math.abs(equivalent.intervals.minCertifiedM-(equivalent.minimum.distanceM-.001))<1e-6);
  const grazing=run([box("median",0)],[[.6505,0,0,0,0,0,1],[.6505,0,0,0,0,0,1]]);
  assert.equal(grazing.intervals.unresolved,1);
});

test("the controlling clear interval identifies the limiting sample and subdivision",async()=>{
  await RAPIER.init();
  const pose=z=>[0,0,z,0,0,0,1];
  const measure=poses=>measureRailTraces([box("foot",1.5)],[{half:[.15,.2,2],poses}])[0];
  assert.equal(measure([pose(-4)]).intervals.controllingClearInterval,null);
  const toward=measure([[0,0,0,0,0,0,1],[.2,0,0,0,0,0,1]]).intervals.controllingClearInterval;
  assert.equal(toward.sample.fraction,1);
  assert.ok(Math.abs(toward.sample.distanceM-.65)<.001);
  const {intervals}=measure([pose(-4),pose(-4),pose(4)]);
  const witness=intervals.controllingClearInterval;
  assert.deepEqual([witness.fromTick,witness.toTick],[2,3]);
  const [start,end]=witness.fractionRange;
  assert.ok(start>=0 && end<=1 && end-start<1);
  assert.ok([start,end].includes(witness.sample.fraction));
  assert.equal(witness.sample.rail,"foot");
  assert.equal(witness.lowerM,intervals.minCertifiedM);
  assert.ok(Math.abs(witness.sample.distanceM-witness.movementAllowanceM-.001-witness.lowerM)<1e-9);
});

test("refinement brackets the interior minimum and reports unattained precision",async()=>{
  await RAPIER.init();
  const trace={half:[.5,.5,.5],poses:[[-2,1.1,0,0,0,0,1],[2,1.1,0,0,0,0,1]]};
  const measure=tol=>measureRailTraces([box("foot",0)],[trace],{clearanceToleranceM:tol})[0];
  const {minimum,intervals}=measure(.012);
  const bracket=intervals.minimumClearance;
  assert.ok(minimum.distanceM>1);
  assert.ok(bracket.lowerM<=.10001 && bracket.upperM>=.09999);
  assert.ok(bracket.upperM-bracket.lowerM<=.012 && bracket.withinTolerance);
  assert.equal(measure(.0001).intervals.minimumClearance.withinTolerance,false);
});
