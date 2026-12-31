import assert from "node:assert/strict";
import test from "node:test";
import rainbow from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import { westSection } from "../src/world/palmWestSurface.ts";
import { forkApproach } from "../src/worldBuilder/roads/palmFork.ts";
import { strandEntry } from "../src/worldBuilder/roads/strandEntry.ts";

const guides=[strandEntry(0),strandEntry(1)];
const nearest=(path,x,z)=>Math.min(...path.map(([u,,v])=>Math.hypot(x-u,z-v)));

test("Both Strand guides stay in Palm's through lanes past the beach turn and clear the bike lane",()=>{
  for(const [lane,guide] of guides.entries()) {
    assert.equal(guide[0][0],4548);
    for(const [x,y,z] of guide) {
      if(x<rainbow.edge[0][0])break;
      const row=westSection(x), choice=forkApproach(row).lanes[lane];
      assert.notEqual(choice.move,"beach");
      assert.ok(Math.abs(z-choice.center)<.2);
      assert.ok(Math.abs(y-(row[1]-Math.abs(z-row[2])*row[7]))<.05);
    }
    for(const [x,,z] of rainbow.edge) {
      // Keep the outer wheels clear of the 1.8 m cycle lane even where
      // the shoulder narrows around Rainbow. The inside lane stays parallel.
      assert.ok(nearest(guide,x,z)>1.8+.9+3.35*lane);
    }
  }
  for(const [x,,z] of guides[1]) {
    const separation=nearest(guides[0],x,z);
    assert.ok(separation>3.1 && separation<4.2);
  }
});

test("The Strand bend reaches the divided northbound deck on a continuous grade and tangent",()=>{
  for(const [lane,guide] of guides.entries()) {
    let heading=Math.PI, length=0;
    for(let i=1;i<guide.length;i++) {
      const [x,y,z]=guide[i], [u,h,v]=guide[i-1];
      const d=Math.hypot(x-u,z-v), angle=Math.atan2(z-v,x-u);
      assert.ok(d>1.9 && d<=2.001);
      assert.ok(Math.abs(y-h)<.02*d);
      assert.ok(Math.cos(angle-heading)>.999);
      if(z<14280)assert.ok(z<v);
      heading=angle;
      length+=d;
    }
    assert.ok(length>1390 && length<1410);
    const [x,y,z]=guide.at(-1);
    assert.equal(z,13700);
    assert.ok(Math.abs(x-(3773.94-3.35*lane))<.01);
    assert.ok(Math.abs(y-(1.34+.05*lane))<.001);
    assert.ok(Math.abs(1/Math.tan(heading)-.08105)<.0001);
  }
});
