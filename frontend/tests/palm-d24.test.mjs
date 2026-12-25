import assert from "node:assert/strict";
import test from "node:test";
import {palmSurface,point,residuals,length} from "../previews/palm-surface.ts";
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
