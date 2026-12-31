import test from "node:test";
import assert from "node:assert/strict";
import plan from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import { palmGarden } from "../src/world/palmGarden.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { bayColors } from "../src/world/bayColors.ts";

// A small stand-in also exercises the generator on branches with the older
// crossing catalog. In the installed layout always use the game controls.
const layout = plan.stations ? plan : {
  stations: [[6935,11,14660,14645,14668,0,0,.015],
    [7015.635,11.5,14660,14647.5,14671.5,0,0,.015],
    [7238,8,14660,14647.5,14671.5,0,0,.015]],
  bike: [[6935,10.9,14670.5],[6975,9.5,14679],[7015.635,11.36,14673.5],
    [7128,10,14673.5],[7238,7.86,14673.5]],
};
function sample(rows,x,c) {
  let i=1;
  while (i<rows.length-1 && rows[i][0]<x) ++i;
  const a=rows[i-1], b=rows[i];
  return a[c]+(b[c]-a[c])*(x-a[0])/(b[0]-a[0]);
}

test("Palm landscaping keeps the approaches clear and follows both trail edges", t => {
  const layers = palmGarden(layout);
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const ids = new Set(layers.map(l=>l.layer));
  assert.equal(ids.size,layers.length);
  for (const id of [10,12,13,18,20,22]) assert.ok(ids.has(id));
  const edges = new Set();
  for (const {geometry,layer} of layers) {
    assert.ok(bayColors[layer-7] !== undefined);
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    const p=geometry.getAttribute("position"), n=geometry.getAttribute("normal");
    for (let i=0; i<p.count; ++i) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      assert.ok(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))>.99);
      if (layout.low && x>=6780 && x<=6900) {
        assert.ok(Math.abs(z-sample(layout.low,x,2)) >= sample(layout.low,x,3)-.003);
        assert.ok(z>=sample(layout.stations,x,4)-.003);
        continue;
      }
      assert.ok(z<=sample(layout.stations,x,3)+.003 || z>=sample(layout.stations,x,4)-.003);
      // Match the packed vertex at the first station.
      if (x<Math.fround(layout.bike[0][0])) continue;
      const d=z-sample(layout.bike,x,2);
      if (y<sample(layout.bike,x,1)+3 && ![7,10,16,17,20].includes(layer)) assert.ok(Math.abs(d)>=1.49);
      if ((layer===10 || layer===20) && Math.abs(Math.abs(d)-1.5)<.003 &&
          Math.abs(y-sample(layout.bike,x,1))<.003) {
        edges.add(Math.round(x*10)+"/"+Math.sign(d));
      }
    }
  }
  for (const [x] of layout.bike) for (const side of [-1,1]) {
    assert.ok(edges.has(Math.round(x*10)+"/"+side), `missing bike edge ${side} at ${x}`);
  }
});

test("The extended grove and opposite bank seat the palms outside the approach trail",t=>{
  const layers=palmGarden();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const soil=[];
  for(const {geometry,layer} of layers) if([7,10,17].includes(layer)) {
    const v=geometry.getAttribute("position").array;
    for(let i=0;i<v.length;i+=9)
      soil.push([v.subarray(i,i+3),v.subarray(i+3,i+6),v.subarray(i+6,i+9)]);
  }
  let north=0,south=0;
  for(const {x,y,z,radius,kind} of plantPlacements(layers)) {
    if(x<6890 || x>=cycle.rejoin[1]) continue;
    if(z<sample(plan.stations,x,3)) {
      assert.ok(z+radius<sample(plan.stations,x,3));
      if(kind==="palm") north++;
    } else {
      assert.ok(x+radius<cycle.crossing[0],"blocked crossing at "+x);
      assert.ok(z-radius>sample(cycle.route,x+radius,2)+1.5,"blocked trail at "+x);
      if(kind==="palm") south++;
    }
    if(kind==="palm") assert.ok(Math.abs(elevation(soil,x,z)-y)<.003,"unseated palm at "+x);
  }
  assert.ok(north>=3 && south>=4);
});

test("A crossing catalog without a bike profile has no new scenery",()=>{
  assert.deepEqual(palmGarden({}),[]);
});
