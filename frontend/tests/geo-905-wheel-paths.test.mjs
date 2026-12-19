import assert from "node:assert/strict";
import test from "node:test";
import { chassisPaths, sweepAxles, wheelPaths } from "../scripts/905-wheel-paths.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
const straight=[{x:0,z:0},{x:10,z:0}];

test("the rear starts at the approach and follows an analytical quarter turn in either direction",()=>{
  const line=sweepAxles(straight,2);
  near(line.poses[0].rear.x,0);
  near(line.poses.at(-1).rear.x,8);
  near(line.maxOfftrackM,0);
  near(line.peakSteerDeg,0);
  for (const sign of [-1,1]) {
    const end={x:10,z:5*sign};
    const turn=sweepAxles([...straight,end],2,.37);
    const split=sweepAxles([...straight,{x:10,z:sign},end],2,.1);
    near(turn.peakSteerDeg,90);
    const last=turn.poses.at(-1);
    near(last.yaw,sign*(Math.PI/2-2*Math.atan(Math.exp(-5/2))));
    near(last.rear.x,split.poses.at(-1).rear.x);
    near(last.rear.z,split.poses.at(-1).rear.z);
    for (const {front,rear} of turn.poses) near(Math.hypot(front.x-rear.x,front.z-rear.z),2);
  }
});

test("axle sweep rejects unsupported approach lengths and invalid dimensions",()=>{
  for (const n of [0,-1,NaN,Infinity]) {
    assert.throws(()=>sweepAxles(straight,n),/inputs/);
    assert.throws(()=>sweepAxles(straight,2,n),/inputs/);
    assert.throws(()=>wheelPaths([],straight,2,n),/width/);
  }
  assert.throws(()=>sweepAxles(straight,11),/chord/);
  assert.throws(()=>sweepAxles([...straight,straight[1]],2),/chord/);
  assert.throws(()=>sweepAxles(straight,2,1e-9),/budget/);
});

// Synthetic, straight two-column pavement. Neither discontinuity lies on a sample.
function strip(id,start,end,y=0) {
  return {id,solid:true,piece:"terrain-grid",position:[0,y,8],size:[4,4,16],yaw:0,
    terrain:{columns:2,surface:"firm",traffic:"two-way",
      points:[start,end].flatMap(z=>[-.5,.5].map(x=>[x,0,(z-8)/16]))}};
}
test("each wheel detects a sub-sample gap separately from a vertical seam",()=>{
  const path=[{x:0,z:0},{x:0,z:16}];
  const inspect=out=>wheelPaths([strip("in",0,5.01),out],path,2,1.7,1).wheels;
  const gap=inspect(strip("out",5.02,16)), step=inspect(strip("out",5.01,16,.04));
  assert.deepEqual(gap.map(w=>[w.axle,w.lateral]),[["front",-.85],["front",.85],["rear",-.85],["rear",.85]]);
  for (const wheel of gap) {
    assert.equal(wheel.steps.length,0);
    assert.equal(wheel.gaps.length,1);
    near(wheel.gaps[0].lengthM,.01);
  }
  for (const wheel of step) {
    assert.equal(wheel.gaps.length,0);
    assert.equal(wheel.steps.length,1);
    near(wheel.steps[0].riseM,.04);
  }
});

test("the front bumper extends past the guided axle and the rear starts on the approach",()=>{
  const path=[{x:0,z:0},{x:0,z:16}];
  const road=strip("road",0,16.8);
  const [car,pickup]=chassisPaths([road],path);
  assert.ok(car.supported);
  assert.equal(pickup.supported,false);
  for (const corner of pickup.corners) {
    if (corner.end<0) assert.deepEqual(corner.gaps,[]);
    else near(corner.gaps.reduce((sum,g)=>sum+g.lengthM,0),2.934-2.0058-.8);
  }
  near(sweepAxles(path,2.6,.1,.9).poses[0].rear.z,.9);
  assert.throws(()=>sweepAxles(path,2,.1,-1),/inputs/);
});

test("a narrower road loses both pickup sides while retaining the car",()=>{
  const road=strip("road",0,18);
  road.size[0]=2;
  const [car,pickup]=chassisPaths([road],[{x:0,z:0},{x:0,z:16}]);
  assert.ok(car.supported);
  assert.ok(pickup.corners.every(c=>c.gaps.length>0));
});
