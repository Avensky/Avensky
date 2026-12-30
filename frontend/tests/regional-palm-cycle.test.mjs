import assert from "node:assert/strict";
import test from "node:test";
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import roads from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { samplePalm } from "../src/world/palmAvenue.ts";
import { bikeClearance, bikePaving, buildPalmCycle } from "../src/worldBuilder/roads/palmCycle.ts";
import { palmGarden } from "../src/world/palmGarden.ts";
import { palmNorthGarden } from "../src/world/palmNorthGarden.ts";
import { palmSignals } from "../src/world/palmSignals.ts";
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
  assert.deepEqual(buildPalmCycle(roads),cycle);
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
    if (x>=6760 && x<6870) assert.ok(z-1.5>l+w);
    for (const offset of [-1.49,-.75,0,.75,1.49]) {
      const v=z+offset, path=surface(x,v);
      const onPalm=x<6760 && v<=south;
      const onSlip=x>=6760 && Math.abs(v-l)<=w;
      if (onPalm || onSlip) {
        assert.equal(path,undefined);
        assert.ok(Math.abs(y-(onPalm?palm:low))<.001);
        if (onSlip) {
          assert.ok(!under && x>=6870 && x<=6881);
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
  let crossing=0, panel=0;
  for(let i=0; i<green.count; ++i) {
    const x=green.getX(i), [,y,z]=samplePalm(cycle.route,x);
    if(x>=6870 && x<=6881) {
      crossing++;
      assert.ok(Math.abs(green.getY(i)-samplePalm(roads.low,x)[1]-.054)<.001);
    } else {
      panel++;
      assert.ok(x>=6910 && x<=6919 && Math.abs(green.getY(i)-y-.054)<.001);
    }
    assert.ok(Math.abs(green.getZ(i)-z)<1.37);
  }
  assert.ok(crossing>=36 && panel>=12);
});

test("The curb at the rejoin shares its exact edge grade for 19 metres",()=>{
  const verge=roads.stations.map(([x,y,c,,s,,,fall])=>[x,y-(s-c)*fall,s]);
  assert.deepEqual(cycle.rejoin,[6910,6929]);
  for(let x=6910;x<=6929;x+=.125) {
    const [,h,c]=samplePalm(verge,x);
    const [,y,z]=samplePalm(cycle.route,x);
    assert.ok(Math.abs(z-1.5-c)<.001 && Math.abs(h-y)<.001);
    assert.ok(Math.abs(surface(x,c)-h)<.001);
  }
});

test("The full underpass clears the slab and fascia, including partial entry",()=>{
  const gap=bikeClearance(cycle.route,3,roads.flyover,1.2,.324);
  assert.ok(Number.isFinite(gap) && gap>3.1);
  // Both endpoints miss this ribbon. The low entrance at x=2 is limiting.
  assert.equal(bikeClearance([[0,0,0],[10,0,0]],3,[[0,4,5,1],[10,9,-5,1]],1,.5),4);
  const low=roads.flyover.map(([x,y,z,w])=>[x,y-.6,z,w]);
  assert.throws(()=>buildPalmCycle({...roads,flyover:low}),/clearance/);
  assert.throws(()=>bikePaving([[1,0,0],[0,0,0]],3,()=>[]),/stations/);
});

test("Grove, hill planting and signal hardware clear the rider from split to rejoin",t=>{
  const layers=[...palmGarden(),...palmNorthGarden(),...palmSignals()];
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  for(const {geometry} of layers) {
    const p=geometry.getAttribute("position");
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i);
      if(x<6735 || x>=Math.fround(6935.635)) continue;
      const [,y,z]=samplePalm(cycle.route,x);
      if(Math.abs(p.getZ(i)-z)>=1.499) continue;
      const d=p.getY(i)-y;
      assert.ok(d<=.001 || d>3,"path obstruction at "+[x,p.getY(i),p.getZ(i)]);
    }
  }
});
