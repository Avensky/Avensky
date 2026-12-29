import assert from "node:assert/strict";
import test from "node:test";
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import roads from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { samplePalm } from "../src/world/palmAvenue.ts";
import { palmCycle } from "../src/world/palmCycle.ts";

// Check the actual paved triangles, including the two narrow remnants
// where the shared crossing leaves the southbound road.
function surface(x,z) {
  for (const [a,b,c] of cycle.paving) {
    if (x<Math.min(a[0],b[0],c[0]) || x>Math.max(a[0],b[0],c[0])) continue;
    const dx=b[0]-a[0], dz=b[2]-a[2], ux=c[0]-a[0], uz=c[2]-a[2];
    const det=dx*uz-dz*ux;
    const s=((x-a[0])*uz-(z-a[2])*ux)/det, t=(dx*(z-a[2])-dz*(x-a[0]))/det;
    if (Math.min(s,t,1-s-t)>=-1e-6) return a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]);
  }
}

test("Palm's outside cycleway crosses I-5 South, passes below I-5 North and joins the bridge path",()=>{
  const route=cycle.route;
  assert.equal(route[0][0],6735);
  assert.deepEqual(route.at(-1),roads.bike[0]);
  for (let i=1; i<route.length; ++i) {
    const a=route[i-1], b=route[i];
    assert.ok(b[0]>a[0] && Math.abs(b[1]-a[1])<.055*(b[0]-a[0]));
  }
  let crossed=false, under=false;
  for (let x=6735.07; x<route.at(-1)[0]; x+=.23) {
    const [,y,z]=samplePalm(route,x);
    const [,palm,,,south]=samplePalm(roads.stations,x);
    const [,low,l,w]=samplePalm(roads.low,x);
    const [,high,h,r]=samplePalm(roads.flyover,x);
    if (x>=6760 && x<6867) assert.ok(z-1.5>l+w);
    for (const offset of [-1.49,-.75,0,.75,1.49]) {
      const v=z+offset, path=surface(x,v);
      const onPalm=x<6760 && v<=south;
      const onSlip=x>=6760 && Math.abs(v-l)<=w;
      if (onPalm || onSlip) {
        assert.equal(path,undefined);
        assert.ok(Math.abs(y-(onPalm?palm:low))<.001);
        if (onSlip) {
          assert.ok(!under && x>=6867 && x<=6877);
          crossed=true;
        }
      } else assert.ok(Math.abs(path-y)<.001,"missing path at "+[x,v]);
      if (x>=6760 && Math.abs(v-h)<=r) {
        assert.ok(crossed && high-1.2-y>3);
        under=true;
      }
    }
  }
  assert.ok(crossed && under);
});

test("The rendered path uses the native triangles and marks the crossing at ramp height",t=>{
  const layers=palmCycle();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const positions=id=>layers.find(l=>l.layer===id).geometry.getAttribute("position");
  assert.deepEqual(positions(2).array,new Float32Array(cycle.paving.flat(2)));
  for(const [a,b,c] of cycle.paving) {
    assert.ok((b[2]-a[2])*(c[0]-a[0])-(c[2]-a[2])*(b[0]-a[0])>0);
  }
  const green=positions(18), white=positions(17);
  assert.ok(white.count>0 && white.array.every(Number.isFinite));
  assert.ok(green.count>=36);
  for(let i=0; i<green.count; ++i) {
    const x=green.getX(i), [,y]=samplePalm(roads.low,x);
    assert.ok(x>=6867 && x<=6877 && Math.abs(green.getY(i)-y-.054)<.001);
  }
});
