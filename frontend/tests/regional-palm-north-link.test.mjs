import assert from "node:assert/strict";
import test from "node:test";
import palm from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import paint from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import {elevation} from "../src/world/palmNorthGarden.ts";
import {exit4KeyAt} from "../src/world/palmExit4Surface.ts";

const {northToPalm,coronadoLoopNorth,outerToNorth}=exit.routes;
const distance=([x,,z],[a,,b])=>Math.hypot(x-a,z-b);

test("Both entrances feed the same right lane and reach the existing Palm exit",()=>{
  assert.deepEqual(outerToNorth.at(-1),coronadoLoopNorth.at(-1));
  const path=[coronadoLoopNorth.at(-1),...northToPalm,...north.routes.diverge];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],len=distance(a,b);
    assert.ok(len>0 && len<22 && b[2]<a[2]);
    assert.ok(Math.abs(a[1]-b[1])<.006*len || b[2]<15070);
  }
  assert.deepEqual(north.routes.diverge.at(-1),north.routes.left[0]);
  const [z,x,y]=palm.north.at(-1);
  assert.deepEqual(northToPalm.at(-1),[x+5.475,y,z]);
  for(const d of [-8.95,8.95])assert.ok(exit.road.flat().some(([u,h,v])=>u===x+d && h===y && v===z));
  for(const d of [-7.3,7.3]) {
    const line=paint.paint.filter(([l])=>l===(d<0?4:3)).map(f=>f.slice(1));
    assert.ok(elevation(line,x+d,z+.01)>y);
  }
});

test("The four lanes stay separated from southbound traffic through the bend",()=>{
  const local=faces=>faces.filter(t=>t.every(([,y,z])=>y<6 && z>15045 && z<15330));
  const road=local(exit.road),soil=local(exit.soil);
  for(let z=15090.25;z<15290;z+=.5) {
    const cuts=[];
    for(const tri of road)for(const [i,a] of tri.entries()){
      const b=tri[(i+1)%3];
      if((a[2]<=z)!==(b[2]<=z))cuts.push(a[0]+(b[0]-a[0])*(z-a[2])/(b[2]-a[2]));
    }
    // Two hits per internal edge. Keep intervals between unmatched edges.
    const bounds=cuts.sort((a,b)=>a-b).filter((v,i,list)=>
      !(v-list[i-1]<1e-6 || list[i+1]-v<1e-6));
    const [south,left,right]=bounds.slice(-3);
    assert.ok(left-south>1.5,"median at "+z);
    assert.ok(right-left>=17.89,"freeway width at "+z);
    for(const lane of [0,1,2,3])for(const tire of [-1,1]) {
      const x=left+(right-left)*(.5+(3.65*(lane-1.5)+tire)/17.9);
      const y=elevation(road,x,z);
      assert.ok(y>3.88 && y<4.59 && exit4KeyAt(x,z));
      assert.ok(elevation(soil,x,z)<y-.05,"bank crossing at "+[x,z]);
    }
  }
});
