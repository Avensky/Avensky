import assert from "node:assert/strict";
import test from "node:test";
import palm from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {crossingY,onPalmDeck} from "../src/world/palmCrossing.ts";
import {palmEarth} from "../src/world/palmSurface.ts";
import {exit4Earth,exit4KeyAt} from "../src/world/palmExit4Surface.ts";
import {coastHeight} from "../src/world/regionalRelief.ts";

const grade=(x,z,y=coastHeight(x,z))=>palmEarth(x,crossingY(x,y,z,false),z);

test("Palm's slip foundation rolls out of the cut without a step at the old page limit",()=>{
  let last=grade(7050,14895);
  assert.ok(last<2);
  for(let z=14896;z<=14927;z++) {
    const y=grade(7050,z);
    assert.ok(y>=last && y-last<.34,`south bank at ${z}`);
    assert.equal(grade(7050,z,1),1);
    last=y;
  }
  assert.equal(last,coastHeight(7050,14927));
});

test("The lower I-5 lanes and the Palm exit stay clear as they bend away from the bridge",()=>{
  for(let z=14708;z<=15090;z+=2) {
    for(const rows of [palm.north,palm.south,north.exit]) {
      if(z>rows.at(-1)[0])continue;
      const [,a,b,l,r]=samplePalm(rows,z);
      const edges=rows===north.exit ? [[a,l],[b,r]] : [[a-8.95,b],[a+8.95,b]];
      for(const [x,h] of edges) {
        const y=grade(x,z,15);
        assert.ok(y<h-.39,`clearance at ${x},${z}`);
        assert.ok(exit4Earth(x,y,z)<=y);
        assert.equal(crossingY(x,h,z,true),h);
      }
    }
  }
});

test("Palm and Coronado shoulder samples match the native terrain checks",()=>{
  for(const [x,z,h] of [[7050,14911,7.475],[7120,14800,2.485],[7140,14800,5.9397],
      [7160,14800,5.155],[7200,14980,8.5478],[7250,15090,12.9944]]) {
    assert.ok(Math.abs(grade(x,z,13)-h)<.002,`Palm at ${x},${z}`);
  }
  for(const [x,h] of [[7436.5,4.9206],[7446.5,7.9543],[7456.5,11.1104],[7470.5,13]]) {
    assert.ok(Math.abs(exit4Earth(x,13,15300)-h)<.003,`Coronado at ${x}`);
  }
});

test("The new northbound connector clears high terrain on both wheel paths through the Palm seam",()=>{
  const route=exit.routes.northToPalm;
  for(let i=1;i<route.length;i++) {
    const [x,y,z]=route[i],[a,b,c]=route[i-1];
    const length=Math.hypot(x-a,z-c);
    for(let j=0;j<length;j++)for(const offset of [-1,0,1]) {
      const u=x+(a-x)*j/length+(c-z)/length*offset;
      const v=z+(c-z)*j/length+(x-a)/length*offset;
      const pavement=y+(b-y)*j/length;
      assert.ok(exit4KeyAt(u,v) || onPalmDeck(u,v),`road coverage at ${u},${v}`);
      assert.ok(exit4Earth(u,grade(u,v,20),v)<pavement-.39,`clearance at ${u},${v}`);
    }
  }
});

test("Infill outside signed tiles follows the interchange cuts and leaves distant survey alone",async()=>{
  const {buildBackdrop}=await import("../src/world/regionalBackdrop.ts");
  const {interchangeInfill}=await import("../src/world/palmSurface.ts");
  for(const [x,z] of [[7264,15152],[7536,15424],[7152,14800]]){
    const sample=lower=>buildBackdrop(x,z,[],false,false,lower)[0].geometry.getAttribute("position");
    const base=sample(),fitted=sample(interchangeInfill);
    let lowered=0;
    for(let i=0;i<base.count;i++) {
      const u=base.getX(i),v=base.getZ(i),y=base.getY(i);
      assert.ok(Math.abs(fitted.getY(i)-interchangeInfill(u,y,v))<.001);
      if(fitted.getY(i)<y-.1)lowered++;
    }
    assert.ok(lowered>15);
  }
  assert.equal(interchangeInfill(6980,14,9800),14);
});
