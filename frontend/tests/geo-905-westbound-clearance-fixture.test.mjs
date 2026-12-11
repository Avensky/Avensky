import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {westboundClearanceFixture} from "../scripts/905-westbound-clearance-fixture.mjs";
import {railObjects} from "../src/worldBuilder/fences/railRuns.ts";
import {parseLayout} from "../src/worldBuilder/document/layoutDocument.ts";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";

test("portable westbound 905 fixture preserves shared pavement, fitted barriers and opposite control",async()=>{
  const f=JSON.parse(JSON.stringify(await westboundClearanceFixture({authoredLayout:true})));
  const saved=parseLayout(f.layout);
  const panels=f.fitted.filter(o=>o.piece==="highway-guardrail");
  assert.deepEqual(railObjects(saved.objects.filter(o=>o.piece==="highway-guardrail")),panels);
  assert.deepEqual(saved.objects.filter(o=>o.terrain),f.support);
  for (const part of f.fitted.filter(o=>o.piece!=="highway-guardrail")) {
    const stored=saved.objects.find(o=>o.id===part.id);
    assert.ok(stored?.solid);
    for (const key of ["position","size","yaw","parts"]) assert.deepEqual(stored[key],part[key]);
  }
  assert.equal(f.fixtureId,"r06-sr905-west-to-i5-south");
  assert.deepEqual(f.roads,["bi-sr905-0","bi-i5-905-ramp-0","bi-i5-0-1"]);
  assert.deepEqual(f.support.map(o=>o.id),["bi-sr905-0","bi-sr905-west-0","bi-i5-0-1"]);
  assert.deepEqual(f.vehicles.map(v=>v.id),["brz","sierra"]);
  assert.equal(f.fitted.filter(o=>o.piece==="highway-guardrail").length,42);
  assert.equal(f.fitted.filter(o=>o.piece==="rail-cap").length,6);
  assert.equal(f.fitted.filter(o=>o.piece==="concrete-divider").length,6);
  assert.equal(f.intactMedians.length,4);
  assert.equal(new Set(f.fitted.map(o=>o.id)).size,f.fitted.length);

  const ground=makeWorld({objects:f.support});
  const fitted=makeWorld({objects:f.fitted});
  const intact=makeWorld({objects:f.intactMedians});
  try {
    for (const {id,halfWidth,halfLength,poses} of f.vehicles) {
      let intactHits=0;
      const owners=new Set();
      assert.ok(poses.length>1);
      const shape=new RAPIER.Cuboid(halfLength,1,halfWidth);
      for (const [x,y,z,yaw] of poses) {
        const ray=new RAPIER.Ray({x,y:y+1,z},{x:0,y:-1,z:0});
        const hit=ground.castRay(ray,2,true);
        assert.ok(hit && Math.abs(hit.toi-1)<.005,id+" pavement");
        owners.add(hit.collider.parent().userData.id);
        const center={x,y:y+.5,z};
        const rotation={x:0,y:-Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
        assert.equal(fitted.intersectionWithShape(center,rotation,shape),null,id+" fitted opening");
        if (intact.intersectionWithShape(center,rotation,shape)) intactHits++;
      }
      assert.deepEqual([...owners],f.support.map(o=>o.id),id+" ordered pavement owners");
      assert.ok(intactHits>0,id+" must intersect an intact divider");
    }
  } finally {
    intact.free();
    fitted.free();
    ground.free();
  }
});
