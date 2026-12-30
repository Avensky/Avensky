import assert from "node:assert/strict";
import test from "node:test";
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import north from "../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import roads from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { avenueLanes, samplePalm } from "../src/world/palmAvenue.ts";
import { bikeDeck, bikeClearance, bikePaving, buildPalmCycle } from "../src/worldBuilder/roads/palmCycle.ts";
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
  assert.deepEqual(cycle.crossing,[6950,6961]);
  const [pier,axis]=roads.approachPiers[0];
  const deck=bikeDeck(roads.flyover);
  const [,,slip]=samplePalm(roads.low,pier);
  const [,,trail]=samplePalm(route,pier);
  assert.ok(trail>axis && Math.abs(trail-slip)<3.15,"cross at the first exposed pier");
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
    const [,high,h,r]=samplePalm(deck,x);
    if(x>=6760 && x<6950) assert.ok(Math.abs(z-l-w-2)<.001,"must follow the outer shoulder up to the crossing");
    const half=samplePalm(cycle.widths,x)[1];
    assert.ok(half>=1.5 && half<=2.4);
    assert.ok(Math.hypot(x-pier,Math.max(0,Math.abs(z-axis)-half))>1.32,"pier collision");
    for (const offset of [.01-half,-.75,0,.75,half-.01]) {
      const v=z+offset, path=surface(x,v);
      const onPalm=x<6760 && v<=south;
      const onSlip=x>=6760 && Math.abs(v-l)<=w;
      if (onPalm || onSlip) {
        assert.equal(path,undefined);
        assert.ok(Math.abs(y-(onPalm?palm:low))<.001);
        if (onSlip) {
          assert.ok(!under && x>=6950 && x<=6961);
          crossed=true;
        }
      } else assert.ok(Math.abs(path-y)<.001,"missing path at "+[x,v]);
      if (x>=6760 && Math.abs(v-h)<=r) {
        assert.ok(crossed && x>pier && x>6961 && high-1.2-y>6);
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
  const walk=[],asphalt=[];
  for(const face of cycle.paving) {
    const [a,b,c]=face.map(p=>p.map(Math.fround));
    assert.ok((b[2]-a[2])*(c[0]-a[0])-(c[2]-a[2])*(b[0]-a[0])>0);
    const middle=(a[0]+b[0]+c[0])/3;
    (middle>=6961 && middle<6989 ? walk : asphalt).push(...face.flat());
  }
  assert.ok(walk.length>0);
  assert.deepEqual(positions(2).array,new Float32Array(asphalt));
  // Concrete side faces are appended after the native walk.
  assert.deepEqual(positions(7).array.slice(0,walk.length),new Float32Array(walk));
  const green=positions(18), white=positions(17);
  assert.ok(white.count>0 && white.array.every(Number.isFinite));
  let crossing=0, panel=0, entry=0;
  for(let i=0; i<green.count; ++i) {
    const x=green.getX(i), [,y,z]=samplePalm(cycle.route,x);
    if(x<=6950) {
      entry++;
      const [,h,r,w]=samplePalm(roads.low,x);
      assert.ok(x>=6930 && green.getZ(i)>r+w);
      assert.ok(Math.abs(green.getY(i)-h-.054)<.001);
    } else if(x<=6961) {
      crossing++;
      assert.ok(Math.abs(green.getY(i)-samplePalm(roads.low,x)[1]-.054)<.001);
    } else {
      panel++;
      assert.ok(x>=6989 && x<=6995.635 && Math.abs(green.getY(i)-y-.054)<.001);
    }
    assert.ok(Math.abs(green.getZ(i)-z)<1.37);
  }
  assert.ok(entry>=12 && crossing>=36 && panel>=12);
});

test("The bike buffer stays paved outside the fourth lane and its southbound branch",t=>{
  const layers=palmCycle();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const white=layers.find(l=>l.layer===17).geometry.getAttribute("position");
  const [entry]=cycle.route[0], [fork]=roads.low[0];
  const [, ,z]=cycle.route[0];
  assert.equal(samplePalm(roads.stations,entry)[4]-z,1.5);
  for(const [x,y,rider] of cycle.route) {
    if(x>6950) break;
    const [, ,c,w]=samplePalm(roads.low,x);
    const lane=x<fork ? avenueLanes(x).eb.at(-1).hi : c+1.825;
    assert.ok(rider-lane>=1.419, "bike enters motor lane before crossing at "+x);
    // All three painted edges must remain on the outside of motor traffic.
    const marks=[];
    for(let i=0;i<white.count;i++) {
      if(white.getX(i)===x && Math.abs(white.getY(i)-y-.058)<.001)
        marks.push(white.getZ(i));
    }
    assert.ok(marks.length>=9 && Math.min(...marks)>lane-.07 && Math.max(...marks)>rider+1.47);
    if(x>=fork) {
      for(const d of [-.5,.08]) assert.ok(marks.some(m=>Math.abs(m-(c+w+d-.06))<.002));
      for(let v=c+w+.01;v<rider+1.5;v+=.125)
        assert.ok(Math.abs(surface(x,v)-y)<.001,"unpaved buffer at "+[x,v]);
    }
  }
  const teeth=[];
  for(let i=0;i<white.count;i+=3) {
    if(Math.abs(white.getX(i)-6944.28)>.001) continue;
    const [,y,z]=samplePalm(roads.low,white.getX(i));
    assert.ok(Math.abs(white.getY(i)-y-.05)<.001 && white.getX(i+1)===6945 && white.getX(i+2)===6945);
    teeth.push(white.getZ(i)-z);
  }
  assert.equal(teeth.length,4);
  assert.ok(Math.min(...teeth)<-1.34 && Math.max(...teeth)>1.34);
  for(const layer of [8,15,16,22]) {
    const p=layers.find(l=>l.layer===layer).geometry.getAttribute("position");
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i), z=p.getZ(i), [, ,r,w]=samplePalm(roads.low,x);
      assert.ok(Math.abs(z-r)>w && Math.abs(z-samplePalm(cycle.route,x)[2])>1.5);
    }
  }
});

test("The separated walk holds its width through the turn and lands directly on Palm",()=>{
  const verge=roads.stations.map(([x,y,c,,s,,,fall])=>[x,y-(s-c)*fall,s]);
  assert.deepEqual(cycle.rejoin,[6989,6995.635]);
  assert.deepEqual(cycle.widths[0],[6961,1.5]);
  assert.deepEqual(cycle.widths.at(-1),[6989,1.5]);
  for(let i=1;i<cycle.widths.length;i++) {
    const [a,r]=cycle.widths[i-1], [b,s]=cycle.widths[i];
    const dz=samplePalm(cycle.route,b)[2]-samplePalm(cycle.route,a)[2];
    assert.ok(2*Math.min(r,s)/Math.hypot(1,dz/(b-a))>2.1,"pinched walk at "+a);
  }
  const [join,clear]=cycle.rejoin;
  for(let i=0;i<=54;i++) {
    const x=join+(clear-join)*i/54;
    const [,h,c]=samplePalm(verge,x);
    const [,y,z]=samplePalm(cycle.route,x);
    assert.ok(z-1.5-c>=-.001 && z-1.5-c<=.201);
    assert.ok(Math.abs(surface(x,c)-h)<.001,"curb lip at "+x);
    assert.ok(Math.abs(surface(x,z-1.5)-y)<.001,"trail lip at "+x);
    assert.ok(Number.isFinite(surface(x,(z-1.5+c)/2)),"apron gap at "+x);
  }
});

test("The full underpass clears the slab and fascia, including partial entry",()=>{
  const gap=bikeClearance(cycle.route,3,bikeDeck(roads.flyover),1.2,.324,cycle.widths);
  assert.ok(Number.isFinite(gap) && gap>6);
  // Both endpoints miss this ribbon. The low entrance at x=2 is limiting.
  assert.equal(bikeClearance([[0,0,0],[10,0,0]],3,[[0,4,5,1],[10,9,-5,1]],1,.5),4);
  const low=north.span.map(([x,y,...rest])=>[x,y-(gap-2.99),...rest]);
  assert.throws(()=>buildPalmCycle(roads,low),/clearance/);
  assert.throws(()=>bikePaving([[1,0,0],[0,0,0]],3,()=>[]),/stations/);
});

test("Grove, hill planting and signal hardware clear the rider from split to rejoin",t=>{
  const layers=[...palmGarden(),...palmNorthGarden(),...palmSignals()];
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  for(const {geometry} of layers) {
    const p=geometry.getAttribute("position");
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i);
      if(x<6735 || x>=Math.fround(6995.635)) continue;
      const [,y,z]=samplePalm(cycle.route,x);
      if(Math.abs(p.getZ(i)-z)>=samplePalm(cycle.widths,x)[1]-.001) continue;
      const d=p.getY(i)-y;
      assert.ok(d<=.001 || d>3,"path obstruction at "+[x,p.getY(i),p.getZ(i)]);
    }
  }
});
