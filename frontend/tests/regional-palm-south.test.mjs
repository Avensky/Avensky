import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import cycle from "../../avenlab-server/src/world/palmCycle.json" with {type:"json"};
import {gradePalmSouth,southRampFill} from "../src/worldBuilder/roads/palmSouth.ts";
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";

test("The southbound entrance crests at the bike crossing and descends through the right bend",()=>{
  const {low,lowJoin}=plan;
  assert.deepEqual(gradePalmSouth(low,lowJoin),{low,lowJoin});
  const path=[...low,...lowJoin.slice(1).filter(r=>r[2]<=14820)];
  const top=path.reduce((a,b)=>a[1]>b[1]?a:b);
  const [start,end]=cycle.crossing;
  assert.ok(start<top[0] && top[0]<end);
  // Compare the two rises from the same approach west of the fork.
  const base=samplePalm(plan.stations,6580)[1];
  const high=Math.max(...north.span.map(r=>r[1]));
  const fraction=(top[1]-base)/(high-base);
  assert.ok(fraction>.4 && fraction<.55);
  assert.ok(samplePalm(plan.flyover,end)[1]>samplePalm(plan.flyover,start)[1]);
  for(let i=1;i<path.length;++i) {
    const [x,y,z]=path[i-1], [u,v,w]=path[i];
    const slope=(v-y)/Math.hypot(u-x,w-z);
    assert.ok(Math.abs(slope)<.06);
    assert.ok(x<top[0]?slope>0:slope<0);
    if(x>=top[0]) assert.ok(w>z && u>x);
  }
});

test("The former high embankment stays below both tire tracks through the cut",()=>{
  const fill=southRampFill(plan.low,plan.lowJoin,plan.south);
  const start=plan.banks.findIndex(t=>JSON.stringify(t)===JSON.stringify(fill[0]));
  assert.deepEqual(plan.banks.slice(start,start+fill.length),fill);
  for(const [a,b,c] of fill) {
    assert.ok((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0);
  }
  const section=[...plan.low.map(([x,y,z,r])=>[x,y,z,0,r]),...plan.lowJoin.slice(1)];
  for(let i=1;i<section.length;++i) {
    const a=section[i-1], b=section[i];
    if(a[0]<6860 || b[2]>14780) continue;
    for(let k=0;k<=10;k++) for(const d of [-.85,.85]) {
      const [x,y,z,dx,dz]=a.map((n,j)=>n+(b[j]-n)*k/10);
      const side=d/Math.hypot(dx,dz);
      const h=elevation(plan.banks,x+side*dx,z+side*dz);
      assert.ok(h<y-.24 && h>y-.65,"ramp fill at "+[x,z,y,h]);
    }
  }
});
