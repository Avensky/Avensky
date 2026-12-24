import assert from "node:assert/strict";
import test from "node:test";
import { barrierReview, blockedSpan } from "../scripts/905-barrier-screen.mjs";

const run={key:"synthetic",start:[0,3,0],end:[10,3,0],widthM:.4};
const box=(x,z)=>[{x:x-1,z:z-1},{x:x+1,z:z-1},{x:x+1,z:z+1},{x:x-1,z:z+1}];

test("a rail can cross the body between all four corners and hit at either finite end",()=>{
  assert.deepEqual(blockedSpan(run,[box(3,0)]),{fromM:2,toM:4});
  assert.deepEqual(blockedSpan({...run,start:run.end,end:run.start},[box(3,0)]),{fromM:6,toM:8});
  assert.deepEqual(blockedSpan(run,[box(-.5,0)]),{fromM:0,toM:.5});
  assert.deepEqual(blockedSpan(run,[box(11,0)]),{fromM:10,toM:10});
  assert.equal(blockedSpan(run,[box(12,0)]),null);
  assert.equal(blockedSpan(run,[box(3,1.21)]),null);
});

test("a conservative motion bound catches a between-sample crossing and leaves distant runs clear",()=>{
  const boxes=[box(3,-1.25),box(3,1.25)];
  const {runs:[hit,clear],padM}=barrierReview([run,{...run,start:[0,3,9],end:[10,3,9]}],boxes,2.5,2,2);
  assert.equal(padM,2.5);
  assert.equal(hit.sampled,null);
  assert.deepEqual(hit.exclude,{fromM:0,toM:6.5});
  assert.equal(clear.exclude,null);
});

test("invalid runs and chassis fail closed",()=>{
  assert.throws(()=>blockedSpan({...run,end:run.start},[box(2,0)]),/Invalid/);
  assert.throws(()=>blockedSpan(run,[box(NaN,0)]),/Invalid/);
  assert.throws(()=>blockedSpan(run,[]),/Invalid/);
  assert.throws(()=>blockedSpan(run,[box(2,0)],-1),/Invalid/);
});
