import assert from "node:assert/strict";
import test from "node:test";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {onNorthDeck} from "../src/world/palmNorth.ts";

test("The upper Palm deck follows the measured crest and the descending curve",()=>{
  // USGS CA_SanDiegoCo_D24 11SMS491605 upper deck returns. Keep checks
  // between the controls as well as at the transition above the trail.
  for(const [x,z,h] of [[6975,14689.197,18.75],[6980,14688.733,18.99],
    [6990,14685.849,19.33],[7000,14682.618,19.68],[7010,14678.091,19.86],
    [7020,14673.154,20.01],[7030,14667.541,20.145],[7040,14660.364,20.145],
    [7050,14652.643,20.075],[7060,14642.788,19.84],[7065,14637.392,19.70]]) {
    const [,height,center]=samplePalm(north.span,x);
    assert.ok(Math.abs(z-center)<.4,"upper ribbon at "+x);
    // The first two samples blend back to the cycle underpass clearance.
    assert.ok(Math.abs(height-(h-.765))<(x===6975?.20:x===6980?.09:.05),"height at "+x);
  }
  const descent=north.span.map(([x,y,z])=>[z,x,y]).reverse();
  for(const [z,x,h] of [[14615,7083.1,18.91],[14605,7089.02,18.43],
    [14595,7094.09,17.93],[14580,7100.33,17.04],[14515,7110.44,13.55]]) {
    const [,left,right,y]=samplePalm(north.upper,z);
    const [,center,height]=z>=descent[0][0]?samplePalm(descent,z):[z,(left+right)/2,y];
    assert.ok(Math.abs(center-x)<1 && Math.abs(height-(h-.765))<.075,"descent at "+z);
  }
  for(const [x,,z,dx,dz] of north.span) for(const side of [-.99,.99])
    assert.ok(onNorthDeck(x+side*dx,z+side*dz),"camera residency at "+[x,z,side]);
});

test("Palm flyover pavement, piers, bearing, terrain and drive guides rebuild together",()=>{
  const path=fileURLToPath(new URL("../scripts/build-palm-flyover.mjs",import.meta.url));
  execFileSync(process.execPath,[path,"--check"]);
});

test("Palm's two northern ramps share a fitted landing below the six percent grade limit",()=>{
  for(const rows of [north.entry,north.upper,north.exit]) for(let i=1;i<rows.length;i++) {
    const a=rows[i-1].map(Math.fround),b=rows[i].map(Math.fround);
    for(const k of [3,4]) assert.ok(Math.abs(b[k]-a[k]) < .06*(b[0]-a[0]), "grade at "+b[0]);
  }
  for(const [z,h] of [[14350,5.78],[14385,6.17],[14400,6.53],[14420,7.24],
    [14440,8.20],[14460,9.35],[14480,10.5],[14490,11.09],[14500,11.69]]) {
    const [,,edge,y]=samplePalm(north.upper,z);
    assert.ok(Math.abs(y-h)<.2,"landing grade at "+z);
    if(z<=14440) {
      const [,left,,height]=samplePalm(north.entry,z);
      assert.ok(Math.abs(left-edge)<.001 && Math.abs(y-height)<.001,"taper at "+z);
    }
  }
});
