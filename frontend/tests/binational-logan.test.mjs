import test from "node:test";
import assert from "node:assert/strict";
import map from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import fixtures from "../../avenlab-server/src/assets/barrio-fixtures.json" with {type:"json"};
import { barrioLogan, at, deck } from "../../scripts/barrio-logan.mjs";
import { parseLayout, layoutShapeCount, MAX_LAYOUT_PARTS } from "../src/worldBuilder/document/layoutDocument.ts";
import { runwayParts } from "../src/worldBuilder/generation/runwayPaint.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";

const doc = map.authored_layout;
const pieces = doc.objects.filter(o=>o.id.startsWith("logan-court-"));
const byId = id=>pieces.find(o=>o.id==="logan-court-"+id);
test("Logan Court adds a single dry block to the existing region and keeps all six catalog shells", () => {
  const template = barrioLogan();
  for(const o of template) {
    for(const key of ["position","size"]) o[key]=o[key].map(n=>+n.toFixed(5));
    o.yaw=+o.yaw.toFixed(6);
  }
  assert.deepEqual(pieces,template);
  assert.equal(new Set(pieces.map(o=>o.id)).size,pieces.length);
  assert.equal(pieces.filter(o=>o.model).length,6);
  for(const id of ["pool","fitness","rack-west","rack-east","grill","table","bench-west","bench-east"])
    assert.ok(byId(id)?.solid && byId(id).parts.length>0,id);
  assert.doesNotThrow(()=>parseLayout(doc));
  // The separate tornado rehearsal still fits on the same copy.
  assert.ok(layoutShapeCount(doc.objects)+3+7<=MAX_LAYOUT_PARTS);
  const base=byId("deck");
  assert.equal(base.size[0],72);
  assert.ok(Math.abs(base.position[1]+base.size[1]-deck)<.0001);
  const shells=pieces.filter(o=>o.model);
  const a=base.yaw*Math.PI/180;
  const local=o=>[(o.position[0]-base.position[0])*Math.cos(a)-(o.position[2]-base.position[2])*Math.sin(a),
    (o.position[0]-base.position[0])*Math.sin(a)+(o.position[2]-base.position[2])*Math.cos(a)];
  for(const o of shells) {
    const [u,v]=local(o);
    assert.ok(Math.abs(u)+o.size[0]/2<36 && Math.abs(v)+o.size[2]/2<24);
    for(const b of shells)if(o!==b){
      const [x,z]=local(b);
      assert.ok(Math.abs(x-u)>(b.size[0]+o.size[0])/2 || Math.abs(z-v)>(b.size[2]+o.size[2])/2);
    }
  }
  const road=doc.objects.find(o=>o.id==="bin-barrio-approach-0"),apron=byId("walk-in");
  for(const [x,y] of apron.terrain.points.slice(0,2)){
    const grade=road.position[1]+road.size[1]*(road.parts[0].position[1]+road.parts[0].size[1]/2+
      road.parts[0].rise*(6*x/road.size[0]-road.parts[0].position[0])/road.parts[0].size[0]);
    assert.ok(Math.abs(grade-(apron.position[1]+apron.size[1]*y))<.001);
  }
});
test("Logan wind eligibility contains exactly 12 independent parking strip objects",()=>{
  const expanded=railObjects(pieces);
  for(const kind of ["bin","bag","rail","mail"])assert.equal(fixtures.filter(f=>f.kind===kind).length,3);
  assert.equal(new Set(fixtures.map(f=>f.id)).size,12);
  for(const f of fixtures){
    const o=expanded.find(o=>o.id===f.id);
    assert.ok(o?.solid && !o.model && !o.vehicle);
    assert.ok(at(f.u,f.v).every((n,i)=>Math.abs(n-o.position[i])<.0001));
    assert.ok(f.v-2.2>24 && f.v+2.2<29.5 && f.u-2>3);
    assert.ok(!expanded.some(q=>q.id.startsWith("@"+f.id+":")));
  }
  for(const o of pieces.filter(o=>o.piece==="wall"))assert.ok(!o.destruction?.enabled && o.solid);
});
test("all 196 regional runway markings render once and preserve original solid slabs",()=>{
  const strips=doc.objects.filter(o=>o.piece==="runway");
  assert.equal(strips.length,4);
  for(const o of strips){
    const parts=runwayParts(o);
    assert.equal(parts.length,50);
    assert.equal(parts[0],o.parts[0]);
    assert.equal(parts.filter(p=>p.solid!==false).length,1);
    assert.equal(runwayParts({...o,parts}),parts);
    assert.equal(o.parts.length,1);
  }
});
