import {animatedTreeDefinition} from "../src/worldBuilder/generation/geographicTrees.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {medianSection,medianPlanting} from "../src/worldBuilder/generation/medianPlan.ts";
import {layoutShapeCount} from "../src/worldBuilder/document/layoutDocument.ts";
import {islands,palmBeds,palmSurface,point,residuals,length} from "../previews/palm-surface.ts";
import data from "../previews/palm-d24.json" with {type:"json"};
import {parseLayoutText} from "../src/worldBuilder/document/layoutDocument.ts";

test("Palm D24 spans both controls and retains the sampled vertical frame",()=>{
  assert.equal(length,231.5);
  assert.ok(Math.abs(point(0,0)[1]+5-5.555)<1e-6);
  assert.ok(Math.abs(point(length,0)[1]+5-8.348)<1e-6);
  assert.equal(data.widths.length,10);
  assert.ok(data.widths.every(w=>w[3]>=35 && w[3]<=35.5));
  assert.throws(()=>point(-1,0));
});

test("editor import retains measured ground and separates the visual overlay",()=>{
  const layout=palmSurface();
  const restored=parseLayoutText(JSON.stringify(layout),layout.map_id);
  assert.deepEqual(restored.objects.filter(o=>o.solid),JSON.parse(JSON.stringify(palmSurface(false).objects)));
  assert.ok(restored.objects.some(o=>o.id.includes("separator")));
});

test("dense authoring resolves the transverse shape better on held-out DEM positions",()=>{
  const [three,dense]=residuals();
  assert.equal(dense.count,1972);
  assert.ok(dense.mae<.015 && dense.p95<.04 && dense.mae<three.mae/5);
  assert.equal(dense.worst.s,150);
});

test("left pocket tapers without sending the driver through a planting bed",()=>{
  const plan=islands[0];
  const mirrored={...plan,pocket:{...plan.pocket,at:"end"}};
  let previous=Infinity;
  for(let s=15;s<=105;s+=.5){
    const a=medianSection(plan,s), b=medianSection(mirrored,120-s);
    assert.ok(a.open<=previous);
    previous=a.open;
    assert.ok(Math.abs(a.north+b.south)<1e-8);
    assert.ok(a.south>a.north && a.north>=-2.91 && a.south<=2.91);
    if(s<=61) assert.ok(a.north>=.34);
    if(s>=91) assert.equal(a.open,0);
  }
  assert.throws(()=>medianSection({...plan,pocket:{...plan.pocket,width:6}},48));
  assert.throws(()=>medianPlanting(plan,10,0));
  for(const bed of islands){
    assert.equal(medianSection(bed,115.5),undefined);
    for(const p of medianPlanting(bed,10,3.5)){
      assert.ok(Math.abs(p.s-115.5)>18);
      if(p.s<61) assert.ok(p.z>0);
    }
  }
});

test("Palm approaches, bike gaps and directional controls fit the editor budget",()=>{
  const {objects}=palmSurface();
  assert.ok(layoutShapeCount(objects)<19000);
  assert.equal(objects.filter(o=>o.id.startsWith("mouth-")).length,8);
  assert.equal(objects.filter(o=>o.id.startsWith("left-") && o.id.endsWith("head")).length,2);
  assert.equal(objects.filter(o=>o.piece==="parkway-signal-main").length,1);
  for(const o of objects.filter(o=>o.id.includes("separator") || o.id.startsWith("bed-"))){
    // A vertical end cap has a 2 cm editor bounding box but zero station span.
    const stations=o.terrain.points.map(p=>o.position[0]+length/2+p[0]*o.size[0]);
    assert.ok(Math.max(...stations)<=106.001 || Math.min(...stations)>=126.999,o.id);
  }
});

test("Palm scenery uses animated trees, real props and separate bed vegetation",()=>{
  const {objects}=palmSurface();
  const trees=objects.filter(o=>o.piece==="stage-tree-birch-1");
  assert.equal(trees.length,8);
  assert.equal(animatedTreeDefinition({...trees[0],piece:"street-tree"})?.id,"stage-tree-birch-1");
  assert.equal(animatedTreeDefinition({...trees[0],piece:"scenic-pine"})?.id,"stage-tree-pine-1");
  assert.ok(!objects.some(o=>["street-tree","scenic-pine"].includes(o.piece)));
  const palms=objects.filter(o=>o.piece==="coastal-feather-palm");
  assert.equal(palms.length,14);
  assert.ok(palms.every(o=>o.size[1]>=14 && !animatedTreeDefinition(o)));
  const rear=objects.filter(o=>o.id.includes("-rear-"));
  assert.equal(rear.length,8);
  for(const p of rear) {
    assert.ok(["harbor-news","harbor-bin"].includes(p.piece));
    const s=p.position[0]+length/2;
    const z=Math.abs(p.position[2]-point(s,0)[2]);
    assert.ok(!p.solid && z-p.size[2]/2>20 && z+p.size[2]/2<22);
  }
  for(const [i,bed] of palmBeds().entries()){
    assert.ok(objects.some(o=>o.id===bed.ownerId));
    assert.ok(bed.shrubs.length>0);
    for(const plant of bed.shrubs){
      const s=plant.position[0]+length/2;
      const z=plant.position[2]-point(s,0)[2];
      const {north,south}=medianSection(islands[i],s);
      assert.ok(z-plant.radius>=north+.15 && z+plant.radius<=south-.15);
    }
  }
});
