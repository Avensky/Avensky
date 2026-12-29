import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import plan from "../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import { samplePalm } from "../src/world/palmAvenue.ts";
import { palmNorthGarden } from "../src/world/palmNorthGarden.ts";
import { bayColors } from "../src/world/bayColors.ts";

test("Palm's planted hill wraps both supports and clears the bike path and low slip", t => {
  const layers=palmNorthGarden();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const crowns=new Set();
  const slip=[...crossing.low.map(([x,y,z,w])=>[x,y,z-w]),
    ...crossing.lowJoin.slice(1).map(([x,y,z,dx,dz])=>[x-dx,y,z-dz])];
  assert.equal(new Set(layers.map(l=>l.layer)).size,layers.length);
  for (const {geometry,layer} of layers) {
    assert.ok(bayColors[layer-7] !== undefined);
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    const p=geometry.getAttribute("position"), n=geometry.getAttribute("normal");
    for (let i=0; i<p.count; ++i) {
      assert.ok(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))>.99);
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      if (x>7002) continue;
      for (const [u,v,h] of [[6900,14688.32,15.35],[6969,14689,18.3]]) {
        if (Math.hypot(x-u,z-v)<.01 && Math.abs(y-h)<.01) crowns.add(u);
      }
      assert.ok(z>samplePalm(crossing.stations,x)[4]);
      if (x>=Math.fround(crossing.bike[0][0])) assert.ok(z>samplePalm(crossing.bike,x)[2]+1.5);
      assert.ok(z<samplePalm(slip,x)[2]);
      if (x<6935.635) {
        const [,height,center,half]=samplePalm(crossing.flyover,x);
        if (Math.abs(z-center)<half) assert.ok(y<height-1.15);
      }
    }
  }
  assert.equal(crowns.size,2);
});

test("The green dashes cross the exit at pavement height, with both shoulders open", t => {
  const layers=palmNorthGarden();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  let painted=0, palms=0, outerTrees=0, mergeTrees=0;
  for (const {geometry,layer} of layers) {
    if (![9,11,12,13,18,22].includes(layer)) continue;
    const p=geometry.getAttribute("position");
    for(let i=0; i<p.count; ++i) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      if (x<7050) continue;
      if (layer===18 && z>=14672 && z<=14675 && x>7139 && x<7181) {
        const [,w,e,a,b]=samplePalm(plan.exit,z);
        if (x>w && x<e) {
          const lift=y-(a+(b-a)*(x-w)/(e-w));
          assert.ok(lift>.015 && lift<.04);
          painted++;
        }
        continue;
      }
      assert.ok(x<7137 || x>7184 || z<14634 || z>14685);
      for (const road of [plan.exit,plan.entry,plan.upper]) {
        if (z<road[0][0] || z>road.at(-1)[0]) continue;
        const [,w,e]=samplePalm(road,z);
        assert.ok(x<=w-2 || x>=e+2);
      }
      if (layer!==13) continue;
      if (z>14685 && z<14780 && x>7140 && x<7154) palms++;
      if (z>14685 && z<14820 && x>7165) outerTrees++;
      if (z>14280 && z<14400) mergeTrees++;
    }
  }
  assert.ok(painted>0 && palms>0 && outerTrees>0 && mergeTrees>0);
});
