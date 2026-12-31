import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import plan from "../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import seats from "../../avenlab-server/src/world/palmSeats.json" with { type: "json" };
import { samplePalm } from "../src/world/palmAvenue.ts";
import { abutmentFill, palmBearing, palmLanding } from "../src/worldBuilder/roads/bridgeApproach.ts";
import { elevation, palmNorthGarden } from "../src/world/palmNorthGarden.ts";
import { palmEmbankment } from "../src/world/palmEmbankment.ts";
import { bayColors } from "../src/world/bayColors.ts";

test("Palm's planted hill wraps both supports and clears the bike path and low slip", t => {
  const layers=palmNorthGarden();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const crowns=new Set();
  const soil=new Set();
  const span=[...crossing.flyover.map(([x,h,z,w])=>[x,h,z,0,w]),...plan.span.slice(1)];
  const [left,right]=[-1,1].map(side=>span.map(([x,y,z,dx,dz])=>[x+side*dx,y,z+side*dz]));
  const supports=crossing.approachPiers.map(([x])=>plan.grid.find(row=>row[0][0]===x)[5]);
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
      if(layer===7 || layer===10) soil.add([x,y,z].join());
      for (const [u,h,v] of supports) {
        if (Math.hypot(x-u,z-v)<.01 && Math.abs(y-h)<.01) crowns.add(u);
      }
      assert.ok(z>samplePalm(crossing.stations,x)[4]);
      if (x>=Math.fround(crossing.bike[0][0])) assert.ok(z>samplePalm(crossing.bike,x)[2]+1.5);
      assert.ok(z<samplePalm(slip,x)[2]);
      if (x<cycle.rejoin[1]) {
        const [,height]=samplePalm(span,x);
        if (z>=samplePalm(left,x)[2] && z<=samplePalm(right,x)[2])
          assert.ok(y<height-seats.depth+.05,"soffit at "+[x,y,z]);
        // Soil below the new crossing must remain buried. Test the small
        // rocks and loose grass here as well as the recorded garden roots.
        const [,road,path]=samplePalm(cycle.route,x);
        if (Math.abs(z-path)<samplePalm(cycle.widths,x)[1]-.005)
          assert.ok(y<road-.015,"trail at "+[x,y,z]);
      }
    }
  }
  assert.equal(crowns.size,2);
  // The bank visible through the first span must keep its soil material
  // even where the trail turns away from the center of the ridge.
  for(const [i,ring] of plan.grid.entries()) if(plan.hill[i][7]===undefined) {
    for(const point of ring) assert.ok(soil.has(point.map(Math.fround).join()),"bare bank "+point);
  }
  const sides=palmEmbankment();
  t.after(()=>sides.forEach(({geometry})=>geometry.dispose()));
  assert.ok(sides.some(p=>p.layer===10));
  assert.ok(sides.every(p=>p.layer!==19),"no solid leaf-colored slabs on the ramp sides");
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

test("Approach earth seats both shoulders and both wing walls meet the rising soffit",()=>{
  const west=palmBearing(crossing,1.2);
  assert.deepEqual(plan.hill.slice(0,west.length),west);
  const grid=[];
  for(let i=1;i<west.length;i++) {
    const a=plan.grid[i-1],b=plan.grid[i];
    for(let j=0;j<10;j++) grid.push([a[j],a[j+1],b[j+1]],[a[j],b[j+1],b[j]]);
  }
  assert.equal(west.at(-1)[0],plan.span[0][0]);
  assert.ok(west.at(-1)[0]<crossing.approachPiers[0][0]);
  for(let x=6810;x<=west.at(-1)[0];x+=.5) {
    const [,h,c,w]=samplePalm(crossing.flyover,x);
    for(let i=-8;i<=8;i++)
      assert.ok(Math.abs(elevation(grid,x,c+i*w/8)-(h-1.2))<.0001);
  }
  const rebuilt=palmLanding(crossing,plan,1.2);
  const start=plan.banks.findIndex(row=>JSON.stringify(row)===JSON.stringify(rebuilt[0]));
  assert.deepEqual(plan.banks.slice(start,start+rebuilt.length),rebuilt);
  for(let z=14440;z<=14480;z+=.5) {
    const [,l,r,h]=samplePalm(plan.upper,z);
    const depth=.25+.95*Math.min(1,(z-14440)/20);
    for(let i=0;i<=16;i++) {
      const gap=h-elevation(plan.banks,l+(r-l)*i/16,z);
      assert.ok(Number.isFinite(gap) && gap>=depth-.001);
      if(z<=14460) assert.ok(Math.abs(gap-depth)<.001);
    }
  }
});

test("Abutment fronts work across both travel axes and directions",()=>{
  for(const sign of [-1,1]) for(const axis of ["x","z"]) {
    const faces=abutmentFill([[10,-5,5,11,1,2],[10+sign*3,-6,4,12,2,3]],1,axis);
    assert.equal(faces.length,2);
    const height=(s,u)=>axis==="x"?elevation(faces,s,u):elevation(faces,u,s);
    for(const u of [-5,0,5]) assert.equal(height(10,u),10);
    assert.equal(height(10+sign*3,-6),2);
    assert.equal(height(10+sign*3,4),3);
    for(const [a,b,c] of faces) assert.ok((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]));
  }
  assert.throws(()=>abutmentFill([[1,0,2,9,0,0],[1,2,4,9,0,0]],1));
});
