import assert from "node:assert/strict";
import test from "node:test";
import { tangentArc } from "../scripts/905-departure.mjs";

const approach=[{x:-12,z:0},{x:-1,z:0}];
test("directed fillets meet both offset lane ends on a constant radius in either turn direction",()=>{
  for (const sign of [1,-1]) {
    const next=[{x:0,z:2*sign},{x:0,z:11*sign}];
    const arc=tangentArc(approach,next,6);
    assert.equal(arc.length,91);
    assert.ok(Math.abs(arc[0].x+6)<1e-10 && arc[0].z===0);
    assert.ok(Math.abs(arc.at(-1).z-6*sign)<1e-10 && arc.at(-1).x===0);
    for (const [i,{x,z}] of arc.entries()) {
      assert.ok(Math.abs(Math.hypot(x+6,z-6*sign)-6)<1e-10);
      if (i) assert.ok(x>arc[i-1].x && sign*(z-arc[i-1].z)>0);
    }
  }
});

test("a turn cannot borrow length beyond either lane or double back on a tangent",()=>{
  const next=[{x:0,z:2},{x:0,z:11}];
  for (const r of [NaN,Infinity,-1,0,.5,1.5,11,13])
    assert.throws(()=>tangentArc(approach,next,r),/departure|lane/);
  for (const lane of [approach,approach.toReversed(),[next[0],next[0]]])
    assert.throws(()=>tangentArc(approach,lane,5),/tangents/);
});
